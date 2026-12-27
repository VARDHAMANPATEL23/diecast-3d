"""Fetch external casting reference photographs from Hot Wheels Wiki and online web search."""

import html
import http.client
import io
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, UnidentifiedImageError

from pipeline.config import MAX_PHOTO_DIM

WIKI_API = "https://hotwheels.fandom.com/api.php"
BING_IMAGE_SEARCH = "https://www.bing.com/images/search"
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)
WIKI_USER_AGENT = "Diecast3DViewer/1.0 (+https://github.com/local/diecast-3d-viewer)"
JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
WEBP_RIFF = b"RIFF"
WEBP_TAG = b"WEBP"


def _fetch_json(params: dict[str, str], timeout: int = 8) -> dict:
    qs = urllib.parse.urlencode({"format": "json", **params})
    req = urllib.request.Request(
        f"{WIKI_API}?{qs}",
        headers={"User-Agent": WIKI_USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fetch_bing_image_urls(query: str, timeout: int = 10) -> list[str]:
    try:
        qs = urllib.parse.urlencode({"q": f"{query} diecast car", "form": "HDRSC2"})
        req = urllib.request.Request(
            f"{BING_IMAGE_SEARCH}?{qs}",
            headers={"User-Agent": USER_AGENT, "Accept": "text/html"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8", "ignore")
        raw_urls = re.findall(r"murl&quot;:&quot;(https?://[^&]+?)&quot;", body)
        urls: list[str] = []
        for raw in raw_urls:
            clean = html.unescape(raw).strip()
            low = clean.lower()
            if not clean.startswith("http"):
                continue
            if any(bad in low for bad in ("logo", "favicon", "sprite", "avatar", ".svg", ".gif")):
                continue
            if clean not in urls:
                urls.append(clean)
        return urls[:12]
    except OSError:
        return []


def _wiki_search_queries(name: str | None, model_number: str | None) -> list[str]:
    queries: list[str] = []
    full = " ".join(p.strip() for p in (name, model_number) if p and p.strip())
    if full:
        queries.append(full)
    if name and name.strip():
        clean = name.strip()
        if clean not in queries:
            queries.append(clean)
        stripped = re.sub(
            r"\b(hot\s*wheels|premium|pop\s*culture|80th|anniversary|edition|diecast|1:64)\b",
            "",
            clean,
            flags=re.IGNORECASE,
        )
        stripped = " ".join(stripped.split())
        if len(stripped) >= 3 and stripped not in queries:
            queries.append(stripped)
    return queries


def _fetch_wiki_image_urls(name: str | None, model_number: str | None) -> list[str]:
    hits: list[dict] = []
    for q in _wiki_search_queries(name, model_number):
        try:
            data = _fetch_json({"action": "query", "list": "search", "srsearch": q, "srlimit": "5"})
            hits = data.get("query", {}).get("search", [])
            if hits:
                break
        except (OSError, ValueError, KeyError, json.JSONDecodeError):
            continue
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
    return urls


def _download_image(url: str, dest: Path, min_side: int = 64, timeout: int = 8) -> bool:
    try:
        parsed = urllib.parse.urlsplit(url)
        safe_url = urllib.parse.urlunsplit(
            (
                parsed.scheme,
                parsed.netloc,
                urllib.parse.quote(parsed.path, safe="/%:@!$&'()*+,;="),
                urllib.parse.quote(parsed.query, safe="=&%:@!$'()*+,;/"),
                "",
            )
        )
        req = urllib.request.Request(safe_url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
        is_webp = raw.startswith(WEBP_RIFF) and WEBP_TAG in raw[:16]
        if not raw.startswith((JPEG_MAGIC, PNG_MAGIC)) and not is_webp:
            return False
        with Image.open(io.BytesIO(raw)) as img:
            if min(img.size) < min_side:
                return False
            rgba = img.convert("RGBA") if img.mode in ("P", "PA", "LA", "RGBA") else None
            if rgba is not None:
                canvas = Image.new("RGB", rgba.size, (255, 255, 255))
                canvas.paste(rgba, mask=rgba.split()[3])
                rgb = canvas
            else:
                rgb = img.convert("RGB")
            if max(rgb.size) > MAX_PHOTO_DIM:
                rgb.thumbnail((MAX_PHOTO_DIM, MAX_PHOTO_DIM), Image.Resampling.LANCZOS)
            dest.parent.mkdir(parents=True, exist_ok=True)
            rgb.save(dest, format="JPEG", quality=90)
        return True
    except (OSError, UnidentifiedImageError, ValueError, http.client.HTTPException):
        return False


def fetch_wiki_reference_images(
    name: str | None,
    model_number: str | None,
    out_dir: Path,
    max_images: int = 4,
) -> list[Path]:
    """Search online web images + Hot Wheels Wiki for the exact edition and save JPG references."""
    query = " ".join(part for part in (name, model_number) if part and part.strip()).strip()
    if len(query) < 2:
        return []

    web_urls = _fetch_bing_image_urls(query)
    try:
        wiki_urls = _fetch_wiki_image_urls(name, model_number)
    except (OSError, ValueError, KeyError, json.JSONDecodeError):
        wiki_urls = []

    candidates: list[tuple[str, int]] = []
    seen: set[str] = set()
    # Interleave web studio edition matches first with wiki casting references
    for u in web_urls:
        if u not in seen:
            seen.add(u)
            candidates.append((u, 200))
    for u in wiki_urls:
        if u not in seen:
            seen.add(u)
            candidates.append((u, 64))

    saved: list[Path] = []
    sources: list[dict[str, str]] = []
    for idx, (url, min_side) in enumerate(candidates):
        if len(saved) >= max_images:
            break
        dest = out_dir / f"ref_{idx + 1}.jpg"
        if _download_image(url, dest, min_side=min_side):
            saved.append(dest)
            sources.append({"file": dest.name, "url": url})

    if sources:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "sources.json").write_text(json.dumps(sources, indent=2), encoding="utf-8")
    return saved
