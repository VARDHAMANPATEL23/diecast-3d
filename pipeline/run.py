"""Pipeline orchestrator with stage caching, Wiki reference fetching, and --from resumption."""

import json
from pathlib import Path

from pipeline.config import STAGE_ORDER, PipelineConfig
from pipeline.errors import InputError, StageError
from pipeline.providers.base import Vision3DProvider, create_provider
from pipeline.schema import CarAnalysis, DiecastMeshSpec, Manifest
from pipeline.stages.analyze import run_analyze
from pipeline.stages.build_mesh import run_build_mesh
from pipeline.stages.synthesize import run_synthesize
from pipeline.stages.validate import ValidationReport, validate_inputs
from pipeline.wiki_refs import fetch_wiki_reference_images


def run_pipeline(
    slug: str,
    photos_dir: Path | None,
    name: str | None,
    model_number: str | None,
    from_stage: str = "validate",
    config: PipelineConfig | None = None,
) -> Manifest:
    """Execute the cloud Gemini 3D pipeline from the requested stage onward."""
    if from_stage not in STAGE_ORDER:
        raise InputError(f"Unknown stage '{from_stage}'. Valid stages: {', '.join(STAGE_ORDER)}")

    cfg = config or PipelineConfig.from_env()
    start_idx = STAGE_ORDER.index(from_stage)
    stage_root = cfg.work_dir / slug

    # Stage 1: validate
    validate_done = stage_root / "validate" / "done.json"
    if start_idx <= 0 or not validate_done.exists():
        report = validate_inputs(
            slug=slug,
            photos_dir=photos_dir,
            name=name,
            model_number=model_number,
            work_dir=cfg.work_dir,
        )
    else:
        report = ValidationReport.model_validate_json(validate_done.read_text(encoding="utf-8"))

    photo_paths = [Path(p) for p in report.prepared_photos]
    need_gemini = start_idx <= 2 or not (stage_root / "synthesize" / "mesh_spec.json").exists()

    if need_gemini and (report.name or report.model_number):
        refs_dir = stage_root / "refs"
        existing_refs = sorted(refs_dir.glob("*.jpg")) if refs_dir.is_dir() else []
        if not existing_refs:
            existing_refs = fetch_wiki_reference_images(
                name=report.name,
                model_number=report.model_number,
                out_dir=refs_dir,
                max_images=4,
            )
        photo_paths = [*photo_paths, *existing_refs]

    client: Vision3DProvider | None = None
    if need_gemini:
        try:
            client = create_provider(
                provider=cfg.provider,
                api_key=cfg.api_key or "",
                model=cfg.model,
            )
        except Exception as exc:
            if isinstance(exc, StageError):
                raise
            raise StageError("provider", str(exc)) from exc

    # Stage 2: analyze
    analyze_done = stage_root / "analyze" / "analysis.json"
    if start_idx <= 1 or not analyze_done.exists():
        assert client is not None
        analysis = run_analyze(
            client=client,
            slug=slug,
            name=report.name,
            model_number=report.model_number,
            photo_paths=photo_paths,
            work_dir=cfg.work_dir,
        )
    else:
        analysis = CarAnalysis.model_validate_json(analyze_done.read_text(encoding="utf-8"))

    # Stage 3: synthesize
    synth_done = stage_root / "synthesize" / "mesh_spec.json"
    if start_idx <= 2 or not synth_done.exists():
        assert client is not None
        spec = run_synthesize(
            client=client,
            slug=slug,
            analysis=analysis,
            photo_paths=photo_paths,
            work_dir=cfg.work_dir,
        )
    else:
        spec = DiecastMeshSpec.model_validate_json(synth_done.read_text(encoding="utf-8"))

    # Stage 4: build_mesh
    manifest = run_build_mesh(
        spec=spec,
        slug=slug,
        source_photo_count=len(photo_paths),
        work_dir=cfg.work_dir,
        library_dir=cfg.library_dir,
    )
    (stage_root / "summary.json").write_text(
        json.dumps(manifest.model_dump(), indent=2),
        encoding="utf-8",
    )
    return manifest
