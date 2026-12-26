"""Fetch external casting reference photographs from Hot Wheels Wiki."""

import io
import json
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, UnidentifiedImageError

from pipeline.config import MAX_PHOTO_DIM

WIKI_API = "https://hotwheels.fandom.com/api.php"
USER_AGENT = "Diecast3DViewer/1.0 (+https://github.com/local/diecast-3d-viewer)"
JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def _fetch_json(params: dict[str, str], timeout: int = 8) -> dict:
    qs = urllib.parse.urlencode({"format": "json", **params})
    req = urllib.request.Request(
        f"{WIKI_API}?{qs}",
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _download_image(url: str, dest: Path, timeout: int = 8) -> bool:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
        if not raw.startswith((JPEG_MAGIC, PNG_MAGIC)):
            return False
        with Image.open(io.BytesIO(raw)) as img:
            rgb = img.convert("RGB")
            if max(rgb.size) > MAX_PHOTO_DIM:
                rgb.thumbnail((MAX_PHOTO_DIM, MAX_PHOTO_DIM), Image.Resampling.LANCZOS)
            dest.parent.mkdir(parents=True, exist_ok=True)
            rgb.save(dest, format="JPEG", quality=90)
        return True
    except (OSError, UnidentifiedImageError, ValueError):
        return False


def fetch_wiki_reference_images(
    name: str | None,
    model_number: str | None,
    out_dir: Path,
    max_images: int = 3,
) -> list[Path]:
    """Search Hot Wheels Wiki for the casting and download up to max_images JPG/PNG photos."""
    query = " ".join(part for part in (name, model_number) if part and part.strip()).strip()
    if len(query) < 2:
        return []

    try:
        search_data = _fetch_json({"action": "query", "list": "search", "srsearch": query, "srlimit": "5"})
        hits = search_data.get("query", {}).get("search", [])
        if not hits and name:
            search_data = _fetch_json({"action": "query", "list": "search", "srsearch": name.strip(), "srlimit": "5"})
            hits = search_data.get("query", {}).get("search", [])
        if not hits:
            return []

        title = hits[0]["title"]
        page_data = _fetch_json(
            {
                "action": "query",
                "titles": title,
                "prop": "pageimages|images",
                "pithumbsize": "900",
                "imlimit": "15",
            }
        )
        pages = list((page_data.get("query", {}).get("pages") or {}).values())
        if not pages:
            return []
        page = pages[0]

        urls: list[str] = []
        thumb = page.get("thumbnail", {}).get("source")
        if isinstance(thumb, str) and thumb.startswith("http"):
            urls.append(thumb)

        file_titles = [
            img["title"]
            for img in page.get("images", [])
            if isinstance(img.get("title"), str)
            and img["title"].lower().endswith((".jpg", ".jpeg", ".png"))
            and "logo" not in img["title"].lower()
            and "icon" not in img["title"].lower()
        ][:8]

        if file_titles:
            info_data = _fetch_json(
                {
                    "action": "query",
                    "titles": "|".join(file_titles),
                    "prop": "imageinfo",
                    "iiprop": "url",
                }
            )
            for p in (info_data.get("query", {}).get("pages") or {}).values():
                for info in p.get("imageinfo", []):
                    u = info.get("url")
                    if isinstance(u, str) and u.startswith("http") and u not in urls:
                        urls.append(u)

        saved: list[Path] = []
        for idx, url in enumerate(urls):
            if len(saved) >= max_images:
                break
            dest = out_dir / f"wiki_ref_{idx + 1}.jpg"
            if _download_image(url, dest):
                saved.append(dest)
        return saved
    except (OSError, ValueError, KeyError, json.JSONDecodeError):
        return []
