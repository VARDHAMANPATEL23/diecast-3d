# Diecast-to-3D Progress

## Phase 1: Setup
- [x] System check: Node v26.12.1 (>=20), Python 3.14.4 (& 3.12), Git 2.56.1, CMake 4.2.3, 8 cores, 14 GiB RAM, 146 GiB free disk (>=30 GB).
- [x] Skills installed (`-g -a antigravity`): `frontend-design`, `webapp-testing` (`anthropics/skills`), `vercel-react-best-practices` (`vercel-labs/agent-skills`).
- [x] Scaffolded Next.js `web/` with `bun` (`--ts --app --eslint --src-dir --use-bun`), installed `three`, `@types/three`, `vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `@playwright/test`, and Playwright Chromium.
- [x] Created `.venv` (Python 3.14.4) with `numpy`, `opencv-contrib-python`, `trimesh`, `pymeshlab`, `pydantic`, `pytest`, `ruff` and froze `pipeline/requirements.txt`.
- [x] Created `Makefile`, `pytest.ini`, `skills/photogrammetry/SKILL.md`, `pipeline/` package skeleton, and placeholder tests (`make test` and `make lint` pass).
- [ ] `apt` system packages (`colmap`, `tesseract-ocr`, build deps) — awaiting user approval for `sudo`
- [ ] OpenMVS CPU build in `~/tools/openMVS` — awaiting user approval for `~/tools` + build deps
- [ ] Phase 1 Gate (`colmap -h`, `DensifyPointCloud -h`, `make test`)

## Tool / Command Differences Recorded
- Using `bun` / `bunx` instead of `npm` / `npx` for `web/` per user instruction.
- `npx skills` requires `-y` (`npx -y skills ...`) for non-interactive runs if not already cached.
- `create-next-app@latest` used `--use-bun --yes --disable-git`.
- Used `web/vitest.config.mts` (instead of `.ts`) to avoid Vite CJS/ESM loader warning.
