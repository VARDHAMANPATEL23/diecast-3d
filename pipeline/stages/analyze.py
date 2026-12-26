"""Stage 2: Multimodal car analysis via Gemini API."""

import json
from pathlib import Path

from pipeline.gemini_client import GeminiClient
from pipeline.schema import CarAnalysis


def run_analyze(
    client: GeminiClient,
    slug: str,
    name: str | None,
    model_number: str | None,
    photo_paths: list[Path],
    work_dir: Path,
) -> CarAnalysis:
    """Call Gemini to extract car casting metadata, proportions, and palette."""
    analysis = client.analyze_car(
        name=name,
        model_number=model_number,
        photo_paths=photo_paths,
    )
    stage_dir = work_dir / slug / "analyze"
    stage_dir.mkdir(parents=True, exist_ok=True)
    payload = analysis.model_dump()
    (stage_dir / "analysis.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    (stage_dir / "done.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return analysis
