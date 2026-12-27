import json
from pathlib import Path

import numpy as np
import pytest
import trimesh

from pipeline.errors import InputError, StageError
from pipeline.schema import DiecastMeshSpec, Manifest
from pipeline.stages.build_mesh import run_build_mesh


def _box_spec(length: float = 70.0, width: float = 30.0, height: float = 20.0) -> DiecastMeshSpec:
    return DiecastMeshSpec.model_validate(
        {
            "name": "Test Box Car",
            "casting": "Box",
            "modelNumber": "TST01",
            "dimensionsMm": {"length": length, "width": width, "height": height},
            "parts": [
                {
                    "name": "body",
                    "recolorable": True,
                    "material": {"baseColorHex": "#c81e1e", "metallic": 0.5, "roughness": 0.4},
                    "primitives": [
                        {
                            "kind": "box",
                            "size": [width, height, length],
                            "offset": [0.0, 50.0, 0.0],
                        }
                    ],
                }
            ],
        }
    )


def _batmobile_like_spec() -> DiecastMeshSpec:
    return DiecastMeshSpec.model_validate(
        {
            "name": "THE DARK KNIGHT BATMOBILE",
            "casting": "Batmobile (The Dark Knight Tumbler)",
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


def test_build_mesh_box_round_trip_and_grounding(tmp_path: Path) -> None:
    spec = _box_spec(70.0, 30.0, 20.0)
    manifest = run_build_mesh(
        spec=spec,
        slug="test-box",
        source_photo_count=2,
        work_dir=tmp_path / "work",
        library_dir=tmp_path / "library",
    )
    glb_path = tmp_path / "library" / "test-box" / "model.glb"
    manifest_path = tmp_path / "library" / "test-box" / "manifest.json"
    assert glb_path.exists()
    assert manifest_path.exists()

    parsed = Manifest.model_validate_json(manifest_path.read_text())
    assert parsed.schemaVersion == 1
    assert parsed.parts[0].name == "body"
    assert parsed.parts[0].recolorable is True
    assert manifest.dimensionsMm.length == pytest.approx(70.0, abs=0.1)
    assert manifest.dimensionsMm.width == pytest.approx(30.0, abs=0.1)
    assert manifest.dimensionsMm.height == pytest.approx(20.0, abs=0.1)

    loaded = trimesh.load(glb_path, force="scene")
    bounds = loaded.bounds
    assert bounds is not None
    # Base at y = 0, centered on x and z (within tolerance, in metres)
    assert bounds[0][1] == pytest.approx(0.0, abs=1e-4)
    center_xz = (bounds[0][[0, 2]] + bounds[1][[0, 2]]) / 2.0
    assert np.allclose(center_xz, [0.0, 0.0], atol=1e-4)
    extents_mm = (bounds[1] - bounds[0]) * 1000.0
    assert extents_mm[0] == pytest.approx(30.0, abs=0.1)
    assert extents_mm[1] == pytest.approx(20.0, abs=0.1)
    assert extents_mm[2] == pytest.approx(70.0, abs=0.1)


def test_build_mesh_batmobile_multi_part_face_count(tmp_path: Path) -> None:
    spec = _batmobile_like_spec()
    manifest = run_build_mesh(
        spec=spec,
        slug="the-dark-knight-batmobile",
        source_photo_count=0,
        work_dir=tmp_path / "work",
        library_dir=tmp_path / "library",
    )
    assert [p.name for p in manifest.parts] == ["body", "glass", "wheels"]
    assert [p.recolorable for p in manifest.parts] == [True, False, False]

    scene = trimesh.load(tmp_path / "library" / "the-dark-knight-batmobile" / "model.glb", force="scene")
    assert "wheels_rim" in scene.geometry
    total_faces = sum(len(g.faces) for g in scene.geometry.values())
    assert 500 <= total_faces <= 150_000


def test_build_mesh_carves_wheel_arches_and_tilts_exhausts(tmp_path: Path) -> None:
    spec = DiecastMeshSpec.model_validate(
        {
            "name": "Custom Van",
            "casting": "Van",
            "modelNumber": "V01",
            "dimensionsMm": {"length": 60.0, "width": 28.0, "height": 26.0},
            "parts": [
                {
                    "name": "body",
                    "recolorable": True,
                    "material": {"baseColorHex": "#d0312d", "metallic": 0.4, "roughness": 0.25},
                    "primitives": [
                        {
                            "kind": "loft",
                            "subdivisions": 48,
                            "stations": [
                                {"z": -28.0, "halfWidthBottom": 11.5, "halfWidthBelt": 13.0, "halfWidthTop": 10.5, "yBottom": 2.5, "yBelt": 14.0, "yTop": 24.5, "crown": 1.2},
                                {"z": 0.0, "halfWidthBottom": 12.2, "halfWidthBelt": 13.4, "halfWidthTop": 11.0, "yBottom": 2.5, "yBelt": 14.5, "yTop": 25.0, "crown": 1.3},
                                {"z": 28.0, "halfWidthBottom": 11.8, "halfWidthBelt": 13.0, "halfWidthTop": 10.8, "yBottom": 3.0, "yBelt": 14.5, "yTop": 24.8, "crown": 1.0},
                            ],
                        }
                    ],
                },
                {
                    "name": "wheels",
                    "recolorable": False,
                    "material": {"baseColorHex": "#141619", "metallic": 0.1, "roughness": 0.85},
                    "primitives": [
                        {
                            "kind": "wheel_set",
                            "frontZ": -16.0,
                            "rearZ": 14.0,
                            "trackHalfWidth": 10.5,
                            "frontRadius": 5.0,
                            "rearRadius": 5.8,
                            "frontWidth": 4.2,
                            "rearWidth": 5.2,
                        }
                    ],
                },
                {
                    "name": "trim",
                    "recolorable": False,
                    "material": {"baseColorHex": "#cfd4da", "metallic": 0.9, "roughness": 0.2},
                    "primitives": [
                        {
                            "kind": "cylinder",
                            "radius": 1.1,
                            "height": 7.5,
                            "axis": "z",
                            "offset": [4.5, 6.2, 28.0],
                            "rotationDeg": [-28.0, 0.0, 0.0],
                            "mirrorX": True,
                        }
                    ],
                },
            ],
        }
    )
    run_build_mesh(
        spec=spec,
        slug="custom-van",
        source_photo_count=1,
        work_dir=tmp_path / "work",
        library_dir=tmp_path / "library",
    )
    scene = trimesh.load(tmp_path / "library" / "custom-van" / "model.glb", force="scene")
    body_verts = scene.geometry["body"].vertices * 1000.0
    # At z near rear axle (+14mm), lower body vertices are lifted above sill height (2.5mm) into wheel arch
    rear_arch_pts = body_verts[np.abs(body_verts[:, 2] - 14.0) < 1.5]
    assert rear_arch_pts[:, 1].min() > 5.0
    # Tilted exhaust cylinder rises above center y=6.2mm at tip
    assert (scene.geometry["trim"].bounds[1][1] * 1000.0) > 7.5


def test_build_mesh_mirrored_loft_pods_frustum_turbine_and_red_wheel_lip(tmp_path: Path) -> None:
    spec = DiecastMeshSpec.model_validate(
        {
            "name": "Tumbler Edition",
            "casting": "Batmobile Tumbler",
            "modelNumber": "JJL13",
            "dimensionsMm": {"length": 78.0, "width": 37.0, "height": 21.0},
            "parts": [
                {
                    "name": "body",
                    "recolorable": True,
                    "material": {"baseColorHex": "#1a1c20"},
                    "primitives": [
                        {
                            "kind": "loft",
                            "creased": True,
                            "stations": [
                                {"z": -38.0, "halfWidthBottom": 4.0, "halfWidthTop": 3.0, "yBottom": 3.0, "yTop": 7.0},
                                {"z": 28.0, "halfWidthBottom": 9.0, "halfWidthTop": 7.0, "yBottom": 3.5, "yTop": 16.0},
                            ],
                        },
                        {
                            "kind": "loft",
                            "offsetX": 13.0,
                            "mirrorX": True,
                            "creased": True,
                            "stations": [
                                {"z": -36.0, "halfWidthBottom": 2.5, "halfWidthTop": 2.0, "yBottom": 4.0, "yTop": 8.0},
                                {"z": -14.0, "halfWidthBottom": 3.5, "halfWidthTop": 3.0, "yBottom": 5.0, "yTop": 11.0},
                            ],
                        },
                    ],
                },
                {
                    "name": "wheels",
                    "recolorable": False,
                    "material": {"baseColorHex": "#141619"},
                    "primitives": [
                        {
                            "kind": "wheel_set",
                            "frontZ": -24.0,
                            "rearZ": 22.0,
                            "trackHalfWidth": 13.5,
                            "frontTrackHalfWidth": 12.5,
                            "rearTrackHalfWidth": 14.5,
                            "frontRadius": 5.5,
                            "rearRadius": 7.8,
                            "frontWidth": 4.2,
                            "rearWidth": 7.0,
                            "rimColorHex": "#1c1e22",
                            "rimLipColorHex": "#d6242e",
                        }
                    ],
                },
                {
                    "name": "trim",
                    "recolorable": False,
                    "material": {"baseColorHex": "#4a4e54"},
                    "primitives": [
                        {
                            "kind": "cylinder",
                            "radius": 4.2,
                            "radiusTop": 2.8,
                            "height": 8.0,
                            "axis": "z",
                            "offset": [0.0, 9.0, 34.0],
                        }
                    ],
                },
            ],
        }
    )
    run_build_mesh(
        spec=spec,
        slug="tumbler-test",
        source_photo_count=4,
        work_dir=tmp_path / "work",
        library_dir=tmp_path / "library",
    )
    scene = trimesh.load(tmp_path / "library" / "tumbler-test" / "model.glb", force="scene")
    assert "wheels_lip" in scene.geometry
    assert (scene.geometry["body"].bounds[1][0] - scene.geometry["body"].bounds[0][0]) * 1000.0 > 30.0
    assert (scene.geometry["trim"].bounds[1][2] - scene.geometry["trim"].bounds[0][2]) * 1000.0 >= 7.8


def test_build_mesh_rejects_bad_slug_and_leaves_library_unchanged(tmp_path: Path) -> None:
    lib = tmp_path / "library"
    lib.mkdir()
    existing = lib / "existing-car"
    existing.mkdir()
    (existing / "manifest.json").write_text(json.dumps({"keep": True}))

    with pytest.raises(InputError):
        run_build_mesh(
            spec=_box_spec(),
            slug="../escape",
            source_photo_count=0,
            work_dir=tmp_path / "work",
            library_dir=lib,
        )
    assert (existing / "manifest.json").read_text() == json.dumps({"keep": True})


def test_build_mesh_empty_geometry_leaves_existing_entry_intact(tmp_path: Path) -> None:
    lib = tmp_path / "library"
    target = lib / "batmobile"
    target.mkdir(parents=True)
    (target / "manifest.json").write_text("ORIGINAL")

    bad_spec = DiecastMeshSpec.model_validate(
        {
            "name": "Bad",
            "casting": "Bad",
            "modelNumber": "B0",
            "dimensionsMm": {"length": 70.0, "width": 30.0, "height": 20.0},
            "parts": [
                {
                    "name": "body",
                    "recolorable": True,
                    "material": {"baseColorHex": "#111111"},
                    "primitives": [
                        {"kind": "raw_mesh", "vertices": [], "faces": []}
                    ],
                }
            ],
        }
    )

    with pytest.raises(StageError):
        run_build_mesh(
            spec=bad_spec,
            slug="batmobile",
            source_photo_count=0,
            work_dir=tmp_path / "work",
            library_dir=lib,
        )
    assert (target / "manifest.json").read_text() == "ORIGINAL"


def test_build_mesh_compiles_tube_lathe_and_beveled_extrude(tmp_path: Path) -> None:
    spec = DiecastMeshSpec.model_validate(
        {
            "name": "CAD Primitives Demo",
            "casting": "Demo",
            "modelNumber": "CAD01",
            "dimensionsMm": {"length": 64.0, "width": 28.0, "height": 26.0},
            "parts": [
                {
                    "name": "body",
                    "recolorable": True,
                    "material": {"baseColorHex": "#d0312d", "metallic": 0.45, "roughness": 0.25},
                    "primitives": [
                        {
                            "kind": "loft",
                            "creased": False,
                            "stations": [
                                {"z": -28.0, "halfWidthBottom": 11.0, "halfWidthBelt": 12.8, "halfWidthTop": 10.2, "yBottom": 3.0, "yBelt": 14.0, "yTop": 24.0, "crown": 1.2},
                                {"z": 24.0, "halfWidthBottom": 11.2, "halfWidthBelt": 12.8, "halfWidthTop": 10.4, "yBottom": 3.0, "yBelt": 14.0, "yTop": 24.0, "crown": 1.2},
                            ],
                        },
                        {
                            "kind": "extrude",
                            "axis": "x",
                            "points2d": [[20.0, 22.0], [29.0, 26.5], [28.0, 28.0], [19.0, 24.0]],
                            "depth": 22.0,
                            "bevelSize": 0.45,
                            "rotationDeg": [0.0, 0.0, 0.0],
                            "offset": [0.0, 0.0, 0.0],
                        },
                    ],
                },
                {
                    "name": "trim",
                    "recolorable": False,
                    "material": {"baseColorHex": "#dfe4e9", "metallic": 0.9, "roughness": 0.18},
                    "primitives": [
                        {
                            "kind": "tube",
                            "points3d": [
                                [4.5, 4.0, 20.0],
                                [4.8, 5.2, 26.0],
                                [5.2, 8.2, 31.0],
                            ],
                            "radius": 0.95,
                            "tubularSegments": 18,
                            "radialSegments": 10,
                            "mirrorX": True,
                        },
                        {
                            "kind": "lathe",
                            "axis": "z",
                            "profile2d": [[2.8, -2.0], [2.4, 0.0], [1.6, 3.0], [0.8, 3.2]],
                            "offset": [0.0, 9.0, 29.0],
                            "sections": 20,
                        },
                    ],
                },
                {
                    "name": "wheels",
                    "recolorable": False,
                    "material": {"baseColorHex": "#141619", "metallic": 0.1, "roughness": 0.85},
                    "primitives": [
                        {
                            "kind": "wheel_set",
                            "frontZ": -16.0,
                            "rearZ": 14.0,
                            "trackHalfWidth": 10.5,
                            "frontRadius": 5.0,
                            "rearRadius": 5.4,
                            "frontWidth": 4.2,
                            "rearWidth": 4.8,
                        }
                    ],
                },
            ],
        }
    )

    run_build_mesh(
        spec=spec,
        slug="cad-demo",
        source_photo_count=0,
        work_dir=tmp_path / "work",
        library_dir=tmp_path / "library",
    )
    scene = trimesh.load(tmp_path / "library" / "cad-demo" / "model.glb", force="scene")
    assert "body" in scene.geometry
    assert "trim" in scene.geometry
    # Trim includes mirrored tubular exhausts (X spanning +/- > 8 mm) + z-aligned turbine lathe (Z > 25 mm)
    trim_bounds_mm = scene.geometry["trim"].bounds * 1000.0
    assert (trim_bounds_mm[1][0] - trim_bounds_mm[0][0]) > 9.0
    assert trim_bounds_mm[1][2] > 28.0
    # Model is grounded at y=0
    min_y = min(geom.bounds[0][1] for geom in scene.geometry.values())
    assert abs(min_y) < 1e-4
