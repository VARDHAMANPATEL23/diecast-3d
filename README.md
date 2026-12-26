# Diecast-to-3D

Search a diecast car by name, model number (e.g. `JJL13-N7C5`), or package photo, inspect its Hot Wheels Wiki metadata, and view or generate a multi-part 3D `.glb` model built via the **Google Gemini API** with live WebGL orbit, zoom, and part recolouring.

## Architecture

- **All-Cloud Gemini API Pipeline (`google-genai` & `@google/genai`):**
  - Multimodal card/car photo identification (`POST /api/ocr`)
  - Geometric car analysis & structured 3D mesh specification synthesis (`DiecastMeshSpec`)
  - Grounded glTF 2.0 binary (`.glb`) compiler in both Python (`pipeline/stages/build_mesh.py`) and TypeScript (`web/src/lib/meshBuilder.ts`)
- **Hot Wheels Wiki Integration (`web/src/lib/wiki.ts`):**
  - Server-side lookup against `hotwheels.fandom.com/api.php`, 24-hour cache, 1 request/second rate limit, 8-second timeout, plain-text sanitization, and CC BY-SA attribution. Wiki images are display-only.
- **Interactive 3D Viewer (`web/src/components/Viewer.tsx`):**
  - Three.js `GLTFLoader`, `OrbitControls`, `RoomEnvironment` IBL lighting, camera auto-framing, resize observer, GPU resource disposal on unmount, and per-part material tinting (`ColorPicker`).

## Setup

### Prerequisites
- Node.js 20+ and Bun 1.4+
- Python 3.10+
- Google Gemini API key (`GEMINI_API_KEY`, `GOOGLE_API_KEY`, or `GEMINI_API` in `.env`)

### Install
```bash
cp .env.example .env
# Add your Gemini API key to .env
make setup
```

## Running the Web App
```bash
make dev
```
Open `http://localhost:3000`. Featured models in `library/` load immediately, and you can search Hot Wheels castings, scan a package card photo, or generate a new 3D `.glb` from the studio form.

## Running the Python CLI Pipeline
```bash
.venv/bin/python -m pipeline build \
  --name "THE DARK KNIGHT BATMOBILE" \
  --model-number "JJL13-N7C5" \
  --slug the-dark-knight-batmobile
```
Optional flags:
- `--photos <dir>`: directory of JPG/PNG car angles (max 8 MB each, automatically resized <= 1600 px for cloud upload)
- `--from <stage>`: resume from `validate`, `analyze`, `synthesize`, or `build_mesh`
- `--work <dir>` / `--library <dir>`: override working or output directories

Exit codes: `0` success, `2` invalid input/image, `3` pipeline/API stage failure.

## Photo Capture Guide (For Best Gemini 3D Results)
1. Place the diecast car on a plain matte surface under soft, even lighting.
2. Capture 3–6 sharp JPG/PNG photos covering front, side profile, rear, and three-quarter top views.
3. Avoid harsh specular glare or cluttered backgrounds.

## Adding a Prebuilt Model Manually
Place `model.glb` and `manifest.json` (`schemaVersion: 1`) under `library/<slug>/` where `<slug>` matches `^[a-z0-9-]{1,64}$`.

## Verification & Tests
```bash
make lint
make test
make test-slow
make test-e2e
cd web && bunx tsc --noEmit && bun run build
```

## Known Limits
- Gemini-generated 3D meshes synthesize parametric multi-station lofts, wheels, and aero parts rather than metric laser/photogrammetry point clouds; fine embossed decals and transparent interior cockpits are approximated.
- Tinting a material multiplies its base colour factor and is not a physical repaint of multi-colour liveries.
- Underside chassis detail is minimal unless explicitly captured in uploaded photos.
