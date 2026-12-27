import io
import time
from pathlib import Path
from unittest.mock import patch

import pytest
import trimesh
from PIL import Image

from pipeline.__main__ import main
from pipeline.schema import CarAnalysis, DiecastMeshSpec, DimensionsMm


def _make_photo(path: Path) -> None:
    buf = io.BytesIO()
    Image.new("RGB", (640, 480), (20, 22, 26)).save(buf, format="JPEG")
    path.write_bytes(buf.getvalue())


def _fixture_analysis() -> CarAnalysis:
    return CarAnalysis(
        name="THE DARK KNIGHT BATMOBILE",
        casting="Batmobile (The Dark Knight Tumbler)",
        modelNumber="JJL13-N7C5",
        dimensionsMm=DimensionsMm(length=72.0, width=32.0, height=22.0),
        silhouetteSummary="Faceted armored Tumbler silhouette.",
        partPalette={"body": "#1f2328", "glass": "#283845", "wheels": "#121417"},
        designNotes=["Split rear aero wings", "Wide rear tires"],
    )


def _fixture_mesh_spec() -> DiecastMeshSpec:
    return DiecastMeshSpec.model_validate(
        {
            "name": "THE DARK KNIGHT BATMOBILE",
            "casting": "Batmobile (Tumbler)",
            "modelNumber": "JJL13-N7C5",
            "dimensionsMm": {"length": 72.0, "width": 32.0, "height": 22.0},
            "parts": [
                {
                    "name": "body",
                    "recolorable": True,
                    "material": {"baseColorHex": "#20242a", "metallic": 0.4, "roughness": 0.55},
                    "primitives": [
                        {
                            "kind": "loft",
                            "stations": [
                                {"z": -36.0, "halfWidthBottom": 10.0, "halfWidthTop": 5.0, "yBottom": 3.0, "yTop": 7.5, "crown": 0.4},
                                {"z": -16.0, "halfWidthBottom": 13.5, "halfWidthTop": 9.0, "yBottom": 3.0, "yTop": 14.0, "crown": 1.0},
                                {"z": 8.0, "halfWidthBottom": 15.0, "halfWidthTop": 10.5, "yBottom": 3.5, "yTop": 19.0, "crown": 1.1},
                                {"z": 34.0, "halfWidthBottom": 12.0, "halfWidthTop": 7.0, "yBottom": 4.5, "yTop": 16.0, "crown": 0.5},
                            ],
                        },
                        {
                            "kind": "extrude",
                            "axis": "x",
                            "points2d": [[12.0, 16.0], [36.0, 22.0], [35.0, 14.0], [14.0, 12.0]],
                            "depth": 2.2,
                            "offset": [10.0, 0.0, 0.0],
                            "mirrorX": True,
                        },
                    ],
                },
                {
                    "name": "glass",
                    "recolorable": False,
                    "material": {"baseColorHex": "#22303c", "metallic": 0.2, "roughness": 0.15, "opacity": 0.85},
                    "primitives": [
                        {
                            "kind": "loft",
                            "stations": [
                                {"z": -15.0, "halfWidthBottom": 6.5, "halfWidthTop": 4.5, "yBottom": 13.0, "yTop": 15.5, "crown": 0.6},
                                {"z": -2.0, "halfWidthBottom": 8.0, "halfWidthTop": 5.5, "yBottom": 14.0, "yTop": 20.0, "crown": 1.0},
                                {"z": 10.0, "halfWidthBottom": 7.5, "halfWidthTop": 4.0, "yBottom": 14.5, "yTop": 18.5, "crown": 0.5},
                            ],
                        }
                    ],
                },
                {
                    "name": "wheels",
                    "recolorable": False,
                    "material": {"baseColorHex": "#141619", "metallic": 0.1, "roughness": 0.8},
                    "primitives": [
                        {
                            "kind": "wheel_set",
                            "frontZ": -22.0,
                            "rearZ": 22.0,
                            "trackHalfWidth": 13.0,
                            "frontRadius": 5.5,
                            "rearRadius": 7.0,
                            "frontWidth": 4.2,
                            "rearWidth": 6.4,
                        }
                    ],
                },
            ],
        }
    )


@pytest.mark.slow
def test_full_pipeline_and_from_rerun(tmp_path: Path) -> None:
    photos = tmp_path / "photos"
    photos.mkdir()
    _make_photo(photos / "front.jpg")
    work = tmp_path / "work"
    library = tmp_path / "library"

    with patch("pipeline.run.create_provider") as mock_cls:
        instance = mock_cls.return_value
        instance.analyze_car.return_value = _fixture_analysis()
        instance.synthesize_mesh.return_value = _fixture_mesh_spec()

        code = main(
            [
                "build",
                "--photos",
                str(photos),
                "--name",
                "THE DARK KNIGHT BATMOBILE",
                "--model-number",
                "JJL13-N7C5",
                "--slug",
                "the-dark-knight-batmobile",
                "--work",
                str(work),
                "--library",
                str(library),
            ]
        )
        assert code == 0

    glb = library / "the-dark-knight-batmobile" / "model.glb"
    manifest = library / "the-dark-knight-batmobile" / "manifest.json"
    assert glb.exists() and manifest.exists()
    scene = trimesh.load(glb, force="scene")
    faces = sum(len(g.faces) for g in scene.geometry.values())
    assert 1000 <= faces <= 150000

    analyze_done = work / "the-dark-knight-batmobile" / "analyze" / "done.json"
    synth_done = work / "the-dark-knight-batmobile" / "synthesize" / "done.json"
    analyze_mtime = analyze_done.stat().st_mtime
    synth_mtime = synth_done.stat().st_mtime
    time.sleep(0.05)

    with patch("pipeline.run.create_provider") as mock_cls:
        instance = mock_cls.return_value
        instance.synthesize_mesh.return_value = _fixture_mesh_spec()
        code2 = main(
            [
                "build",
                "--photos",
                str(photos),
                "--slug",
                "the-dark-knight-batmobile",
                "--from",
                "synthesize",
                "--work",
                str(work),
                "--library",
                str(library),
            ]
        )
        assert code2 == 0
        instance.analyze_car.assert_not_called()
        instance.synthesize_mesh.assert_called_once()

    assert analyze_done.stat().st_mtime == analyze_mtime
    assert synth_done.stat().st_mtime > synth_mtime


@pytest.mark.slow
def test_corrupt_input_returns_exit_2_and_missing_api_returns_exit_3(tmp_path: Path) -> None:
    photos = tmp_path / "photos"
    photos.mkdir()
    (photos / "corrupt.jpg").write_bytes(b"corrupt")
    code = main(
        [
            "build",
            "--photos",
            str(photos),
            "--slug",
            "bad-input",
            "--work",
            str(tmp_path / "work"),
            "--library",
            str(tmp_path / "library"),
        ]
    )
    assert code == 2

    with patch("pipeline.run.create_provider", side_effect=RuntimeError("Gemini failure")):
        code3 = main(
            [
                "build",
                "--name",
                "THE DARK KNIGHT BATMOBILE",
                "--slug",
                "fail-stage",
                "--work",
                str(tmp_path / "work"),
                "--library",
                str(tmp_path / "library"),
            ]
        )
        assert code3 == 3
