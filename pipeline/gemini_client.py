"""Backwards-compatible Gemini client delegating to pipeline.providers.GeminiProvider."""

from pipeline.providers.base import (
    ANALYZE_SYSTEM_PROMPT,
    OCR_SYSTEM_PROMPT,
    SYNTHESIZE_SYSTEM_PROMPT,
    parse_mesh_spec_json,
)
from pipeline.providers.gemini_provider import GeminiProvider

_parse_mesh_spec_json = parse_mesh_spec_json
GeminiClient = GeminiProvider

__all__ = [
    "ANALYZE_SYSTEM_PROMPT",
    "OCR_SYSTEM_PROMPT",
    "SYNTHESIZE_SYSTEM_PROMPT",
    "GeminiClient",
    "_parse_mesh_spec_json",
]
