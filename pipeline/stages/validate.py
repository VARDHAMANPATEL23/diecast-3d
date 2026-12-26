"""Stage 1: Validate inputs, slug, and uploaded car photos."""

import json
from datetime import UTC, datetime
from pathlib import Path

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel

from pipeline.config import MAX_PHOTO_BYTES, MAX_PHOTO_DIM, SLUG_RE
from pipeline.errors import InputError

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}
JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class ValidationReport(BaseModel):
    """Output of the validate stage."""

    slug: str
    name: str | None
    model_number: str | None
    photo_count: int
    prepared_photos: list[str]
    created_at: str


def _has_valid_image_signature(data: bytes) -> bool:
    return data.startswith((JPEG_MAGIC, PNG_MAGIC))


def validate_inputs(
    slug: str,
    photos_dir: Path | None,
    name: str | None,
    model_number: str | None,
    work_dir: Path,
) -> ValidationReport:
    """Validate slug, query/photo presence, image signatures, sizes, and resize for cloud."""
    if not SLUG_RE.match(slug):
        raise InputError(f"Invalid slug '{slug}': must match {SLUG_RE.pattern}")

    clean_name = name.strip() if name else None
    clean_model = model_number.strip() if model_number else None

    if photos_dir is None and not clean_name and not clean_model:
        raise InputError("Provide --photos or --name / --model-number.")

    stage_dir = work_dir / slug / "validate"
    prepared_dir = stage_dir / "photos"
    prepared_dir.mkdir(parents=True, exist_ok=True)

    prepared_photos: list[str] = []
    if photos_dir is not None:
        if not photos_dir.is_dir():
            raise InputError(f"Photos directory not found: {photos_dir}")
        candidates = sorted(
            p for p in photos_dir.iterdir()
            if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        )
        if not candidates and not clean_name and not clean_model:
            raise InputError(f"No JPG/PNG images found in {photos_dir}")

        for src in candidates:
            raw = src.read_bytes()
            if len(raw) > MAX_PHOTO_BYTES:
                raise InputError(
                    f"Image {src.name} exceeds 8 MB limit ({len(raw)} bytes)."
                )
            if not _has_valid_image_signature(raw):
                raise InputError(
                    f"Invalid image file signature for {src.name}; expected JPG or PNG."
                )
            try:
                with Image.open(src) as img:
                    img.verify()
                with Image.open(src) as img:
                    rgb = img.convert("RGB")
                    if max(rgb.size) > MAX_PHOTO_DIM:
                        rgb.thumbnail((MAX_PHOTO_DIM, MAX_PHOTO_DIM), Image.Resampling.LANCZOS)
                    out_path = prepared_dir / f"{src.stem}.jpg"
                    rgb.save(out_path, format="JPEG", quality=90)
                    prepared_photos.append(str(out_path))
            except (UnidentifiedImageError, OSError) as exc:
                raise InputError(f"Corrupt image {src.name}: {exc}") from exc

    report = ValidationReport(
        slug=slug,
        name=clean_name,
        model_number=clean_model,
        photo_count=len(prepared_photos),
        prepared_photos=prepared_photos,
        created_at=datetime.now(UTC).isoformat(),
    )
    (stage_dir / "done.json").write_text(
        json.dumps(report.model_dump(), indent=2),
        encoding="utf-8",
    )
    return report
