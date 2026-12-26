# Diecast-to-3D Progress

## Target Test Car (from user)
- Name: `THE DARK KNIGHT BATMOBILE`
- Product no: `JJL13-N7C5`

## Architecture Pivot
- Switched from local COLMAP/OpenMVS/Tesseract to an **all-cloud Gemini API pipeline** (`google-genai` in Python, `@google/genai` in Next.js) per user instruction.
- Removed `~/tools`, `~/.cache/vcpkg`, and `skills/photogrammetry`.
- Updated `BUILD.md`, `Makefile`, `pipeline/requirements.txt`, and `web/package.json`.

## Phase 1: Setup
- [x] System check: Node v26.12.1, Bun 1.4.3, Python 3.14.4.
- [x] Skills installed (`-g -a antigravity`): `frontend-design`, `webapp-testing`, `vercel-react-best-practices` (+ `design-taste-frontend`, `stitch-design-taste`, `high-end-visual-design`, `gpt-taste`, `find-skills`).
- [x] Next.js `web/` with `bun`, `three`, `@types/three`, `@google/genai`, `vitest`, `@testing-library/react`, `@playwright/test`.
- [x] Python `.venv` with `google-genai`, `numpy`, `trimesh`, `pydantic`, `pillow`, `pytest`, `ruff`.
- [x] Phase 1 Gate (`make test && make lint`) passed.

## Phase 2: Gemini 3D Pipeline (`pipeline/`)
- [x] `errors.py`, `config.py`, `schema.py`, `gemini_client.py` (`google-genai` structured output).
- [x] Stages: `validate` -> `analyze` -> `synthesize` -> `build_mesh` + `--from` resumption & exit codes 0/2/3.
- [x] Unit tests (`14 passed`) + integration tests (`2 passed`) + `ruff check pipeline` passed.
- [x] Live Gemini API test run on `THE DARK KNIGHT BATMOBILE` (`JJL13-N7C5`): generated `library/the-dark-knight-batmobile/model.glb` (`81.75 x 37.78 x 20.53 mm`, 5 parts: `body`, `glass`, `wheels`, `chassis`, `trim`).
