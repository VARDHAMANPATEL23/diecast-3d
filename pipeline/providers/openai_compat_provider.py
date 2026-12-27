"""OpenAI (ChatGPT) and xAI (Grok) OpenAI-compatible vision provider adapter."""

import base64
import json
from pathlib import Path
from typing import Any

from openai import OpenAI

from pipeline.errors import GeminiError
from pipeline.providers.base import (
    ANALYZE_SYSTEM_PROMPT,
    OCR_SYSTEM_PROMPT,
    SYNTHESIZE_SYSTEM_PROMPT,
    OcrResult,
    mime_type_for_path,
    parse_mesh_spec_json,
    sanitize_error_message,
    strip_json_fences,
)
from pipeline.schema import CarAnalysis, DiecastMeshSpec


class OpenAICompatProvider:
    """Adapter supporting both OpenAI ChatGPT and xAI Grok vision APIs."""

    def __init__(
        self,
        api_key: str,
        model: str,
        provider_name: str = "openai",
        base_url: str | None = None,
    ) -> None:
        if not api_key:
            raise GeminiError(provider_name, f"API key is required for {provider_name}.")
        self.provider_name = provider_name
        self._api_key = api_key
        self._model = model
        self._client = OpenAI(api_key=api_key, base_url=base_url, timeout=90.0)

    def _build_image_parts(self, photo_paths: list[Path]) -> list[dict[str, Any]]:
        parts: list[dict[str, Any]] = []
        for path in photo_paths:
            mime = mime_type_for_path(path)
            b64 = base64.b64encode(path.read_bytes()).decode("ascii")
            parts.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}})
        return parts

    def _complete_json(self, system_prompt: str, user_text: str, schema_json: str, images: list[dict[str, Any]]) -> str:
        full_system = (
            f"{system_prompt}\n"
            f"Respond ONLY with valid JSON matching this JSON Schema strictly:\n{schema_json}"
        )
        content: list[dict[str, Any]] = [{"type": "text", "text": user_text}, *images]
        response = self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": full_system},
                {"role": "user", "content": content},
            ],
            response_format={"type": "json_object"},
        )
        text = response.choices[0].message.content if response.choices else None
        if not text:
            raise RuntimeError(f"Empty JSON response from {self.provider_name} ({self._model}).")
        return text

    def extract_ocr(self, image_bytes: bytes, mime_type: str) -> OcrResult:
        try:
            b64 = base64.b64encode(image_bytes).decode("ascii")
            raw = self._complete_json(
                system_prompt=OCR_SYSTEM_PROMPT,
                user_text="Read the diecast packaging or car photo and return candidateLines, detectedName, and detectedModelNumber.",
                schema_json=json.dumps(OcrResult.model_json_schema()),
                images=[{"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}}],
            )
            return OcrResult.model_validate_json(strip_json_fences(raw))
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("ocr", f"{self.provider_name} OCR failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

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
            raw = self._complete_json(
                system_prompt=ANALYZE_SYSTEM_PROMPT,
                user_text=prompt,
                schema_json=json.dumps(CarAnalysis.model_json_schema()),
                images=self._build_image_parts(photo_paths),
            )
            return CarAnalysis.model_validate_json(strip_json_fences(raw))
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("analyze", f"{self.provider_name} analysis failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

    def synthesize_mesh(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
    ) -> DiecastMeshSpec:
        prompt = (
            "Generate a detailed multi-part DiecastMeshSpec JSON (including accurate 'livery' details) for this diecast car.\n"
            f"Analysis: {analysis.model_dump_json()}"
        )
        try:
            raw = self._complete_json(
                system_prompt=SYNTHESIZE_SYSTEM_PROMPT,
                user_text=prompt,
                schema_json=json.dumps(DiecastMeshSpec.model_json_schema()),
                images=self._build_image_parts(photo_paths),
            )
            return parse_mesh_spec_json(raw)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"{self.provider_name} synthesis failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

    def repair_mesh_spec(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
        prior_spec: DiecastMeshSpec,
        issues: list[str],
    ) -> DiecastMeshSpec:
        issue_lines = "\n".join(f"- {item}" for item in issues)
        prompt = (
            "Refine this draft DiecastMeshSpec JSON so the 3D geometry closely resembles the real diecast car in the attached photos.\n"
            f"Detected geometric issues to fix:\n{issue_lines}\n"
            f"Analysis: {analysis.model_dump_json()}\n"
            f"Prior draft spec: {prior_spec.model_dump_json()}"
        )
        try:
            raw = self._complete_json(
                system_prompt=SYNTHESIZE_SYSTEM_PROMPT,
                user_text=prompt,
                schema_json=json.dumps(DiecastMeshSpec.model_json_schema()),
                images=self._build_image_parts(photo_paths),
            )
            return parse_mesh_spec_json(raw)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"{self.provider_name} repair failed: {sanitize_error_message(str(exc), self._api_key)}") from exc
