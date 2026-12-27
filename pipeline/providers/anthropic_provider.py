"""Anthropic Claude multimodal vision provider adapter using forced tool schema output."""

import base64
import json
from pathlib import Path
from typing import Any

from anthropic import Anthropic

from pipeline.errors import GeminiError
from pipeline.providers.base import (
    ANALYZE_SYSTEM_PROMPT,
    OCR_SYSTEM_PROMPT,
    SYNTHESIZE_SYSTEM_PROMPT,
    OcrResult,
    mime_type_for_path,
    parse_mesh_spec_json,
    sanitize_error_message,
)
from pipeline.schema import CarAnalysis, DiecastMeshSpec


class AnthropicProvider:
    """Anthropic Claude provider guaranteeing structured JSON via tool_use."""

    provider_name = "anthropic"

    def __init__(self, api_key: str, model: str = "claude-sonnet-4-20250514") -> None:
        if not api_key:
            raise GeminiError("anthropic", "ANTHROPIC_API_KEY is required.")
        self._api_key = api_key
        self._model = model
        self._client = Anthropic(api_key=api_key, timeout=90.0)

    def _build_image_blocks(self, photo_paths: list[Path]) -> list[dict[str, Any]]:
        blocks: list[dict[str, Any]] = []
        for path in photo_paths:
            blocks.append(
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": mime_type_for_path(path),
                        "data": base64.b64encode(path.read_bytes()).decode("ascii"),
                    },
                }
            )
        return blocks

    def _invoke_tool(
        self,
        tool_name: str,
        schema: dict[str, Any],
        system_prompt: str,
        user_text: str,
        image_blocks: list[dict[str, Any]],
    ) -> dict[str, Any]:
        resp = self._client.messages.create(
            model=self._model,
            max_tokens=4096,
            system=system_prompt,
            tools=[{"name": tool_name, "description": f"Return valid {tool_name} payload.", "input_schema": schema}],
            tool_choice={"type": "tool", "name": tool_name},
            messages=[{"role": "user", "content": [*image_blocks, {"type": "text", "text": user_text}]}],
        )
        for block in resp.content:
            if getattr(block, "type", None) == "tool_use" and getattr(block, "name", None) == tool_name:
                return dict(block.input)
        raise RuntimeError(f"Claude ({self._model}) did not return {tool_name} tool output.")

    def extract_ocr(self, image_bytes: bytes, mime_type: str) -> OcrResult:
        try:
            payload = self._invoke_tool(
                tool_name="emit_ocr",
                schema=OcrResult.model_json_schema(),
                system_prompt=OCR_SYSTEM_PROMPT,
                user_text="Extract packaging text lines, casting name, and model number.",
                image_blocks=[
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": mime_type,
                            "data": base64.b64encode(image_bytes).decode("ascii"),
                        },
                    }
                ],
            )
            return OcrResult.model_validate(payload)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("ocr", f"Claude OCR failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

    def analyze_car(
        self,
        name: str | None,
        model_number: str | None,
        photo_paths: list[Path],
    ) -> CarAnalysis:
        prompt = (
            f"Analyze this diecast car from all attached photos.\n"
            f"Name hint: {name or 'Unknown (identify from images)'}\n"
            f"Model/Product number hint: {model_number or 'Unknown'}\n"
            f"Photos attached: {len(photo_paths)}"
        )
        try:
            payload = self._invoke_tool(
                tool_name="emit_car_analysis",
                schema=CarAnalysis.model_json_schema(),
                system_prompt=ANALYZE_SYSTEM_PROMPT,
                user_text=prompt,
                image_blocks=self._build_image_blocks(photo_paths),
            )
            return CarAnalysis.model_validate(payload)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("analyze", f"Claude analysis failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

    def synthesize_mesh(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
    ) -> DiecastMeshSpec:
        prompt = (
            "Generate a detailed multi-part DiecastMeshSpec payload (including accurate 'livery' details) for this diecast car.\n"
            f"Analysis: {analysis.model_dump_json()}"
        )
        try:
            payload = self._invoke_tool(
                tool_name="emit_mesh_spec",
                schema=DiecastMeshSpec.model_json_schema(),
                system_prompt=SYNTHESIZE_SYSTEM_PROMPT,
                user_text=prompt,
                image_blocks=self._build_image_blocks(photo_paths),
            )
            return parse_mesh_spec_json(json.dumps(payload))
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"Claude synthesis failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

    def repair_mesh_spec(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
        prior_spec: DiecastMeshSpec,
        issues: list[str],
    ) -> DiecastMeshSpec:
        issue_lines = "\n".join(f"- {item}" for item in issues)
        prompt = (
            "Refine this draft DiecastMeshSpec so the 3D geometry closely resembles the real diecast car in the attached photos.\n"
            f"Detected geometric issues to fix:\n{issue_lines}\n"
            f"Analysis: {analysis.model_dump_json()}\n"
            f"Prior draft spec: {prior_spec.model_dump_json()}"
        )
        try:
            payload = self._invoke_tool(
                tool_name="emit_mesh_spec",
                schema=DiecastMeshSpec.model_json_schema(),
                system_prompt=SYNTHESIZE_SYSTEM_PROMPT,
                user_text=prompt,
                image_blocks=self._build_image_blocks(photo_paths),
            )
            return parse_mesh_spec_json(json.dumps(payload))
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"Claude repair failed: {sanitize_error_message(str(exc), self._api_key)}") from exc
