"""Configuration and environment helpers for the Gemini 3D pipeline."""

import os
import re
from dataclasses import dataclass
from pathlib import Path

SLUG_RE = re.compile(r"^[a-z0-9-]{1,64}$")
DEFAULT_MODEL = "gemini-2.5-flash"
FALLBACK_MODELS = ("gemini-2.5-flash", "gemini-3.6-flash", "gemini-3.7-flash", "gemini-3.5-flash", "gemini-3.8-flash")
MAX_PHOTO_BYTES = 8 * 1024 * 1024
MAX_PHOTO_DIM = 1600
STAGE_ORDER = ("validate", "analyze", "synthesize", "build_mesh")


def load_dotenv_if_present(root: Path | None = None) -> None:
    """Populate os.environ from a local .env file without overwriting set keys."""
    base = root or Path.cwd()
    env_file = base / ".env"
    if not env_file.is_file():
        return
    for raw_line in env_file.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def get_gemini_api_key(root: Path | None = None) -> str | None:
    """Read the Gemini API key from environment or .env."""
    load_dotenv_if_present(root)
    for var in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GEMINI_API"):
        val = os.environ.get(var, "").strip()
        if val:
            return val
    return None


@dataclass(frozen=True)
class PipelineConfig:
    """Resolved runtime configuration for a pipeline run."""

    api_key: str | None
    model: str
    work_dir: Path
    library_dir: Path

    @classmethod
    def from_env(
        cls,
        work_dir: Path = Path("work"),
        library_dir: Path = Path("library"),
        root: Path | None = None,
    ) -> "PipelineConfig":
        load_dotenv_if_present(root)
        return cls(
            api_key=get_gemini_api_key(root),
            model=os.environ.get("GEMINI_MODEL", DEFAULT_MODEL),
            work_dir=work_dir,
            library_dir=library_dir,
        )
