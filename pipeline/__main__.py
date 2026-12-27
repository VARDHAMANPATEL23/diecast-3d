"""CLI entry point: python -m pipeline build ..."""

import argparse
import sys
from pathlib import Path

from pipeline.config import STAGE_ORDER, PipelineConfig
from pipeline.errors import PipelineError
from pipeline.run import run_pipeline


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="pipeline", description="Diecast-to-3D Gemini cloud pipeline")
    sub = parser.add_subparsers(dest="command", required=True)

    build_cmd = sub.add_parser("build", help="Generate a 3D GLB model via Gemini API")
    build_cmd.add_argument("--photos", type=Path, default=None, help="Directory of JPG/PNG photos")
    build_cmd.add_argument("--name", type=str, default=None, help="Diecast car name")
    build_cmd.add_argument("--model-number", type=str, default=None, help="Product/casting number")
    build_cmd.add_argument("--slug", type=str, required=True, help="Output slug (^[a-z0-9-]{1,64}$)")
    build_cmd.add_argument("--from", dest="from_stage", choices=STAGE_ORDER, default="validate")
    build_cmd.add_argument("--work", type=Path, default=Path("work"))
    build_cmd.add_argument("--library", type=Path, default=Path("library"))
    build_cmd.add_argument("--provider", type=str, default="gemini", choices=["gemini", "openai", "anthropic", "xai"])
    build_cmd.add_argument("--model", type=str, default=None, help="Optional provider model override")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    try:
        args = parser.parse_args(argv)
    except SystemExit as exc:
        return int(exc.code) if isinstance(exc.code, int) else 2

    if args.command == "build":
        cfg = PipelineConfig.from_env(
            work_dir=args.work,
            library_dir=args.library,
            provider=args.provider,
            model=args.model,
        )
        try:
            manifest = run_pipeline(
                slug=args.slug,
                photos_dir=args.photos,
                name=args.name,
                model_number=args.model_number,
                from_stage=args.from_stage,
                config=cfg,
            )
            print(f"Built {manifest.slug} -> {args.library / manifest.slug / manifest.glbPath}")
            return 0
        except PipelineError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return exc.exit_code
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
