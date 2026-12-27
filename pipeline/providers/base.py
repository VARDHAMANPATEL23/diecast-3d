"""Shared prompts, schemas, error scrubbing, and factory for multi-provider 3D vision models."""

import json
import re
from pathlib import Path
from typing import Protocol

from pydantic import BaseModel, Field

from pipeline.errors import GeminiError
from pipeline.schema import CarAnalysis, DiecastMeshSpec

OCR_SYSTEM_PROMPT = """You read Hot Wheels / diecast car packaging cards and loose diecast cars.
Extract visible text lines, the casting/car name, and any product/model number (such as JJL13-N7C5, FYB42, HXD63)."""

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


class OcrResult(BaseModel):
    """Structured OCR extraction result from a packaging/diecast photograph."""

    candidateLines: list[str] = Field(default_factory=list)
    detectedName: str | None = None
    detectedModelNumber: str | None = None


class Vision3DProvider(Protocol):
    """Common multimodal 3D synthesis interface implemented across AI providers."""

    provider_name: str

    def extract_ocr(self, image_bytes: bytes, mime_type: str) -> OcrResult: ...

    def analyze_car(
        self,
        name: str | None,
        model_number: str | None,
        photo_paths: list[Path],
    ) -> CarAnalysis: ...

    def synthesize_mesh(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
    ) -> DiecastMeshSpec: ...

    def repair_mesh_spec(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
        prior_spec: DiecastMeshSpec,
        issues: list[str],
    ) -> DiecastMeshSpec: ...


def sanitize_error_message(message: str, api_key: str | None = None) -> str:
    """Redact API keys from error text before returning or logging."""
    cleaned = message
    if api_key and len(api_key) >= 6:
        cleaned = cleaned.replace(api_key, "[REDACTED]")
    cleaned = re.sub(r"\b(AIza[0-9A-Za-z_-]{16,}|sk-[A-Za-z0-9_-]{16,}|xai-[A-Za-z0-9_-]{16,})\b", "[REDACTED]", cleaned)
    return cleaned


def strip_json_fences(raw_text: str) -> str:
    """Strip optional Markdown code fences around JSON output."""
    text = raw_text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return text


def parse_mesh_spec_json(raw_json: str) -> DiecastMeshSpec:
    """Parse and normalize DiecastMeshSpec JSON output across AI models."""
    data = json.loads(strip_json_fences(raw_json))
    for part in data.get("parts") or []:
        for prim in part.get("primitives") or []:
            k = prim.get("kind")
            if k == "wheels":
                prim["kind"] = "wheel_set"
            elif k in ("cone", "frustum"):
                prim["kind"] = "cylinder"
    return DiecastMeshSpec.model_validate(data)


def mime_type_for_path(path: Path) -> str:
    return "image/png" if path.suffix.lower() == ".png" else "image/jpeg"


def create_provider(
    provider: str,
    api_key: str,
    model: str | None = None,
) -> Vision3DProvider:
    """Instantiate the requested multimodal AI provider with the supplied API key."""
    norm = (provider or "gemini").strip().lower()
    if not api_key or not api_key.strip():
        raise GeminiError("provider", f"API key is required for provider '{norm}'.")

    if norm == "gemini":
        from pipeline.providers.gemini_provider import GeminiProvider

        return GeminiProvider(api_key=api_key.strip(), model=model or "gemini-2.5-flash")
    if norm in ("openai", "chatgpt"):
        from pipeline.providers.openai_compat_provider import OpenAICompatProvider

        return OpenAICompatProvider(
            api_key=api_key.strip(),
            model=model or "gpt-4.1",
            provider_name="openai",
            base_url=None,
        )
    if norm in ("xai", "grok"):
        from pipeline.providers.openai_compat_provider import OpenAICompatProvider

        return OpenAICompatProvider(
            api_key=api_key.strip(),
            model=model or "grok-2-vision-1212",
            provider_name="xai",
            base_url="https://api.x.ai/v1",
        )
    if norm in ("anthropic", "claude"):
        from pipeline.providers.anthropic_provider import AnthropicProvider

        return AnthropicProvider(api_key=api_key.strip(), model=model or "claude-sonnet-4-20250514")

    raise GeminiError("provider", f"Unsupported AI provider '{provider}'. Use gemini, openai, anthropic, or xai.")
