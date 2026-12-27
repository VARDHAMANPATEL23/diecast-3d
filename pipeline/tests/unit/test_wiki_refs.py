import io
import json
from pathlib import Path
from unittest.mock import MagicMock, patch

from PIL import Image

from pipeline.wiki_refs import _download_image, fetch_wiki_reference_images


def _png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (120, 90), (200, 40, 20)).save(buf, format="PNG")
    return buf.getvalue()


def test_fetch_wiki_reference_images_downloads_candidates(tmp_path: Path) -> None:
    search_payload = json.dumps(
        {"query": {"search": [{"title": "Volkswagen Kool Kombi"}]}}
    ).encode()
    images_payload = json.dumps(
        {
            "query": {
                "pages": {
                    "1": {
                        "thumbnail": {"source": "https://example.org/thumb.png"},
                        "images": [{"title": "File:KoolKombi80th.png"}],
                    }
                }
            }
        }
    ).encode()
    info_payload = json.dumps(
        {
            "query": {
                "pages": {
                    "2": {
                        "imageinfo": [{"url": "https://example.org/full.png"}],
                    }
                }
            }
        }
    ).encode()
    img_bytes = _png_bytes()

    def fake_urlopen(req, timeout=8):
        url = req.full_url if hasattr(req, "full_url") else str(req)
        resp = MagicMock()
        resp.__enter__ = MagicMock(return_value=resp)
        resp.__exit__ = MagicMock(return_value=False)
        if "list=search" in url:
            resp.read.return_value = search_payload
        elif "prop=pageimages" in url:
            resp.read.return_value = images_payload
        elif "prop=imageinfo" in url:
            resp.read.return_value = info_payload
        else:
            resp.read.return_value = img_bytes
        return resp

    with patch("pipeline.wiki_refs.urllib.request.urlopen", side_effect=fake_urlopen):
        paths = fetch_wiki_reference_images(
            name="Hot Wheels Kool Kombi",
            model_number=None,
            out_dir=tmp_path / "refs",
            max_images=3,
        )

    assert len(paths) >= 1
    assert all(p.exists() for p in paths)


def test_download_image_encodes_spaces_and_ignores_http_errors(tmp_path: Path) -> None:
    seen_urls: list[str] = []
    img_bytes = _png_bytes()

    def fake_urlopen(req, timeout=8):
        seen_urls.append(req.full_url)
        resp = MagicMock()
        resp.__enter__ = MagicMock(return_value=resp)
        resp.__exit__ = MagicMock(return_value=False)
        resp.read.return_value = img_bytes
        return resp

    with patch("pipeline.wiki_refs.urllib.request.urlopen", side_effect=fake_urlopen):
        ok = _download_image("https://example.org/images/Ford F-150 Supertruck.png", tmp_path / "out.jpg")
    assert ok is True
    assert seen_urls == ["https://example.org/images/Ford%20F-150%20Supertruck.png"]

    with patch("pipeline.wiki_refs.urllib.request.urlopen", side_effect=ValueError("bad url")):
        assert _download_image("https://example.org/bad", tmp_path / "bad.jpg") is False
