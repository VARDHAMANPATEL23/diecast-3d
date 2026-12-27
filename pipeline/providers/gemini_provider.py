"""Google Gemini multimodal provider adapter."""

from pathlib import Path
from typing import Any

from google import genai
from google.genai import types

from pipeline.config import DEFAULT_MODEL, FALLBACK_MODELS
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


class GeminiProvider:
    """Google Gemini API provider supporting fallback models and JSON schemas."""

    provider_name = "gemini"

    def __init__(self, api_key: str, model: str = DEFAULT_MODEL) -> None:
        if not api_key:
            raise GeminiError("analyze", "GEMINI_API_KEY (or GEMINI_API) is required.")
        self._api_key = api_key
        self._client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=90_000),
        )
        self._model = model

    def _build_contents(self, prompt: str, photo_paths: list[Path]) -> list[Any]:
        contents: list[Any] = [prompt]
        for path in photo_paths:
            label = (
                "Online casting reference (3D shape/angles only; do not override user photo colors):"
                if "refs" in path.parts
                else "User-uploaded photo (AUTHORITATIVE exact colorway, decals, and tint):"
            )
            contents.append(label)
            contents.append(
                types.Part.from_bytes(
                    data=path.read_bytes(),
                    mime_type=mime_type_for_path(path),
                )
            )
        return contents

    def _candidate_models(self) -> list[str]:
        candidates = [self._model]
        for m in FALLBACK_MODELS:
            if m not in candidates:
                candidates.append(m)
        return candidates

    def _generate_with_retry(
        self,
        contents: list[Any],
        config: types.GenerateContentConfig,
    ) -> str:
        last_exc: Exception | None = None
        for model_name in self._candidate_models():
            try:
                response = self._client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=config,
                )
                if response.text:
                    return response.text
                last_exc = RuntimeError(f"Empty response text from Gemini ({model_name})")
            except Exception as exc:
                last_exc = exc
                msg = str(exc).lower()
                if any(
                    code in msg
                    for code in ("503", "504", "429", "404", "unavailable", "deadline_exceeded", "timed out", "timeout")
                ):
                    continue
                raise
        raise last_exc or RuntimeError("Gemini call failed across candidate models")

    def extract_ocr(self, image_bytes: bytes, mime_type: str) -> OcrResult:
        try:
            text = self._generate_with_retry(
                contents=[
                    types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                    "Read the diecast packaging or car photo and return candidateLines, detectedName, and detectedModelNumber.",
                ],
                config=types.GenerateContentConfig(
                    system_instruction=OCR_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_json_schema=OcrResult.model_json_schema(),
                ),
            )
            return OcrResult.model_validate_json(strip_json_fences(text))
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("ocr", f"Gemini OCR failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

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
            text = self._generate_with_retry(
                contents=self._build_contents(prompt, photo_paths),
                config=types.GenerateContentConfig(
                    system_instruction=ANALYZE_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_json_schema=CarAnalysis.model_json_schema(),
                ),
            )
            return CarAnalysis.model_validate_json(strip_json_fences(text))
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("analyze", f"Gemini analysis failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

    def synthesize_mesh(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
    ) -> DiecastMeshSpec:
        prompt = (
            "Generate a detailed multi-part DiecastMeshSpec JSON (including accurate 'livery' details) for this diecast car.\n"
            "Sculpt every defining aerodynamic / mechanical silhouette cue visible in the photos: sloped front windshield or armored nose, side fenders/beltline, wheel-well height, rear aero wings/ducktails inside 'body', chrome/dark 'trim' hardware (bumpers, exhausts, wheelie bars, engine/turbine, headlights, roof pads), and non-buried 'glass'.\n"
            f"Analysis: {analysis.model_dump_json()}"
        )
        try:
            text = self._generate_with_retry(
                contents=self._build_contents(prompt, photo_paths),
                config=types.GenerateContentConfig(
                    system_instruction=SYNTHESIZE_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_json_schema=DiecastMeshSpec.model_json_schema(),
                ),
            )
            return parse_mesh_spec_json(text)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"Gemini mesh synthesis failed: {sanitize_error_message(str(exc), self._api_key)}") from exc

    def repair_mesh_spec(
        self,
        analysis: CarAnalysis,
        photo_paths: list[Path],
        prior_spec: DiecastMeshSpec,
        issues: list[str],
    ) -> DiecastMeshSpec:
        """Ask Gemini to refine a draft DiecastMeshSpec that failed geometric richness checks."""
        issue_lines = "\n".join(f"- {item}" for item in issues)
        prompt = (
            "Refine this draft DiecastMeshSpec JSON so the 3D geometry closely resembles the real diecast car in the attached photos.\n"
            f"Detected geometric issues to fix:\n{issue_lines}\n"
            f"Analysis: {analysis.model_dump_json()}\n"
            f"Prior draft spec: {prior_spec.model_dump_json()}"
        )
        try:
            text = self._generate_with_retry(
                contents=self._build_contents(prompt, photo_paths),
                config=types.GenerateContentConfig(
                    system_instruction=SYNTHESIZE_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_json_schema=DiecastMeshSpec.model_json_schema(),
                ),
            )
            return parse_mesh_spec_json(text)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError("synthesize", f"Gemini mesh repair failed: {sanitize_error_message(str(exc), self._api_key)}") from exc
