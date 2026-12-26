"""Google Gemini API client for multimodal car analysis and 3D mesh synthesis."""

import time
from pathlib import Path
from typing import Any

from google import genai
from google.genai import types

from pipeline.config import DEFAULT_MODEL
from pipeline.errors import GeminiError
from pipeline.schema import CarAnalysis, DiecastMeshSpec

ANALYZE_SYSTEM_PROMPT = """You are an expert diecast car industrial designer and reverse-engineering specialist.
Carefully inspect EVERY attached photograph (and external reference images) of the diecast car.
Extract exact 1:64 scale physical dimensions in millimetres (e.g. VW Kool Kombi is ~60x28x27 mm; muscle cars ~72x31x21 mm; Batmobile Tumbler ~78x37x21 mm),
exact body/roof/wheel/trim hex colors, side decals/numbers, badges, sunroof, exhaust/wheelie bar/wing cues, and wheel sizes."""

SYNTHESIZE_SYSTEM_PROMPT = """You are an expert 3D CAD / glTF mesh engineer building a detailed multi-part 3D diecast model in millimetres.
Coordinate convention:
- +Y is UP (car rests on wheels at y >= 0)
- X is left/right width (centered around 0)
- Z is front-to-back length (-length/2 is front bumper, +length/2 is rear bumper)
Generate distinct named parts: 'body' (recolorable: true), 'glass' (recolorable: false), 'wheels' (recolorable: false), and optional 'chassis' or 'trim'.
ALSO populate 'livery' accurately from the photos (bodyColorHex, roofColorHex if two-tone, sideBadgeText e.g. '80 MATTEL', frontBadgeText e.g. 'VW', hasSunroof, headlightStyle, taillightStyle, stripeStyle, paintFinish, clearcoat, aoStrength).
Strict geometric accuracy rules:
- Use multi-station 'loft' primitives (7-12 stations) with multi-beltline width (halfWidthBottom, halfWidthBelt, yBelt, halfWidthTop, yTop, crown) for 'body' (subdivisions >= 36, radialSegments >= 16, ground clearance yBottom >= 2.5 mm). NEVER put crude horizontal slabs sticking out past the body loft!
- For 'glass': place windshields/side-windows cleanly at the upper cabin stations sitting ~0.3-0.5 mm proud of the body, never floating inside or detached.
- For 'wheel_set': trackHalfWidth + max(frontWidth, rearWidth)/2 MUST be <= dimensionsMm.width/2 + 0.5 so wheels tuck cleanly inside the fenders.
- For 'chassis': keep width narrower than the inner wheel faces and add realistic wheelie bars/exhausts/splitters/spoilers in 'trim' using 'extrude' and 'cylinder'.
Every number must be finite and match the photos closely."""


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

    def _generate_with_retry(
        self,
        contents: list[Any],
        config: types.GenerateContentConfig,
    ) -> str:
        last_exc: Exception | None = None
        for attempt in range(4):
            try:
                response = self._client.models.generate_content(
                    model=self._model,
                    contents=contents,
                    config=config,
                )
                if response.text:
                    return response.text
                last_exc = RuntimeError("Empty response text from Gemini")
            except Exception as exc:
                last_exc = exc
                msg = str(exc)
                if ("503" in msg or "429" in msg or "UNAVAILABLE" in msg) and attempt < 3:
                    time.sleep(2.0 * (attempt + 1))
                    continue
                raise
        raise last_exc or RuntimeError("Gemini call failed after retries")

    def analyze_car(
        self,
        name: str | None,
        model_number: str | None,
        photo_paths: list[Path],
    ) -> CarAnalysis:
        prompt = (
            f"Analyze this diecast car from all attached photos.\n"
            f"Name hint: {name or 'Unknown (identify from images)'}\n"
            f"Model/Product number hint: {model_number or 'Unknown'}\n"
            f"Photos attached: {len(photo_paths)}"
        )
        try:
            text = self._generate_with_retry(
                contents=self._build_contents(prompt, photo_paths),
                config=types.GenerateContentConfig(
                    system_instruction=ANALYZE_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_json_schema=CarAnalysis.model_json_schema(),
                ),
            )
            return CarAnalysis.model_validate_json(text)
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
            "Generate a detailed multi-part DiecastMeshSpec JSON (including accurate 'livery' details) for this diecast car.\n"
            f"Analysis: {analysis.model_dump_json()}"
        )
        try:
            text = self._generate_with_retry(
                contents=self._build_contents(prompt, photo_paths),
                config=types.GenerateContentConfig(
                    system_instruction=SYNTHESIZE_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_json_schema=DiecastMeshSpec.model_json_schema(),
                ),
            )
            return DiecastMeshSpec.model_validate_json(text)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"Gemini mesh synthesis failed: {exc}") from exc
