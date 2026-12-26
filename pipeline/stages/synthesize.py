"""Stage 3: 3D mesh specification synthesis via Gemini API."""

import json
from pathlib import Path

from pipeline.errors import StageError
from pipeline.gemini_client import GeminiClient
from pipeline.schema import CarAnalysis, DiecastMeshSpec


def run_synthesize(
    client: GeminiClient,
    slug: str,
    analysis: CarAnalysis,
    photo_paths: list[Path],
    work_dir: Path,
) -> DiecastMeshSpec:
    """Call Gemini to synthesize a multi-part DiecastMeshSpec."""
    spec = client.synthesize_mesh(analysis=analysis, photo_paths=photo_paths)
    if not spec.parts:
        raise StageError("synthesize", "Gemini returned 0 mesh parts.")

    stage_dir = work_dir / slug / "synthesize"
    stage_dir.mkdir(parents=True, exist_ok=True)
    payload = spec.model_dump()
    (stage_dir / "mesh_spec.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    (stage_dir / "done.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return spec
