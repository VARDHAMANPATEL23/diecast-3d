"""Hot Wheels Wiki (Fandom) search and metadata extraction for the Render backend."""

import html
import re
import time
import urllib.parse
from dataclasses import dataclass
from typing import Any

import httpx

WIKI_API_DEFAULT = "https://hotwheels.fandom.com/api.php"
USER_AGENT = "Diecast3DViewer/1.0 (+https://github.com/local/diecast-3d-viewer)"
CACHE_TTL_SEC = 24 * 60 * 60
_MIN_INTERVAL_SEC = 1.0

_last_request_at = 0.0
_search_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}
_detail_cache: dict[str, tuple[float, dict[str, Any]]] = {}


class WikiLookupError(RuntimeError):
    """Error raised when Hot Wheels Wiki returns invalid/not-found/upstream failures."""

    def __init__(self, code: str, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def _strip_to_plain_text(raw: str) -> str:
    text = re.sub(r"<ref[^>]*>[\s\S]*?</ref>", " ", raw, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", r"\1", text)
    text = text.replace("'''", "").replace("''", "")
    text = html.unescape(text)
    return " ".join(text.split())


def _page_url_for_title(title: str) -> str:
    return f"https://hotwheels.fandom.com/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"


def _wiki_fetch_json(params: dict[str, str], wiki_base_url: str = WIKI_API_DEFAULT) -> dict[str, Any]:
    global _last_request_at
    elapsed = time.monotonic() - _last_request_at
    if elapsed < _MIN_INTERVAL_SEC:
        time.sleep(_MIN_INTERVAL_SEC - elapsed)
    _last_request_at = time.monotonic()

    try:
        resp = httpx.get(
            wiki_base_url,
            params={"format": "json", **params},
            headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
            timeout=8.0,
        )
    except httpx.TimeoutException as exc:
        raise WikiLookupError("TIMEOUT", "Hot Wheels Wiki request timed out.", status_code=504) from exc
    except httpx.HTTPError as exc:
        raise WikiLookupError("UPSTREAM_ERROR", f"Hot Wheels Wiki network error: {exc}", status_code=502) from exc

    if resp.status_code >= 400:
        raise WikiLookupError("UPSTREAM_ERROR", f"Hot Wheels Wiki returned HTTP {resp.status_code}.", status_code=502)
    return dict(resp.json())


@dataclass(frozen=True)
class WikiService:
    """Stateless-friendly Hot Wheels Wiki search and details helper."""

    wiki_base_url: str = WIKI_API_DEFAULT

    def search_cars(self, raw_query: str) -> list[dict[str, Any]]:
        q = raw_query.strip()
        if len(q) < 2 or len(q) > 100:
            raise WikiLookupError("INVALID_QUERY", "Search query must be between 2 and 100 characters.", status_code=400)

        key = q.lower()
        now = time.time()
        cached = _search_cache.get(key)
        if cached and cached[0] > now:
            return cached[1]

        data = _wiki_fetch_json(
            {"action": "query", "list": "search", "srsearch": q, "srlimit": "10"},
            wiki_base_url=self.wiki_base_url,
        )
        items = (data.get("query") or {}).get("search") or []
        results = [
            {
                "pageId": item["pageid"],
                "title": _strip_to_plain_text(item["title"]),
                "snippet": _strip_to_plain_text(item.get("snippet") or ""),
                "sourceUrl": _page_url_for_title(item["title"]),
            }
            for item in items
        ]
        _search_cache[key] = (now + CACHE_TTL_SEC, results)
        return results

    def get_car(self, raw_title: str) -> dict[str, Any]:
        title = raw_title.strip()
        if len(title) < 1 or len(title) > 150:
            raise WikiLookupError("INVALID_QUERY", "Car title is invalid.", status_code=400)

        key = title.lower()
        now = time.time()
        cached = _detail_cache.get(key)
        if cached and cached[0] > now:
            return cached[1]

        parse_data = _wiki_fetch_json(
            {"action": "parse", "page": title, "prop": "wikitext|images"},
            wiki_base_url=self.wiki_base_url,
        )
        if "error" in parse_data or "parse" not in parse_data:
            info = (parse_data.get("error") or {}).get("info") or f"Page '{title}' not found."
            raise WikiLookupError("NOT_FOUND", info, status_code=404)

        parse = parse_data["parse"]
        canonical = _strip_to_plain_text(parse.get("title") or title)
        wikitext = (parse.get("wikitext") or {}).get("*") or ""

        fields: dict[str, str] = {}
        for line in wikitext.splitlines():
            m = re.match(r"^\|\s*([a-zA-Z0-9_ -]+?)\s*=\s*(.*)$", line)
            if not m:
                continue
            k = m.group(1).strip().lower().replace(" ", "_")
            v = _strip_to_plain_text(m.group(2))
            if v and k not in fields:
                fields[k] = v

        thumb_url: str | None = None
        try:
            tdata = _wiki_fetch_json(
                {"action": "query", "titles": canonical, "prop": "pageimages", "pithumbsize": "600"},
                wiki_base_url=self.wiki_base_url,
            )
            pages = list(((tdata.get("query") or {}).get("pages") or {}).values())
            if pages:
                thumb_url = (pages[0].get("thumbnail") or {}).get("source")
        except WikiLookupError:
            thumb_url = None

        no_templates = re.sub(r"\{\{[\s\S]*?\}\}", " ", wikitext)
        no_tables = re.sub(r"\{\|[\s\S]*?\|\}", " ", no_templates)
        no_headers = re.sub(r"==+\s*[^=]+\s*==+", " ", no_tables)
        summary = _strip_to_plain_text(no_headers)[:480]

        details = {
            "title": canonical,
            "name": fields.get("name") or canonical,
            "series": fields.get("series") or fields.get("debut_series"),
            "modelNumber": fields.get("number") or fields.get("toy#") or fields.get("toy_num") or fields.get("model"),
            "color": fields.get("color") or fields.get("body_color"),
            "wheelType": fields.get("wheel_type") or fields.get("wheels"),
            "year": fields.get("year") or fields.get("years") or fields.get("debut_year"),
            "designer": fields.get("designer"),
            "summary": summary,
            "thumbnailUrl": thumb_url,
            "sourceUrl": _page_url_for_title(canonical),
            "attribution": "Source: Hot Wheels Wiki (Fandom), licensed under CC BY-SA.",
        }
        _detail_cache[key] = (now + CACHE_TTL_SEC, details)
        return details
