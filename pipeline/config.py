"""Configuration and environment helpers for the multi-provider 3D pipeline."""

import os
import re
from dataclasses import dataclass
from pathlib import Path

SLUG_RE = re.compile(r"^[a-z0-9-]{1,64}$")
DEFAULT_MODEL = "gemini-2.5-flash"
FALLBACK_MODELS = ("gemini-2.5-flash", "gemini-3.6-flash", "gemini-3.7-flash", "gemini-3.5-flash", "gemini-3.8-flash")
MAX_PHOTO_BYTES = 8 * 1024 * 1024
MAX_PHOTO_DIM = 1024
STAGE_ORDER = ("validate", "analyze", "synthesize", "build_mesh")

PROVIDER_DEFAULT_MODELS: dict[str, str] = {
    "gemini": DEFAULT_MODEL,
    "openai": "gpt-4.1",
    "anthropic": "claude-sonnet-4-20250514",
    "xai": "grok-2-vision-1212",
}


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


def get_provider_api_key(provider: str, root: Path | None = None) -> str | None:
    """Read a provider's default server API key from environment or .env."""
    load_dotenv_if_present(root)
    norm = provider.strip().lower()
    env_map = {
        "gemini": ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GEMINI_API"),
        "openai": ("OPENAI_API_KEY",),
        "anthropic": ("ANTHROPIC_API_KEY",),
        "xai": ("XAI_API_KEY", "GROK_API_KEY"),
    }
    for var in env_map.get(norm, ()):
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
    provider: str = "gemini"

    @classmethod
    def from_env(
        cls,
        work_dir: Path | None = None,
        library_dir: Path | None = None,
        root: Path | None = None,
        provider: str = "gemini",
        api_key: str | None = None,
        model: str | None = None,
    ) -> "PipelineConfig":
        load_dotenv_if_present(root)
        norm_provider = (provider or os.environ.get("AI_PROVIDER", "gemini")).strip().lower()
        resolved_key = api_key.strip() if api_key else get_provider_api_key(norm_provider, root)
        resolved_model = (
            model.strip()
            if model
            else os.environ.get("GEMINI_MODEL", PROVIDER_DEFAULT_MODELS.get(norm_provider, DEFAULT_MODEL))
        )
        return cls(
            api_key=resolved_key,
            model=resolved_model,
            work_dir=work_dir or Path(os.environ.get("WORK_DIR", "work")),
            library_dir=library_dir or Path(os.environ.get("LIBRARY_DIR", "library")),
            provider=norm_provider,
        )
