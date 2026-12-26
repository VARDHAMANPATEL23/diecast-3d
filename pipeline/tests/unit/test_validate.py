import io
from pathlib import Path

import pytest
from PIL import Image

from pipeline.errors import InputError
from pipeline.stages.validate import validate_inputs


def _make_png_bytes(width: int = 800, height: int = 600) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), (30, 34, 40)).save(buf, format="PNG")
    return buf.getvalue()


def test_validate_rejects_bad_slug(tmp_path: Path) -> None:
    with pytest.raises(InputError, match="slug"):
        validate_inputs(
            slug="../bad",
            photos_dir=None,
            name="THE DARK KNIGHT BATMOBILE",
            model_number="JJL13-N7C5",
            work_dir=tmp_path / "work",
        )


def test_validate_requires_photos_or_query(tmp_path: Path) -> None:
    with pytest.raises(InputError, match="Provide"):
        validate_inputs(
            slug="batmobile",
            photos_dir=None,
            name=None,
            model_number=None,
            work_dir=tmp_path / "work",
        )


def test_validate_accepts_query_without_photos(tmp_path: Path) -> None:
    report = validate_inputs(
        slug="the-dark-knight-batmobile",
        photos_dir=None,
        name="THE DARK KNIGHT BATMOBILE",
        model_number="JJL13-N7C5",
        work_dir=tmp_path / "work",
    )
    assert report.photo_count == 0
    assert report.name == "THE DARK KNIGHT BATMOBILE"
    assert report.model_number == "JJL13-N7C5"


def test_validate_rejects_fake_image_magic_bytes(tmp_path: Path) -> None:
    photos = tmp_path / "photos"
    photos.mkdir()
    (photos / "fake.jpg").write_bytes(b"NOT_A_REAL_JPEG_FILE")

    with pytest.raises(InputError, match="signature|image"):
        validate_inputs(
            slug="batmobile",
            photos_dir=photos,
            name="Batmobile",
            model_number=None,
            work_dir=tmp_path / "work",
        )


def test_validate_rejects_oversize_photo(tmp_path: Path) -> None:
    photos = tmp_path / "photos"
    photos.mkdir()
    # Valid JPEG SOI header followed by > 8 MB payload
    (photos / "huge.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"\x00" * (8 * 1024 * 1024 + 10))

    with pytest.raises(InputError, match="8 MB|size"):
        validate_inputs(
            slug="batmobile",
            photos_dir=photos,
            name=None,
            model_number=None,
            work_dir=tmp_path / "work",
        )


def test_validate_resizes_large_photo_for_cloud(tmp_path: Path) -> None:
    photos = tmp_path / "photos"
    photos.mkdir()
    (photos / "car.png").write_bytes(_make_png_bytes(2400, 1800))

    report = validate_inputs(
        slug="batmobile",
        photos_dir=photos,
        name="THE DARK KNIGHT BATMOBILE",
        model_number="JJL13-N7C5",
        work_dir=tmp_path / "work",
    )
    assert report.photo_count == 1
    assert len(report.prepared_photos) == 1
    prepared = Path(report.prepared_photos[0])
    assert prepared.exists()
    with Image.open(prepared) as img:
        assert max(img.size) <= 1600
