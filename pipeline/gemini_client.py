"""Google Gemini API client for multimodal car analysis and 3D mesh synthesis."""

from pathlib import Path
from typing import Any

from google import genai
from google.genai import types

from pipeline.config import DEFAULT_MODEL, FALLBACK_MODELS
from pipeline.errors import GeminiError
from pipeline.schema import CarAnalysis, DiecastMeshSpec

ANALYZE_SYSTEM_PROMPT = """You are an expert diecast car industrial designer and reverse-engineering specialist.
Carefully inspect EVERY attached photograph (and external reference images) of the diecast car.
Extract exact 1:64 scale physical dimensions in millimetres (e.g. VW Kool Kombi is ~60x28x27 mm; muscle cars ~72x31x21 mm; Batmobile Tumbler ~78x37x21 mm),
exact body/roof/wheel/trim hex colors, side decals/numbers, badges, sunroof, exhaust/wheelie bar/wing cues, and wheel sizes."""

SYNTHESIZE_SYSTEM_PROMPT = """You are an expert 3D CAD / glTF automotive modeler building a faithful, recognizable 3D diecast car in millimetres from attached photos.
Coordinate convention:
- +Y is UP (car rests on wheels at y >= 0)
- X is left/right width (centered around 0)
- Z is front-to-back length (-length/2 is front bumper, +length/2 is rear bumper)
Generate distinct named parts: 'body' (recolorable: true), 'glass' (recolorable: false), 'wheels' (recolorable: false), 'chassis' (recolorable: false), and 'trim' (recolorable: false).
Populate 'livery' faithfully from the photos:
- bodyColorHex, roofColorHex (e.g. #F5F3EE if white roof), accentColorHex, bumperColorHex (e.g. #D4D8DD for chrome bumpers), windowTintHex
- windshieldStyle ('split' for VW split-window, 'panoramic', 'canopy', 'none'), sideWindowStyle ('cab' for front cab window + panel van rear, 'full', 'slit', 'none')
- sideBadgeText (e.g. '80 MATTEL'), frontBadgeText (e.g. 'VW'), hasSunroof, headlightStyle, taillightStyle, stripeStyle, paintFinish, clearcoat, aoStrength.
Strict silhouette & geometry rules:
- Use 10-14 'loft' stations on 'body' (subdivisions >= 44, radialSegments >= 18) capturing EVERY real contour seen in the side and front photos: e.g. rounded lower chin & nose curve, raked/slanted windshield shoulder (Z steps backward from beltline up to roof brow while halfWidthTop < halfWidthBelt!), roof crown (0.8-1.6 mm), wider lower beltline bulge (halfWidthBelt > halfWidthTop by 1.5-4.0 mm), and rear taper. NEVER use flat constant width/height box values across stations.
- Euler rotationDeg convention ([rx, ry, rz] degrees): keep rz=0 and ry=0 unless intentionally spinning sideways! Only use rx (pitch around X): for a box, rx > 0 tilts TOP (+Y) backward toward +Z; for a Z-aligned cylinder (axis='z'), rx < 0 (e.g. -28) angles the +Z rear tip UPWARD (+Y)!
- Whenever mirrorX=true, offset[0] MUST be non-zero (e.g. offset=[5.5, 4.0, 29.0] -> mirrors to [-5.5, 4.0, 29.0]); NEVER pass offset[0]=0 with mirrorX=true!
- Put body-colored aero wings, ducktail spoilers, or fender flares ('extrude' axis='x', or mirrored wings with mirrorX=true) directly inside the 'body' part so they match body paint & recolor cleanly.
- For 'glass': PREFER a smooth multi-station 'loft' hugging the windshield & side cab window zone (+0.25 mm proud outside the body loft slope), or keep 'glass' clean and untwisted (NEVER rotate boxes on Z/Y awkwardly). Note that the body UV texture also paints split/panoramic windshields cleanly.
- For 'wheel_set': match front/rear wheel diameter & Z positions accurately to the side photo. On fendered cars/vans (like Kool Kombi), tuck wheels inside the body arches (trackHalfWidth + max(frontWidth, rearWidth)/2 <= dimensionsMm.width/2 - 0.3); only open-wheel cars (like the Tumbler) expose tires outside narrow body fenders.
- For 'chassis': include a thin underbody baseplate ('box', ~1.8 mm thick) sitting cleanly between the wheels.
- For 'trim': ALWAYS sculpt at least 2 distinct recognizable exterior hardware assemblies visible in the photos—for example, chrome front/rear bumpers ('box'/'cylinder'), protruding round headlights ('cylinder' axis='z' mirrorX=true), raised dark ragtop sunroof pad ('box'), upturned rear exhaust pipes ('cylinder' axis='z' rotationDeg=[-28, 0, 0] offset=[5.5, 5.5, 29.0] mirrorX=true), rear wheelie bar arms + tail roller ('extrude' axis='x' offset=[5.5, 0, 0] mirrorX=true + rear 'cylinder' axis='x' offset=[0, 3.2, 32.0]), or exposed rear engine / jet turbine ('cylinder'+'box'). NEVER emit a single crude block."""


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
        self._client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=45_000),
        )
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

    def _candidate_models(self) -> list[str]:
        candidates = [self._model]
        for m in FALLBACK_MODELS:
            if m not in candidates:
                candidates.append(m)
        return candidates

    def _generate_with_retry(
        self,
        contents: list[Any],
        config: types.GenerateContentConfig,
    ) -> str:
        last_exc: Exception | None = None
        for model_name in self._candidate_models():
            try:
                response = self._client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=config,
                )
                if response.text:
                    return response.text
                last_exc = RuntimeError(f"Empty response text from Gemini ({model_name})")
            except Exception as exc:
                last_exc = exc
                msg = str(exc)
                if any(code in msg for code in ("503", "504", "429", "404", "UNAVAILABLE", "DEADLINE_EXCEEDED")):
                    continue
                raise
        raise last_exc or RuntimeError("Gemini call failed across candidate models")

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
            "Sculpt every defining aerodynamic / mechanical silhouette cue visible in the photos: sloped front windshield or armored nose, side fenders/beltline, wheel-well height, rear aero wings/ducktails inside 'body', chrome/dark 'trim' hardware (bumpers, exhausts, wheelie bars, engine/turbine, headlights, roof pads), and non-buried 'glass'.\n"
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

    def repair_mesh_spec(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
        prior_spec: DiecastMeshSpec,
        issues: list[str],
    ) -> DiecastMeshSpec:
        """Ask Gemini to refine a draft DiecastMeshSpec that failed geometric richness checks."""
        issue_lines = "\n".join(f"- {item}" for item in issues)
        prompt = (
            "Refine this draft DiecastMeshSpec JSON so the 3D geometry closely resembles the real diecast car in the attached photos.\n"
            f"Detected geometric issues to fix:\n{issue_lines}\n"
            f"Analysis: {analysis.model_dump_json()}\n"
            f"Prior draft spec: {prior_spec.model_dump_json()}"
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
            raise GeminiError("synthesize", f"Gemini mesh repair failed: {exc}") from exc
