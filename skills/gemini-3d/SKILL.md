---
name: gemini-3d
description: Working commands, SDK patterns, schema constraints, and troubleshooting for the all-cloud Diecast-to-3D Gemini API pipeline (Python google-genai and TypeScript @google/genai).
---

# Gemini 3D Cloud Pipeline Notes

## Architecture
- **100% Cloud AI Pipeline** using the Google Gemini API (`google-genai` in Python, `@google/genai` in Next.js server routes).
- Zero local photogrammetry (`COLMAP`/`OpenMVS`) or local OCR (`tesseract-ocr`) dependencies.
- Default model: `gemini-2.5-flash` (configurable via `GEMINI_MODEL`).
- API authentication: `GEMINI_API_KEY` environment variable (server-side / CLI only).

## Structured 3D Mesh Synthesis Flow
1. **Validate (`validate.py`)**: Validate uploaded JPG/PNG photos (magic bytes, size <= 8 MB, optional resize <= 1600 px) or car name/model number query.
2. **Analyze (`analyze.py`)**: Multimodal Gemini call extracts casting name, model number, real-world 1:64 scale dimensions (`dimensionsMm`), silhouette cues, and surface materials.
3. **Synthesize (`synthesize.py`)**: Gemini structured JSON output (`DiecastMeshSpec`) produces named parts (`body`, `glass`, `wheels`, `chassis`, `trim`) with spline-lofted cross-sections, wheel sets, extruded aero fins/spoilers, primitives, and/or explicit indexed triangle meshes.
4. **Compile & Export (`build_mesh.py` / `meshBuilder.ts`)**: Compiles `DiecastMeshSpec` into watertight indexed 3D geometry, orients `+Y` up with base at `y=0` and centered at `x=z=0`, scales to metres (`mm / 1000`), and exports binary glTF 2.0 (`model.glb`) + `manifest.json` (`schemaVersion: 1`).
