"""Google Gemini API client for multimodal car analysis and 3D mesh synthesis."""

from pathlib import Path
from typing import Any

from google import genai
from google.genai import types

from pipeline.config import DEFAULT_MODEL
from pipeline.errors import GeminiError
from pipeline.schema import CarAnalysis, DiecastMeshSpec

ANALYZE_SYSTEM_PROMPT = """You are an expert diecast car industrial designer and reverse-engineering specialist.
Analyze the provided diecast car photos and/or casting name and model number.
Return accurate 1:64 scale physical dimensions in millimetres (typical Hot Wheels cars are 65-80 mm long, 26-35 mm wide, 17-28 mm tall),
an accurate silhouette summary, and part palette hex colors (body, glass, wheels, chassis, trim)."""

SYNTHESIZE_SYSTEM_PROMPT = """You are an expert 3D CAD / glTF mesh engineer building a detailed multi-part 3D diecast model in millimetres.
Coordinate convention:
- +Y is UP (car rests on wheels at y >= 0)
- X is left/right width (centered around 0)
- Z is front-to-back length (-length/2 is front bumper, +length/2 is rear bumper)
Generate distinct named parts: 'body' (recolorable: true), 'glass' (recolorable: false), 'wheels' (recolorable: false), and optional 'chassis' or 'trim'.
Geometric accuracy rules:
- Use multi-station 'loft' primitives (6-12 stations) for 'body' (with ground clearance yBottom >= 2.5 mm) and for 'glass' (windshield/canopy sitting ~0.3-0.5 mm proud of body roof).
- For 'wheel_set': trackHalfWidth + max(frontWidth, rearWidth)/2 MUST be <= dimensionsMm.width/2 + 1.0 (e.g. for width 32mm: trackHalfWidth ~13.0, frontWidth 4.5, rearWidth 6.0, frontRadius 5.5, rearRadius 6.5) so wheels sit cleanly in the fenders.
- Use 'extrude' (with mirrorX: true when symmetric), 'box', or 'cylinder' for spoilers, splitters, aero fins, headlights, intakes, and exhaust/turbines.
Every number must be finite and dimensions must match the analyzed car."""


def _mime_type_for_path(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix == ".png":
        return "image/png"
    return "image/jpeg"


class GeminiClient:
    """Thin wrapper over google.genai for structured multimodal 3D generation."""

    def __init__(self, api_key: str, model: str = DEFAULT_MODEL) -> None:
        if not api_key:
            raise GeminiError("analyze", "GEMINI_API_KEY (or GEMINI_API) is required.")
        self._client = genai.Client(api_key=api_key)
        self._model = model

    def _build_contents(self, prompt: str, photo_paths: list[Path]) -> list[Any]:
        contents: list[Any] = [prompt]
        for path in photo_paths:
            contents.append(
                types.Part.from_bytes(
                    data=path.read_bytes(),
                    mime_type=_mime_type_for_path(path),
                )
            )
        return contents

    def analyze_car(
        self,
        name: str | None,
        model_number: str | None,
        photo_paths: list[Path],
    ) -> CarAnalysis:
        prompt = (
            f"Analyze this diecast car.\n"
            f"Name hint: {name or 'Unknown (identify from images)'}\n"
            f"Model/Product number hint: {model_number or 'Unknown'}\n"
            f"Photos attached: {len(photo_paths)}"
        )
        try:
            response = self._client.models.generate_content(
                model=self._model,
                contents=self._build_contents(prompt, photo_paths),
                config=types.GenerateContentConfig(
                    system_instruction=ANALYZE_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_json_schema=CarAnalysis.model_json_schema(),
                ),
            )
            if not response.text:
                raise GeminiError("analyze", "Gemini returned an empty analysis response.")
            return CarAnalysis.model_validate_json(response.text)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("analyze", f"Gemini analysis failed: {exc}") from exc

    def synthesize_mesh(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
    ) -> DiecastMeshSpec:
        prompt = (
            "Generate a detailed multi-part DiecastMeshSpec JSON for this diecast car.\n"
            f"Analysis: {analysis.model_dump_json()}"
        )
        try:
            response = self._client.models.generate_content(
                model=self._model,
                contents=self._build_contents(prompt, photo_paths),
                config=types.GenerateContentConfig(
                    system_instruction=SYNTHESIZE_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_json_schema=DiecastMeshSpec.model_json_schema(),
                ),
            )
            if not response.text:
                raise GeminiError("synthesize", "Gemini returned an empty mesh spec.")
            return DiecastMeshSpec.model_validate_json(response.text)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"Gemini mesh synthesis failed: {exc}") from exc
