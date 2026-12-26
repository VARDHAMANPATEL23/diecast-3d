"""Typed pipeline errors with explicit CLI exit codes."""

from pathlib import Path


class PipelineError(Exception):
    """Base error for pipeline failures."""

    exit_code: int = 3


class InputError(PipelineError):
    """Invalid user input, slug, or uploaded image."""

    exit_code = 2


class StageError(PipelineError):
    """Pipeline stage failure."""

    exit_code = 3

    def __init__(self, stage: str, message: str, log_path: Path | None = None) -> None:
        self.stage = stage
        self.log_path = log_path
        detail = f"[{stage}] {message}"
        if log_path is not None:
            detail = f"{detail} (see {log_path})"
        super().__init__(detail)


class GeminiError(StageError):
    """Failure calling or parsing the Gemini API."""
