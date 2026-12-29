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
- [x] Upgraded online reference pipeline (`pipeline/wiki_refs.py`, `pipeline/run.py`, `web/src/lib/wiki.ts`, `web/src/app/api/generate/route.ts`) to search both live web product images (`murl` extraction + dimension filtering) and Hot Wheels Wiki fallback queries regardless of user photo count, saving `refs/sources.json` alongside user photos.
- [x] Upgraded multi-volume CAD topology (`pipeline/schema.py`, `pipeline/stages/build_mesh.py`, `web/src/lib/meshBuilder.ts`): off-center & mirrored `LoftPrimitive` pods (`offsetX`, `mirrorX`, `creased`), tapered frustum `CylinderPrimitive` (`radiusTop`), staggered axle track widths (`frontTrackHalfWidth`, `rearTrackHalfWidth`), wheel spoke & outer lip color rings (`rimColorHex`, `rimLipColorHex` generating `wheels_lip`), and dark-basecoat repaint support in `Viewer.tsx`.
- [x] Rebuilt `kool-kombi-80th` (`HXD63` — angled rear wing, `engine` bay + pulley, `trim` twin wheelie bars & upturned exhausts, centered `28.45mm` body w/ wheel arches & `"8 (MATTEL)"` 6-zone PBR atlas) and `the-dark-knight-batmobile` (`JJL13-N7C5` — open-wheel mirrored pods, crimson `#E53935` canopy glass, rear jet turbine, black 5-spoke wheels w/ `#E53935` red rim stripes), passing full `make lint`, `make test`, `make test-slow`, `bun run build`, and `make test-e2e`.

## Phase 7: Split Deployment (Vercel + Render) & Multi-Provider BYOK
- [x] Implemented `pipeline/providers/` (`GeminiProvider`, `OpenAICompatProvider` for ChatGPT & xAI Grok, `AnthropicProvider` for Claude via tool schema output) with API key sanitization and CLI `--provider`/`--model` support.
- [x] Implemented FastAPI backend (`pipeline/server.py`, `pipeline/wiki_search.py`, `render.yaml`) exposing `/health`, `/api/models`, `/api/models/{slug}`, `/api/models/{slug}/glb`, `/api/search`, `/api/ocr`, async `/api/generate` + `/api/jobs/{jobId}` polling, and automatic library seeding for Render Persistent Disk.
- [x] Updated `web/` for Vercel + Render split deployment (`BACKEND_API_URL` / `NEXT_PUBLIC_API_BASE_URL` routing across Server & Client components) and added `AiProviderSettingsPanel` BYOK UI (`web/src/lib/aiSettings.ts`, `web/src/components/AiProviderSettings.tsx`) plus `DEPLOYMENT.md`.

## Phase 8: Sculpted CAD Primitives (`tube`, `lathe`, Beveled `extrude`) & PBR Surface Upgrade
- [x] Added `TubePrimitive` (parallel-transport Catmull-Rom 3D curves for wrap-around bumpers, curved exhausts, suspension A-arms, wheelie rails), `LathePrimitive` (revolved axisymmetric jet turbine nozzles, velocity stacks, headlight bowls), beveled/rotated `ExtrudeProfilePrimitive` (`bevelSize`, `rotationDeg`), profiled rubber tire treads, and smooth vs `creased` loft corner rings in `pipeline/schema.py`, `pipeline/stages/build_mesh.py`, `web/src/lib/meshBuilder.ts`, and `web/src/lib/gemini.ts`.
- [x] Upgraded `pipeline/stages/texture_gen.py`: 24-tooth serrated `80 MATTEL` seal, lower-rear cooling louvers, curved VW V-nose crease, stealth panel seams & micro-rivets, and dark matte charcoal albedo lift (`>= #22252A`) so shadows/bevels remain visible in WebGL.
- [x] Hardened `pipeline/providers/base.py`, `pipeline/stages/synthesize.py`, and `pipeline/stages/build_mesh.py` (anti-floating `extrude` Y/Z checks, alloy metallic clamp on `engine`/`sunroof`, up to 2 automated repair passes) and updated unit & integration tests (`29` pytest unit, `2` pytest slow, `24` vitest, `4` Playwright E2E WebGL tests passing).
- [x] Rebuilt `kool-kombi-80th` and `the-dark-knight-batmobile` cleanly with zero structural quality warnings and verified both updated WebGL renders in Chromium.

## Phase 9: Direct Three.js Code-Gen Workflow & `GLTFExporter` Framework
- [x] Replaced the coarse Python JSON geometry funnel in the primary web workflow with direct AI Three.js code-gen (`web/src/lib/threeCodeGen.ts` using Gemini 2.5 Flash Reasoning `thinkingBudget=16384`, plus multi-provider BYOK for Claude, ChatGPT `gpt-4.1`/`o3`, and Grok `grok-4`).
- [x] Built the shared Three.js CAD & Canvas PBR framework (`web/src/lib/threeFramework.ts`: `H.sculptLoft`, `H.extrudeZY`, `H.extrudeXY`, `H.tubeCurve`, `H.latheAxis`, `H.addWheel`, `H.makeColorTexture`, `H.finalizeCar`), strict isolated runtime + `GLTFExporter` compiler (`web/src/lib/threeSandbox.ts`), `/api/generate-three`, and `POST /api/models` storing `.glb`, `manifest.json`, and `builder.js`.
- [x] Updated `CloudGenerator.tsx` (client-side sandbox compilation + automatic error-repair pass) and `Viewer.tsx` (parent/ancestor group recolor & finish resolution across multi-mesh part groups).
- [x] Built and verified all 3 target diecast cars via `web/scripts/build-three-cars.ts`: `ford-f150-lightning-supertruck` (`9,552` tris), `kool-kombi-80th` (`10,684` tris), and `the-dark-knight-batmobile` (`8,180` tris).

## Phase 10: Nissan Maxima Multi-Config Benchmark & Garage Modding Studio
- [x] Probed all Gemini API models on the active key (`gemini-2.5-flash` online; `2.5-pro`/`2.5-flash-lite` 404, `3.5-3.8-flash`/`4-helium`/`4-hydrogen`/`3.1-flash-lite` 503/504 timeout, `4-neon`/`4-carbon`/`omni` 429 quota) and built 3 benchmark models for `NISSAN MAXIMA DRIFT CAR` (`JJK53-N7C5`) grounded with live Wikipedia 1:64 dimensions (`lookupVehicleDimensionsHint`: `73.3 × 26.4 × 21.7 mm`, `41.0 mm` wheelbase): `nissan-maxima-flash-fast` (`8,804` tris), `nissan-maxima-flash-thinking` (`7,988` tris), and `nissan-maxima-clean-base` (`7,684` tris).
- [x] Added `clean_base` vs `edition_livery` build mode in `CloudGenerator.tsx`, `threeCodeGen.ts`, and `/api/generate-three`.
- [x] Built interactive `GarageModPanel.tsx` + `garageMods.ts` (`ensureCarBoxUVs`, live Canvas livery presets, custom sticker upload, door lettering, JDM rim finishes, ride height & track stance sliders, and `GLTFExporter` `.glb` download).

## Phase 11: Multi-Provider Free & Paid Vision API Optimization
- [x] Expanded `PROVIDER_CATALOG` (`web/src/lib/aiSettings.ts`) & Python `create_provider` (`pipeline/providers/base.py`) to support zero-credit-card OpenAI-compatible vision APIs (**GitHub Models**, **OpenRouter `:free`**, **NVIDIA NIM**, **Groq**, **Mistral**, plus **Custom OpenAI URL / Ollama / LM Studio** via `X-AI-Base-Url`) alongside **Gemini**, **ChatGPT**, **Claude**, and **Grok**.
- [x] Added shared `web/src/lib/providerClient.ts` for SSRF validation on custom endpoints, API-key secret redaction (`sanitizeApiError`), resilient JSON extraction (`extractJsonPayload`), 4-photo priority capping (`selectPhotosForVisionProvider`), and automatic `response_format` 400/422 retry fallback (`callOpenAICompatibleChat`).
- [x] Added `POST /api/test-provider` live connection probe + tier-grouped **Free tiers (no credit card)** / **Paid BYOK providers** UI and **Test key** button in `AiProviderSettings.tsx`, backed by Vitest, Python unit/integration, build, and Playwright E2E checks.

## Phase 12: Multi-Agent Orchestrator, Vault, Hosted/Direct Modes & Render Critic
- [x] Added **Multi-Key Provider Vault** & dual **Execution Mode** (`hosted` proxy via `/api/orchestrate` vs `direct` browser BYOK calls to CORS-enabled providers & local Ollama) in `web/src/lib/aiSettings.ts` and `web/src/lib/directBrowserClient.ts`.
- [x] Added **Offscreen 3-Angle WebGL Snapshot Renderer** (`render` previews inside `compileThreeBuilderToGlb`) and **Browser IndexedDB / localStorage Model Persistence** (`web/src/lib/browserModels.ts`, hydrated in `CarWorkspace.tsx` and `StudioHome.tsx`) so Hosted Vercel builds persist without writable server disk.
- [x] Built the **4-Step Multi-Agent Orchestrator** (`plan` Vision Analyst -> `build` 3D Architect -> offscreen `critique` Render Critic -> `patch` Auto-Refine loop with cross-provider fallback) across `web/src/lib/orchestratorPrompts.ts`, `web/src/lib/orchestratorRunner.ts`, `/api/orchestrate`, `AiProviderSettings.tsx`, and `CloudGenerator.tsx`.
- [x] Live-benchmarked across real `.env` keys (`gemini-2.5-flash` Plan `11.2s` / Build `23.2s`; `nvidia/nemotron-3.5-lightning-30b-a3b` Blueprint-to-Three.js Build `68.9s` `5,767` chars) with full Vitest, Python, build, and Playwright E2E verification.

## Phase 13: Blueprint Two-Stage Orthographic Confirmation, GT3 RS & Tumbler Builds, and Plain White Mode
- [x] Built and visually calibrated **Porsche 911 GT3 RS (2023)** (`library/porsche-911-gt3-rs-blueprint/`, `12,460` tris, `71.66 × 33.48 × 21.47 mm`) with oval PDLS headlights, NACA hood vents, teardrop side glass, full-width crimson lightbar, twin center exhausts, rear diffuser, and swan-neck wing.
- [x] Rebuilt and visually calibrated **The Dark Knight Batmobile** (`library/the-dark-knight-batmobile/`, `JJL13-N7C5`, `12,276` tris, `71.2 × 42.81 × 23.58 mm`) from the Tumbler 4-view blueprint with twin front open-wheel pods, faceted matte stealth armor, translucent crimson canopy, rear jet turbine, 4 tail fins, and dual-rear-wheel red rim stripes.
- [x] Implemented **Stage 1 Orthographic Panel Confirmation -> Stage 2 3D Build** workflow (`web/src/lib/orthographicPanelSvg.ts`, `prepareOrthographicPlan` / `buildFromOrthographicPlan` in `orchestratorRunner.ts`, and `CloudGenerator.tsx` CAD 4-view preview + confirm action).
- [x] Added **Default diecast color** <-> **Plain white 3D model** toggle (`surfaceMode` across `garageMods.ts`, `ColorPicker.tsx`, `Viewer.tsx`, and `CarWorkspace.tsx`) with adaptive architectural clay contrast and shared 6-zone box UVs so full Garage liveries, racing stripes, custom stickers, door decals, and rim finishes layer cleanly over both Painted and Plain White modes.

## Phase 14: Repository Cleanup, Standalone E2E Split & shadcn/ui Refactoring
- [x] Split the Playwright E2E test harness out into standalone `../diecast-3d-viewer-e2e/` and removed E2E tests, Playwright config/dependency, starter SVG assets, placeholder stubs, duplicate root `assets/` folder, and temporary scratch directories from the git repository.
- [x] Installed and initialized `shadcn/ui` via `bun` (`components.json`, `src/lib/utils.ts`, Radix UI primitives: `button`, `card`, `input`, `label`, `badge`, `tabs`, `slider`, `select`, `alert`, `separator`) aligned to the dark architectural studio palette in `globals.css`.
- [x] Migrated all interactive frontend modules (`SearchBox`, `ResultList`, `CarDetails`, `ColorPicker`, `GarageModPanel`, `AiProviderSettings`, `CloudGenerator`, `Viewer`, `CarWorkspace`, `StudioHome`) to standard `shadcn/ui` primitives.
