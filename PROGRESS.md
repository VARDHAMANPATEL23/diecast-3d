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

## Phase 3: Lookup, Cloud Vision & Server 3D APIs (`web/`)
- [x] `env.ts`, `wiki.ts` (24h cache, 1 req/s rate limit, 8s timeout, plain text sanitization, attribution).
- [x] `imageValidation.ts`, `gemini.ts` (`@google/genai` OCR + 3D `DiecastMeshSpec` generation), `meshBuilder.ts` (pure TS glTF 2.0 binary `.glb` compiler), `library.ts` (atomic write, slug validation, schemaVersion 1 parser).
- [x] Routes: `/api/search`, `/api/ocr`, `/api/generate`, `/api/models`, `/api/models/[slug]`, `/api/models/[slug]/glb`.
- [x] Phase 3 Gate (`make test` — 14 pytest + 14 vitest, `make lint`) passed.

## Phase 4: Website UI & Design Gate (`web/`)
- [x] Direction `product-performs` (seed `1647250204`): `Green-black and bone` palette, `Clash Grotesk` typography, `SearchBox`, `ResultList`, `CarDetails`, Three.js `Viewer` (`OrbitControls`, `RoomEnvironment`, full GPU disposal), `ColorPicker`, `CloudGenerator`.
- [x] 4 CC-licensed Hot Wheels / motorsport photos downloaded & credited via `assets.mjs`.
- [x] `lint.mjs` (`0 FAIL, 0 WARN`), `inspect.mjs` at 1440 / 768 / 390px (`0 FAIL, 1 WARN`), `19` Vitest tests passed.

## Phase 5: End-to-End & Finish
- [x] Playwright E2E suite (`tests/e2e/app.spec.ts`): all 5 flows verified (`4 passed`).
- [x] Updated `README.md` with setup, pipeline CLI, capture guide, and limits.
## Phase 6: Sculpted Silhouette, Two-Tone Wheels & 6-Zone PBR Fidelity Upgrade
- [x] Upgraded `pipeline/stages/build_mesh.py` & `web/src/lib/meshBuilder.ts`: sculpted multi-beltline loft rings with circular wheel-arch carving, two-tone dark rubber tires (`wheels`) + hollow chrome spoked alloy rims (`wheels_rim`), `rotationDeg` support on cylinders, and crease-aware smooth normals (crisp 0.85 threshold on matte stealth cars, silky 0.72 on gloss).
- [x] Upgraded `pipeline/stages/texture_gen.py`: 6-zone `1024x1024` PBR UV atlas (`Top` with subtle `80` watermarks & ribbed sunroof, independent `+X` Right & `-X` Left flanks with aspect-ratio-corrected `"8 (MATTEL)"` roundel + cab/full windows, `Front` split/panoramic windshield + badge + headlights, `Rear` louvered flat-four engine bay + valve covers + pulley + taillights, and metallic `Bottom` diecast baseplate).
- [x] Upgraded `pipeline/stages/synthesize.py`, `pipeline/config.py`, `pipeline/gemini_client.py`, `web/src/lib/env.ts`, & `web/src/lib/gemini.ts`: set resilient `gemini-2.5-flash` primary with multi-model fallback (`HttpOptions(timeout=45000)`), Euler/mirror rules, and automatic geometric quality inspection + one-pass repair (`inspect_mesh_spec_quality`).
- [x] Rebuilt `kool-kombi-80th` and `the-dark-knight-batmobile`, passed full verification (`make lint`, `19` pytest unit, `20` vitest unit, `2` slow pytest integration, `tsc --noEmit`, `bun run build`, `4` Playwright E2E), and visually verified updated screenshots.
