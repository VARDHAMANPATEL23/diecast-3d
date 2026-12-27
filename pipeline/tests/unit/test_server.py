from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from pipeline.providers.base import OcrResult
from pipeline.schema import DimensionsMm, Manifest, PartManifest
from pipeline.server import app


def test_server_models_list_and_glb_fetch(tmp_path: Path, monkeypatch) -> None:
    lib = tmp_path / "library"
    car = lib / "test-car"
    car.mkdir(parents=True)
    manifest = Manifest(
        slug="test-car",
        name="Test Car",
        casting="Test",
        modelNumber="TC01",
        dimensionsMm=DimensionsMm(length=70.0, width=30.0, height=20.0),
        parts=[PartManifest(name="body", recolorable=True)],
        sourcePhotoCount=0,
        createdAt="2026-12-27T00:00:00Z",
    )
    (car / "manifest.json").write_text(manifest.model_dump_json(), encoding="utf-8")
    (car / "model.glb").write_bytes(b"glTF\x02\x00\x00\x00")
    monkeypatch.setenv("LIBRARY_DIR", str(lib))

    client = TestClient(app)
    r_list = client.get("/api/models")
    assert r_list.status_code == 200
    assert r_list.json()["models"][0]["slug"] == "test-car"

    r_one = client.get("/api/models/test-car")
    assert r_one.status_code == 200
    assert r_one.json()["manifest"]["modelNumber"] == "TC01"

    r_glb = client.get("/api/models/test-car/glb")
    assert r_glb.status_code == 200
    assert r_glb.content.startswith(b"glTF")


def test_server_ocr_requires_user_key_when_demo_disabled(monkeypatch) -> None:
    monkeypatch.setenv("ALLOW_SERVER_DEMO_KEY", "false")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    client = TestClient(app)

    res = client.post(
        "/api/ocr",
        headers={"X-AI-Provider": "openai"},
        files={"image": ("card.jpg", b"\xff\xd8\xff\xe0abc", "image/jpeg")},
    )
    assert res.status_code == 401


def test_server_ocr_routes_to_selected_provider(monkeypatch) -> None:
    monkeypatch.setenv("ALLOW_SERVER_DEMO_KEY", "false")
    fake_provider = MagicMock()
    fake_provider.extract_ocr.return_value = OcrResult(
        candidateLines=["THE DARK KNIGHT BATMOBILE", "JJL13-N7C5"],
        detectedName="THE DARK KNIGHT BATMOBILE",
        detectedModelNumber="JJL13-N7C5",
    )

    client = TestClient(app)
    with patch("pipeline.server.create_provider", return_value=fake_provider) as mock_factory:
        res = client.post(
            "/api/ocr",
            headers={
                "X-AI-Provider": "anthropic",
                "X-AI-Model": "claude-sonnet-4-20250514",
                "X-AI-Api-Key": "sk-ant-user-123456",
            },
            files={"image": ("card.jpg", b"\xff\xd8\xff\xe0abc", "image/jpeg")},
        )
    assert res.status_code == 200
    assert res.json()["detectedModelNumber"] == "JJL13-N7C5"
    mock_factory.assert_called_once_with("anthropic", api_key="sk-ant-user-123456", model="claude-sonnet-4-20250514")
