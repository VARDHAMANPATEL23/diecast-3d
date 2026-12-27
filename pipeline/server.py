"""FastAPI backend server for Render deployment with BYOK multi-provider 3D synthesis."""

import logging
import os
import re
import shutil
import tempfile
import threading
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.datastructures import UploadFile

from pipeline.config import (
    MAX_PHOTO_BYTES,
    PROVIDER_DEFAULT_MODELS,
    SLUG_RE,
    PipelineConfig,
    get_provider_api_key,
    load_dotenv_if_present,
)
from pipeline.errors import InputError, PipelineError
from pipeline.providers.base import create_provider, sanitize_error_message
from pipeline.run import run_pipeline
from pipeline.schema import Manifest
from pipeline.stages.validate import JPEG_MAGIC, PNG_MAGIC
from pipeline.wiki_search import WikiLookupError, WikiService

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SEED_LIBRARY = REPO_ROOT / "library"
logger = logging.getLogger(__name__)

_jobs_lock = threading.Lock()
_jobs: dict[str, dict[str, Any]] = {}


def _get_library_dir() -> Path:
    return Path(os.environ.get("LIBRARY_DIR", str(DEFAULT_SEED_LIBRARY))).resolve()


def _get_work_dir() -> Path:
    return Path(os.environ.get("WORK_DIR", str(REPO_ROOT / "work"))).resolve()


def _seed_library_if_empty() -> None:
    lib_dir = _get_library_dir()
    lib_dir.mkdir(parents=True, exist_ok=True)
    if lib_dir == DEFAULT_SEED_LIBRARY.resolve() or not DEFAULT_SEED_LIBRARY.is_dir():
        return
    if any(lib_dir.iterdir()):
        return
    for item in DEFAULT_SEED_LIBRARY.iterdir():
        if item.is_dir() and (item / "manifest.json").is_file():
            shutil.copytree(item, lib_dir / item.name, dirs_exist_ok=True)


def _slugify(raw: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", "-", raw.lower()).strip("-")[:64]
    return clean or "diecast-car"


def _resolve_provider_credentials(
    provider_hdr: str | None,
    model_hdr: str | None,
    api_key_hdr: str | None,
) -> tuple[str, str, str]:
    provider = (provider_hdr or os.environ.get("AI_PROVIDER", "gemini")).strip().lower()
    if provider not in PROVIDER_DEFAULT_MODELS and provider not in ("chatgpt", "claude", "grok"):
        raise HTTPException(status_code=400, detail=f"Unsupported AI provider '{provider}'.")
    norm_provider = {"chatgpt": "openai", "claude": "anthropic", "grok": "xai"}.get(provider, provider)
    model = (model_hdr or "").strip() or PROVIDER_DEFAULT_MODELS[norm_provider]

    user_key = (api_key_hdr or "").strip()
    if user_key:
        return norm_provider, model, user_key

    allow_demo = os.environ.get("ALLOW_SERVER_DEMO_KEY", "true").strip().lower() in ("1", "true", "yes")
    if allow_demo:
        server_key = get_provider_api_key(norm_provider, REPO_ROOT)
        if server_key:
            return norm_provider, model, server_key

    raise HTTPException(
        status_code=401,
        detail=f"API key required for provider '{norm_provider}'. Open Model & API Key settings to enter your key.",
    )


def _allowed_origins() -> list[str]:
    raw = os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_dotenv_if_present(REPO_ROOT)
    _seed_library_if_empty()
    yield


app = FastAPI(title="Diecast-to-3D Cloud Backend", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-AI-Provider", "X-AI-Model", "X-AI-Api-Key"],
)

_wiki_service = WikiService()


@app.get("/health")
def health() -> dict[str, Any]:
    return {"ok": True, "libraryDir": str(_get_library_dir())}


@app.get("/api/models")
def list_models() -> dict[str, list[dict[str, Any]]]:
    lib_dir = _get_library_dir()
    if not lib_dir.is_dir():
        return {"models": []}
    manifests: list[dict[str, Any]] = []
    for entry in lib_dir.iterdir():
        if not entry.is_dir() or entry.name.startswith("."):
            continue
        m_file = entry / "manifest.json"
        if not m_file.is_file():
            continue
        try:
            parsed = Manifest.model_validate_json(m_file.read_text(encoding="utf-8"))
            manifests.append(parsed.model_dump())
        except (OSError, ValueError):
            logger.debug("Skipping invalid manifest at %s", m_file)
    manifests.sort(key=lambda m: m.get("createdAt", ""), reverse=True)
    return {"models": manifests}


@app.get("/api/models/{slug}")
def get_model(slug: str) -> dict[str, Any]:
    if not SLUG_RE.match(slug):
        raise HTTPException(status_code=400, detail="Invalid slug.")
    m_file = _get_library_dir() / slug / "manifest.json"
    if not m_file.is_file():
        raise HTTPException(status_code=404, detail="Model not found.")
    parsed = Manifest.model_validate_json(m_file.read_text(encoding="utf-8"))
    return {"manifest": parsed.model_dump()}


@app.get("/api/models/{slug}/glb")
def get_model_glb(slug: str) -> Response:
    if not SLUG_RE.match(slug):
        raise HTTPException(status_code=400, detail="Invalid slug.")
    glb_file = _get_library_dir() / slug / "model.glb"
    if not glb_file.is_file():
        raise HTTPException(status_code=404, detail="GLB model not found.")
    data = glb_file.read_bytes()
    return Response(
        content=data,
        media_type="model/gltf-binary",
        headers={"Cache-Control": "no-store", "Content-Length": str(len(data))},
    )


@app.get("/api/search")
def search_wiki(
    title: str | None = Query(default=None),
    q: str | None = Query(default=None),
) -> dict[str, Any]:
    try:
        if title:
            return {"car": _wiki_service.get_car(title)}
        if q is not None:
            return {"results": _wiki_service.search_cars(q)}
        raise HTTPException(status_code=400, detail="Provide ?q= or ?title= parameter.")
    except WikiLookupError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message if hasattr(exc, "message") else str(exc)) from exc


@app.post("/api/ocr")
async def extract_ocr(
    request: Request,
    x_ai_provider: str | None = Header(default=None),
    x_ai_model: str | None = Header(default=None),
    x_ai_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    form = await request.form()
    upload = form.get("image")
    if not isinstance(upload, UploadFile):
        raise HTTPException(status_code=400, detail="Missing 'image' file field.")
    raw = await upload.read()
    if len(raw) > MAX_PHOTO_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds 8 MB limit.")
    if raw.startswith(JPEG_MAGIC):
        mime = "image/jpeg"
    elif raw.startswith(PNG_MAGIC):
        mime = "image/png"
    else:
        raise HTTPException(status_code=400, detail="Invalid image signature; upload JPG or PNG.")

    provider_name, model_name, api_key = _resolve_provider_credentials(x_ai_provider, x_ai_model, x_ai_api_key)
    try:
        provider = create_provider(provider_name, api_key=api_key, model=model_name)
        result = provider.extract_ocr(raw, mime)
        return result.model_dump()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=sanitize_error_message(str(exc), api_key)) from exc


def _run_generate_job(
    job_id: str,
    slug: str,
    photos_dir: Path | None,
    name: str | None,
    model_number: str | None,
    provider_name: str,
    model_name: str,
    api_key: str,
) -> None:
    try:
        cfg = PipelineConfig(
            api_key=api_key,
            model=model_name,
            work_dir=_get_work_dir(),
            library_dir=_get_library_dir(),
            provider=provider_name,
        )
        manifest = run_pipeline(
            slug=slug,
            photos_dir=photos_dir,
            name=name,
            model_number=model_number,
            from_stage="validate",
            config=cfg,
        )
        with _jobs_lock:
            _jobs[job_id] = {
                "jobId": job_id,
                "status": "done",
                "manifest": manifest.model_dump(),
                "glbUrl": f"/api/models/{slug}/glb",
            }
    except (PipelineError, OSError, ValueError, RuntimeError) as exc:
        with _jobs_lock:
            _jobs[job_id] = {
                "jobId": job_id,
                "status": "failed",
                "error": sanitize_error_message(str(exc), api_key),
            }
    finally:
        if photos_dir and photos_dir.exists():
            shutil.rmtree(photos_dir, ignore_errors=True)


@app.post("/api/generate")
async def generate_model(
    request: Request,
    response: Response,
    sync: bool = Query(default=False),
    x_ai_provider: str | None = Header(default=None),
    x_ai_model: str | None = Header(default=None),
    x_ai_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    content_type = request.headers.get("content-type", "")
    name = ""
    model_number = ""
    raw_slug = ""
    uploads: list[tuple[str, bytes]] = []

    if "multipart/form-data" in content_type:
        form = await request.form()
        name = str(form.get("name") or "").strip()
        model_number = str(form.get("modelNumber") or "").strip()
        raw_slug = str(form.get("slug") or "").strip()
        for entry in form.getlist("photos"):
            if isinstance(entry, UploadFile):
                data = await entry.read()
                if len(data) == 0:
                    continue
                if len(data) > MAX_PHOTO_BYTES:
                    raise HTTPException(status_code=413, detail="Uploaded photo exceeds 8 MB limit.")
                if not data.startswith((JPEG_MAGIC, PNG_MAGIC)):
                    raise HTTPException(status_code=400, detail="Uploaded photo must be JPG or PNG.")
                ext = ".png" if data.startswith(PNG_MAGIC) else ".jpg"
                uploads.append((f"{len(uploads) + 1}{ext}", data))
    else:
        body = await request.json()
        name = str(body.get("name") or "").strip()
        model_number = str(body.get("modelNumber") or "").strip()
        raw_slug = str(body.get("slug") or "").strip()

    if not name and not model_number and not uploads:
        raise HTTPException(status_code=400, detail="Provide a car name, model number, or at least one photo.")

    slug = raw_slug or _slugify(name or model_number)
    if not SLUG_RE.match(slug):
        raise HTTPException(status_code=400, detail="Invalid slug.")

    provider_name, model_name, api_key = _resolve_provider_credentials(x_ai_provider, x_ai_model, x_ai_api_key)

    photos_dir: Path | None = None
    if uploads:
        photos_dir = Path(tempfile.mkdtemp(prefix=f"diecast-{slug}-"))
        for fname, data in uploads:
            (photos_dir / fname).write_bytes(data)

    if sync:
        try:
            cfg = PipelineConfig(
                api_key=api_key,
                model=model_name,
                work_dir=_get_work_dir(),
                library_dir=_get_library_dir(),
                provider=provider_name,
            )
            manifest = run_pipeline(
                slug=slug,
                photos_dir=photos_dir,
                name=name or None,
                model_number=model_number or None,
                from_stage="validate",
                config=cfg,
            )
            return {"manifest": manifest.model_dump(), "glbUrl": f"/api/models/{slug}/glb"}
        except InputError as exc:
            raise HTTPException(status_code=400, detail=sanitize_error_message(str(exc), api_key)) from exc
        except PipelineError as exc:
            raise HTTPException(status_code=500, detail=sanitize_error_message(str(exc), api_key)) from exc
        finally:
            if photos_dir and photos_dir.exists():
                shutil.rmtree(photos_dir, ignore_errors=True)

    job_id = uuid.uuid4().hex
    with _jobs_lock:
        _jobs[job_id] = {"jobId": job_id, "status": "queued"}

    thread = threading.Thread(
        target=_run_generate_job,
        args=(job_id, slug, photos_dir, name or None, model_number or None, provider_name, model_name, api_key),
        daemon=True,
    )
    thread.start()
    response.status_code = 202
    return {"jobId": job_id, "status": "queued"}


@app.get("/api/jobs/{job_id}")
def get_job_status(job_id: str) -> dict[str, Any]:
    with _jobs_lock:
        job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job
