# Diecast-to-3D

Search a diecast car by name, model number (e.g. `JJL13-N7C5`), or package photo, view its Hot Wheels Wiki details, and inspect a 3D `.glb` model generated and processed via the Google Gemini API with orbit, zoom, and recolour controls.

## Architecture
- **All-cloud Gemini API pipeline** (`google-genai` in Python, `@google/genai` in Next.js server routes): multimodal car identification, photo OCR, geometric analysis, and structured 3D mesh synthesis (`DiecastMeshSpec` -> glTF 2.0 `.glb`).
- Wiki images are display-only; wiki text is rendered strictly as plain text.
- `GEMINI_API_KEY` is used server-side / CLI-side only.

## Setup
*(Setup details, pipeline usage, cloud API config, adding a model, and known limits will be completed as each phase passes.)*
