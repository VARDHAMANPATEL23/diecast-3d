import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from pipeline.errors import GeminiError
from pipeline.providers.anthropic_provider import AnthropicProvider
from pipeline.providers.base import (
    create_provider,
    parse_mesh_spec_json,
    sanitize_error_message,
)
from pipeline.providers.openai_compat_provider import OpenAICompatProvider
from pipeline.schema import CarAnalysis, DimensionsMm


def test_sanitize_error_message_redacts_keys() -> None:
    secret = "sk-test-secret-1234567890abcd"
    msg = f"Failed auth with {secret} and AIzaSyDummyKeyValue123456789 and xai-SecretKeyToken999999"
    cleaned = sanitize_error_message(msg, api_key=secret)
    assert secret not in cleaned
    assert "AIza" not in cleaned
    assert "xai-" not in cleaned
    assert "[REDACTED]" in cleaned


def test_parse_mesh_spec_json_strips_fences_and_normalizes_kinds() -> None:
    raw = """```json
    {
      "name": "Test Car",
      "casting": "Test",
      "modelNumber": "T1",
      "dimensionsMm": {"length": 70, "width": 30, "height": 20},
      "parts": [
        {
          "name": "body",
          "recolorable": true,
          "material": {"baseColorHex": "#c81e1e"},
          "primitives": [{"kind": "box", "size": [20, 10, 50]}]
        },
        {
          "name": "wheels",
          "recolorable": false,
          "material": {"baseColorHex": "#141619"},
          "primitives": [
            {
              "kind": "wheels",
              "frontZ": -18, "rearZ": 18, "trackHalfWidth": 11,
              "frontRadius": 5, "rearRadius": 5, "frontWidth": 4, "rearWidth": 4
            },
            {
              "kind": "pipe",
              "points3d": [[3, 4, 20], [3.5, 6, 28]],
              "radius": 0.9,
              "mirrorX": true
            },
            {
              "kind": "revolve",
              "axis": "z",
              "profile2d": [[2.0, -1.0], [1.2, 2.0]],
              "offset": [0, 8, 25]
            }
          ]
        }
      ]
    }
    ```"""
    spec = parse_mesh_spec_json(raw)
    assert spec.parts[1].primitives[0].kind == "wheel_set"
    assert spec.parts[1].primitives[1].kind == "tube"
    assert spec.parts[1].primitives[2].kind == "lathe"


def test_create_provider_instantiates_all_supported_vendors() -> None:
    with patch("pipeline.providers.gemini_provider.genai.Client"):
        g = create_provider("gemini", api_key="key-g", model="gemini-2.5-flash")
        assert g.provider_name == "gemini"

    o = create_provider("chatgpt", api_key="sk-open", model="gpt-4.1")
    assert isinstance(o, OpenAICompatProvider)
    assert o.provider_name == "openai"

    x = create_provider("grok", api_key="xai-key", model="grok-2-vision-1212")
    assert isinstance(x, OpenAICompatProvider)
    assert x.provider_name == "xai"

    a = create_provider("claude", api_key="sk-ant-key", model="claude-sonnet-4-20250514")
    assert isinstance(a, AnthropicProvider)
    assert a.provider_name == "anthropic"

    for extra in ("github", "openrouter", "nvidia", "groq", "mistral"):
        p = create_provider(extra, api_key="tok-123456")
        assert isinstance(p, OpenAICompatProvider)
        assert p.provider_name == extra

    with pytest.raises(GeminiError):
        create_provider("unknown-vendor", api_key="k")


def test_openai_and_anthropic_providers_parse_mock_responses(tmp_path: Path) -> None:
    sample_analysis = {
        "name": "Camaro",
        "casting": "Camaro",
        "modelNumber": "C1",
        "dimensionsMm": {"length": 70.0, "width": 30.0, "height": 20.0},
        "silhouetteSummary": "Muscle coupe",
        "partPalette": {"body": "#c81e1e"},
        "designNotes": [],
    }
    img = tmp_path / "car.jpg"
    img.write_bytes(b"\xff\xd8\xff\xe0dummy")

    oa = OpenAICompatProvider(api_key="sk-test", model="gpt-4.1")
    oa._client = MagicMock()
    oa._client.chat.completions.create.return_value = MagicMock(
        choices=[MagicMock(message=MagicMock(content=json.dumps(sample_analysis)))]
    )
    res_oa = oa.analyze_car("Camaro", "C1", [img])
    assert isinstance(res_oa, CarAnalysis)
    assert res_oa.dimensionsMm == DimensionsMm(length=70.0, width=30.0, height=20.0)

    cl = AnthropicProvider(api_key="sk-ant-test", model="claude-sonnet-4-20250514")
    cl._client = MagicMock()
    cl._client.messages.create.return_value = MagicMock(
        content=[SimpleNamespace(type="tool_use", name="emit_car_analysis", input=sample_analysis)]
    )
    res_cl = cl.analyze_car("Camaro", "C1", [img])
    assert res_cl.name == "Camaro"
