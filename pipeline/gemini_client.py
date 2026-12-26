"""Google Gemini API client for multimodal car analysis and 3D mesh synthesis."""

import json
from pathlib import Path
from typing import Any

from google import genai
from google.genai import types

from pipeline.config import DEFAULT_MODEL, FALLBACK_MODELS
from pipeline.errors import GeminiError
from pipeline.schema import CarAnalysis, DiecastMeshSpec

ANALYZE_SYSTEM_PROMPT = """You are an expert diecast car industrial designer and reverse-engineering specialist.
Carefully inspect EVERY attached photograph AND online studio reference image of the EXACT diecast edition.
Extract:
1. Exact 1:64 scale physical dimensions in millimetres (e.g. VW Kool Kombi ~62x28x27 mm; Batmobile Tumbler ~78x37x21 mm).
2. True multi-part structural topology seen in the reference images:
   - Open-wheel front fenders/pontoons vs enclosed body flanks, hollowed rear engine bays vs solid hatches, cantilevered rear roof wings, raised ribbed ragtop sunroofs, wheelie bars, aero tail fins, jet turbines.
3. Exact edition colors & materials: body hex, roof hex, glass tint (e.g. crimson red glass #B81D2E vs dark smoke), wheel spoke color, wheel rim outer stripe/lip hex (e.g. red rim stripe #D6242E on JJL13-N7C5), decals/badges, exhaust/engine finishes."""

SYNTHESIZE_SYSTEM_PROMPT = """You are an expert 3D CAD / glTF automotive modeler building an edition-accurate, multi-subassembly 3D diecast car in millimetres from attached photos and online references.
Coordinate convention:
- +Y is UP (car rests on wheels at y >= 0)
- X is left/right width (centered around 0)
- Z is front-to-back length (-length/2 is front bumper, +length/2 is rear bumper)
Generate distinct named parts with real material separation:
- 'body' (recolorable: true): painted outer shell + painted aero wings/spoilers/fender pods.
- 'glass' (recolorable: false): exact edition windshield/canopy tint from references (e.g. translucent red #B81D2E when seen on card/car, or dark smoke #181E24).
- 'wheels' (recolorable: false): 'wheel_set' supporting staggered 'frontTrackHalfWidth', 'rearTrackHalfWidth', 'rimColorHex' (chrome #DFE4E9 vs tactical black #1C1E22), and optional 'rimLipColorHex' (e.g. #D6242E red rim stripe).
- 'chassis' (recolorable: false): thin underbody baseplate ('box', ~1.8 mm thick) tucked cleanly between wheels.
- Separate mechanical/accent parts (recolorable: false) matched to reference photos: e.g. 'sunroof' (matte black ribbed ragtop bars raised cleanly above roof), 'engine' (dark gunmetal #2D3138 exposed rear engine block, fan shroud & pulleys), and 'trim' (chrome #DCE0E5 or dark armor hardware: thin chin/rear bumpers, round headlights, upturned exhausts with 'radiusTop' taper, wheelie bar arms + tail roller, or tapered jet turbine nozzle).
Populate 'livery' faithfully ONLY from the photos/references of this specific car:
- bodyColorHex, roofColorHex (only if car has a contrasting two-tone roof, else null), accentColorHex, bumperColorHex, windowTintHex
- windshieldStyle ('split', 'panoramic', 'canopy', 'none'), sideWindowStyle ('cab', 'full', 'slit', 'none')
- sideBadgeText (exact side graphic text visible on THIS car, or '' if none), frontBadgeText (exact front nose emblem text on THIS car, or '' if none), hasSunroof, headlightStyle, taillightStyle, stripeStyle, paintFinish, clearcoat, aoStrength.
Strict multi-subassembly topology rules:
- Multi-volume 'loft' supports 'offsetX', 'mirrorX', and 'creased' (keep main body hull centered with offsetX=0.0, mirrorX=false; only use offsetX != 0, mirrorX=true on narrow auxiliary fender pods/sponsons with halfWidth <= 6.5 mm!):
  * For open-wheel armored cars (e.g. Dark Knight Tumbler): keep the central nose spine narrow (halfWidthBottom <= 5.5 mm at front nose), set creased=true for sharp stealth armor bevels, add mirrored front fender pods/sponsons ('loft' or 'extrude' with offsetX and mirrorX=true) arching over exposed open front tires (leaving a realistic gap around the nose!), add mirrored rear stealth haunches & 4 angled rear aero tail fins, place 'glass' canopy proud above ALL body lofts (glass yTop >= overlapping body yTop + 0.4) so red/tinted glass is never buried inside a central spine, and point rear jet turbine straight back (axis='z', rotationDeg=[0, 0, 0], radiusTop != radius)!
  * For rear-engine hot-rod vans (e.g. VW Kool Kombi): curve the VW nose dome smoothly in plan & profile; NEVER add a flat rectangular 'roof_panel' box (the white roof & rounded crown come directly from the 'body' loft!); sculpt an angled RED rear roof spoiler ('extrude' axis='x' inside 'body' with offset=[0, 0, 0] and exact rear points2d e.g. [[24, 22], [31, 27], [30, 29], [23, 25]], depth=23.0 — NEVER put non-zero Z in offset!); step down the upper rear engine bay under the wing; mount thin raised dark 'sunroof' bars along the top of the curved roof; place exposed dark gunmetal 'engine' block + circular fan pulley inside the rear bay; omit clumsy protruding 'glass' boxes on flat-nose vans (UV atlas paints flush split/cab windows cleanly) or use a sleek flush loft inside [-length/2..+length/2]; keep wheels compact inside wheel arches (radius ~4.8-5.5 mm, rimLipColorHex=null); add thin hugging chrome front/rear bumpers, twin upturned tapered exhausts (axis='z', rotationDeg=[-28, 0, 0], offset=[4.5, 5.5, 29.0], mirrorX=true), and TWIN thin chrome wheelie rail arms (size=[1.4, 1.4, 7.5], offset=[4.2, 3.0, 31.0], mirrorX=true) + center tail roller (cylinder axis='x', offset=[0, 2.5, 34.5]) — NEVER a single fat block!
- Use 10-14 'loft' stations on the main 'body' hull (subdivisions >= 44, radialSegments >= 18) capturing every silhouette contour accurately.
- Euler rotationDeg convention ([rx, ry, rz] degrees): keep ry=0, rz=0 unless needed; on boxes, rx > 0 tilts top (+Y) backward (+Z); on Z-aligned cylinders, rx < 0 tilts +Z rear tip UPWARD (+Y), NEVER use rx=-90 on rear turbines!
- Whenever mirrorX=true, offset[0] / offsetX MUST be non-zero (NEVER 0.0).
- On fendered vans/cars, tuck wheels inside wheel arches (trackHalfWidth + max(frontWidth, rearWidth)/2 <= dimensionsMm.width/2 - 0.3)."""


def _parse_mesh_spec_json(raw_json: str) -> DiecastMeshSpec:
    data = json.loads(raw_json)
    for part in data.get("parts") or []:
        for prim in part.get("primitives") or []:
            k = prim.get("kind")
            if k == "wheels":
                prim["kind"] = "wheel_set"
            elif k in ("cone", "frustum"):
                prim["kind"] = "cylinder"
    return DiecastMeshSpec.model_validate(data)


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
            http_options=types.HttpOptions(timeout=90_000),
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
                msg = str(exc).lower()
                if any(
                    code in msg
                    for code in ("503", "504", "429", "404", "unavailable", "deadline_exceeded", "timed out", "timeout")
                ):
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
            return _parse_mesh_spec_json(text)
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
            return _parse_mesh_spec_json(text)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"Gemini mesh repair failed: {exc}") from exc
