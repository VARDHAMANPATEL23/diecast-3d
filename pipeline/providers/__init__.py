"""Multi-provider multimodal vision adapters for 3D diecast synthesis."""

from pipeline.providers.base import (
    ANALYZE_SYSTEM_PROMPT,
    OCR_SYSTEM_PROMPT,
    SYNTHESIZE_SYSTEM_PROMPT,
    OcrResult,
    Vision3DProvider,
    create_provider,
    parse_mesh_spec_json,
    sanitize_error_message,
)

__all__ = [
    "ANALYZE_SYSTEM_PROMPT",
    "OCR_SYSTEM_PROMPT",
    "SYNTHESIZE_SYSTEM_PROMPT",
    "OcrResult",
    "Vision3DProvider",
    "create_provider",
    "parse_mesh_spec_json",
    "sanitize_error_message",
]
