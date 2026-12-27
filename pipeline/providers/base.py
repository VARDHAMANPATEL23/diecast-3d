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
3. Exact edition colors & materials: body hex, roof hex, glass tint (e.g. crimson red glass #B81D2E vs light blue #7AC4D6 vs dark smoke), wheel spoke color, wheel rim outer stripe/lip hex, decals/badges, exhaust/engine finishes.
CRITICAL: User-uploaded photos ALWAYS define the authoritative edition colors (body hex, accents, decals, glass tint). Online casting reference images are for multi-angle 3D silhouette/anatomy ONLY — never let an alternate online colorway override user photos!"""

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
- Sculpted CAD primitives available in each part's `primitives` array:
  * `loft`: multi-station hull (`stations`, `subdivisions`, `radialSegments`, `offsetX`, `mirrorX`, `creased`). Set `creased=false` for smooth rounded diecast vans/curves, `creased=true` for crisp stealth/wedge armor creases. Keep main `body` hull centered (`offsetX=0.0`, `mirrorX=false`). Only use `offsetX != 0, mirrorX=true` on narrow auxiliary fender pods/sponsons (`halfWidth <= 6.5` mm).
  * `extrude`: beveled 2D profile (`axis='x'|'z'`, `points2d`, `depth`, `bevelSize` e.g. `0.35-0.8` mm for chamfered plates/wings, `offset`, `rotationDeg`, `mirrorX`). CRITICAL: for `axis='x'`, `points2d` already uses car `(Z, Y)` world coords — keep `offset=[0, 0, 0]` for centered spoilers and `[x_off, 0, 0]` (ALWAYS `offset[1]=0.0, offset[2]=0.0`!) for mirrored fins/pods, with `rotationDeg=[0, 0, 0]` on long side pods so panels never double-offset into floating wings! (`mirrorX=true` requires `offset[0] != 0`).
  * `tube`: swept smooth 3D Catmull-Rom tubular path (`points3d: [[x,y,z], ...]`, `radius`, `tubularSegments`, `radialSegments`, `closed`, `mirrorX`). Ideal for curved wrap-around chrome bumpers, bent upturned exhausts (`mirrorX=true` with non-zero X coords in `points3d`), curved wheelie rails, tubular rollcages, and A-arm suspension struts!
  * `lathe`: revolved axisymmetric profile (`profile2d: [[radius, y], ...]`, `axis='x'|'y'|'z'`, `offset`, `rotationDeg`, `sections`, `mirrorX`). Ideal for conical jet turbine nozzles, velocity stacks / intake trumpets, round chrome headlight bowls, and domed caps!
  * `wheel_set`: staggered `frontTrackHalfWidth`, `rearTrackHalfWidth`, `rimColorHex` (chrome `#DFE4E9` vs tactical black `#1C1E22`), `rimLipColorHex` (e.g. `#D6242E` red rim stripe), `spokeCount`.
  * `box` / `cylinder`: simple structural slabs, engine pulleys (`metallic <= 0.25` for dark cast-iron engine/matte ragtop!), underbody baseplates (~1.8 mm thick). Keep horizontal `axis='x'` wheelie tail roller cylinders at `rotationDeg=[0, 0, 0]`!
Strict multi-subassembly topology rules:
- For open-wheel armored stealth cars (e.g. Dark Knight Tumbler): keep `body` `metallic <= 0.25` for matte stealth paint; keep central nose spine narrow (`halfWidthBottom <= 5.5` mm at front nose), set `creased=true` for sharp faceted armor, add compact mirrored front fender pods (`loft` or `extrude` `axis='x'` spanning ONLY `z in [-36..-18]`, `offset=[11.5, 0, 0]`, `rotationDeg=[0, 0, 0]`, `mirrorX=true`) arching cleanly over exposed front tires (NEVER long full-car floating slabs!), add tubular `tube` suspension A-arms bridging nose to front pods, add 4 sleek beveled angled rear aero tail fins (`extrude` `axis='x'` anchored cleanly into rear deck `z in [12..34], y in [10..20]`, `offset=[7.5, 0, 0]` and `[11.5, 0, 0]`, `depth=1.4`, `bevelSize=0.25`, `mirrorX=true`), place `glass` canopy proud above ALL body lofts (`glass yTop >= overlapping body yTop + 0.4`) so translucent crimson `#B81D2E` / tinted glass is never buried inside a central spine, and sculpt the rear jet turbine nozzle with a `lathe` cone pointing straight back (`axis='z'`, `rotationDeg=[0, 0, 0]`)!
- For rear-engine hot-rod vans (e.g. VW Kool Kombi): include FULL side graphic words (`sideBadgeText="80 MATTEL"`); set `creased=false` for filleted rounded van corners; NEVER add ANY flat `roof_panel` `box` OR center roof `extrude` slab spanning middle roof (`z < 12`) — the smooth contoured two-tone roof & crown come strictly from the `body` loft! Only add ONE `extrude` (`axis='x'`) on `body`: the angled RED cantilevered rear roof spoiler at `z in [21..30], y in [20..26], offset=[0, 0, 0]`; sculpt an OPEN stepped rear engine bay (`body` loft ends around `z=+24`, framed by short rear corner pillars); mount 4-5 thin matte-dark (`metallic <= 0.15`) transverse `sunroof` ragtop ribs hugging the roof crown; tuck the dark gunmetal `engine` assembly (`metallic <= 0.28`) INSIDE the rear bay (`z <= +length/2 - 2.0`, fan shroud + twin `lathe` intake trumpets + center pulley); omit protruding `glass` boxes on flat-nose vans (UV atlas renders crisp flush split windshields cleanly!); keep wheels compact inside wheel arches (`radius ~4.8-5.5` mm, `rimLipColorHex=null`); use `tube` paths for wrap-around chrome front bumper, twin bent upturned chrome exhausts (`mirrorX=true`), and twin slim chrome wheelie bars + horizontal center `cylinder` roller (`axis='x'`, `rotationDeg=[0, 0, 0]`)!
- For race pickup trucks (e.g. F-150 Lightning SuperTruck): ALWAYS match the user photo's exact colorway (`bodyColorHex`, lower aero skirt/accent hex, glass tint); sculpt a boxy muscular pickup hood (`yTop ~ 14-15 mm` and `halfWidthTop >= 10 mm` all the way to the front grille, NOT a sharp low wedge) rising cleanly at the cab windshield (`z in [-14..+6]`, `yTop ~ 21-23 mm`) then dropping sharply down to a low flat rear bed (`yTop ~ 13-14 mm`); add a wide thin low dark front aero splitter overlapping cleanly into the nose (`axis='z'`, `points2d` `y in [1.0..2.8]`, `offset[2] + depth/2 >= body_front_z + 1.5` so there is ZERO gap!); mount twin slim vertical wing struts/endplates (`extrude` `axis='x'`, `depth=1.8`, `offset=[13.0, 0, 0]`, `mirrorX=true`) supporting ONE thin cantilevered rear wing blade (`points2d` vertical thickness <= 2.5 mm, e.g. `[[24, 21.5], [37, 22.8], [36.8, 24.5], [23.8, 23.0]]`, `offset=[0, 0, 0]`, `depth=29.0`) with OPEN AIR underneath the blade above the bed!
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
            elif k in ("pipe", "curve", "tube_path"):
                prim["kind"] = "tube"
            elif k in ("revolve", "lathed"):
                prim["kind"] = "lathe"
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
    if norm in ("github", "openrouter", "nvidia", "groq", "mistral"):
        from pipeline.providers.openai_compat_provider import OpenAICompatProvider

        compat_map = {
            "github": ("https://models.inference.ai.azure.com", "gpt-4o"),
            "openrouter": ("https://openrouter.ai/api/v1", "openrouter/free"),
            "nvidia": ("https://integrate.api.nvidia.com/v1", "meta/llama-3.2-90b-vision-instruct"),
            "groq": ("https://api.groq.com/openai/v1", "meta-llama/llama-4-scout-17b-16e-instruct"),
            "mistral": ("https://api.mistral.ai/v1", "pixtral-large-latest"),
        }
        base_url, default_model = compat_map[norm]
        return OpenAICompatProvider(
            api_key=api_key.strip(),
            model=model or default_model,
            provider_name=norm,
            base_url=base_url,
        )
    if norm in ("anthropic", "claude"):
        from pipeline.providers.anthropic_provider import AnthropicProvider

        return AnthropicProvider(api_key=api_key.strip(), model=model or "claude-sonnet-4-20250514")

    raise GeminiError("provider", f"Unsupported AI provider '{provider}'. Use gemini, openai, anthropic, or xai.")
