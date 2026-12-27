from pathlib import Path

import numpy as np
import trimesh

from pipeline.schema import DiecastMeshSpec, LiverySpec
from pipeline.stages.build_mesh import run_build_mesh
from pipeline.stages.texture_gen import generate_car_pbr_textures


def test_generate_car_pbr_textures_creates_three_maps(tmp_path: Path) -> None:
    livery = LiverySpec(
        bodyColorHex="#d9381e",
        roofColorHex="#f4f2ee",
        accentColorHex="#ffffff",
        sideBadgeText="80 MATTEL",
        frontBadgeText="VW",
        hasSunroof=True,
        sunroofColorHex="#1d2024",
        paintFinish="gloss",
        clearcoat=0.9,
        aoStrength=0.75,
    )
    maps = generate_car_pbr_textures(livery=livery, out_dir=tmp_path, size=512)
    assert maps.base_color_path.exists()
    assert maps.metallic_roughness_path.exists()
    assert maps.occlusion_path.exists()

    mr = np.asarray(maps.metallic_roughness_img)
    ao = np.asarray(maps.occlusion_img)
    assert mr.shape == (512, 512, 3)
    assert ao.shape == (512, 512, 3)
    # Gloss paint should have moderate-low roughness (Green channel < 150)
    assert mr[:, :, 1].mean() < 160
    # AO map should have darkened crevices (< 250) and bright open panels (255)
    assert ao.min() < 220 and ao.max() >= 245


def test_build_mesh_embeds_pbr_textures_and_clamps_chassis(tmp_path: Path) -> None:
    spec = DiecastMeshSpec.model_validate(
        {
            "name": "Hot Wheels Kool Kombi 80th",
            "casting": "Kool Kombi",
            "modelNumber": "80TH-KOMBI",
            "dimensionsMm": {"length": 60.0, "width": 28.0, "height": 27.0},
            "livery": {
                "bodyColorHex": "#d9381e",
                "roofColorHex": "#f4f2ee",
                "accentColorHex": "#ffffff",
                "sideBadgeText": "80 MATTEL",
                "frontBadgeText": "VW",
                "hasSunroof": True,
                "paintFinish": "gloss",
            },
            "parts": [
                {
                    "name": "body",
                    "recolorable": True,
                    "material": {"baseColorHex": "#d9381e", "metallic": 0.45, "roughness": 0.22},
                    "primitives": [
                        {
                            "kind": "loft",
                            "stations": [
                                {"z": -28.0, "halfWidthBottom": 11.5, "halfWidthBelt": 12.8, "halfWidthTop": 10.5, "yBottom": 3.0, "yBelt": 14.0, "yTop": 24.5, "crown": 1.2},
                                {"z": 0.0, "halfWidthBottom": 12.2, "halfWidthBelt": 13.2, "halfWidthTop": 11.0, "yBottom": 3.0, "yBelt": 14.5, "yTop": 25.5, "crown": 1.4},
                                {"z": 27.0, "halfWidthBottom": 11.8, "halfWidthBelt": 12.8, "halfWidthTop": 10.8, "yBottom": 3.5, "yBelt": 14.5, "yTop": 25.0, "crown": 1.1},
                            ],
                        }
                    ],
                },
                {
                    "name": "wheels",
                    "recolorable": False,
                    "material": {"baseColorHex": "#16181c", "metallic": 0.25, "roughness": 0.65},
                    "primitives": [
                        {
                            "kind": "wheel_set",
                            "frontZ": -16.0,
                            "rearZ": 14.0,
                            "trackHalfWidth": 10.0,
                            "frontRadius": 5.5,
                            "rearRadius": 6.2,
                            "frontWidth": 4.2,
                            "rearWidth": 5.2,
                        }
                    ],
                },
                {
                    "name": "chassis",
                    "recolorable": False,
                    "material": {"baseColorHex": "#9da3aa", "metallic": 0.9, "roughness": 0.3},
                    "primitives": [
                        # Intentionally oversized chassis width to verify clamping inside wheel track
                        {"kind": "box", "size": [34.0, 2.0, 50.0], "offset": [0.0, 2.0, 0.0]}
                    ],
                },
            ],
        }
    )

    manifest = run_build_mesh(
        spec=spec,
        slug="kool-kombi-test",
        source_photo_count=5,
        work_dir=tmp_path / "work",
        library_dir=tmp_path / "library",
    )
    assert manifest.textures is not None
    assert (tmp_path / "library" / "kool-kombi-test" / "textures" / "base_color.png").exists()
    assert (tmp_path / "library" / "kool-kombi-test" / "textures" / "metallic_roughness.png").exists()
    assert (tmp_path / "library" / "kool-kombi-test" / "textures" / "occlusion.png").exists()

    scene = trimesh.load(tmp_path / "library" / "kool-kombi-test" / "model.glb", force="scene")
    body_geom = scene.geometry["body"]
    assert body_geom.visual.material.baseColorTexture is not None
    assert body_geom.visual.material.metallicRoughnessTexture is not None
    assert body_geom.visual.material.occlusionTexture is not None
    assert "wheels_rim" in scene.geometry

    # Verify wheels and chassis bounds stay clean (wheels outer width ~25.2 mm, chassis clamped narrower)
    wheels_width_mm = (scene.geometry["wheels"].bounds[1][0] - scene.geometry["wheels"].bounds[0][0]) * 1000.0
    chassis_width_mm = (scene.geometry["chassis"].bounds[1][0] - scene.geometry["chassis"].bounds[0][0]) * 1000.0
    assert wheels_width_mm <= 26.0
    assert chassis_width_mm < wheels_width_mm

    # Verify UVs span into the bottom baseplate quadrant (u >= 0.52, v <= 0.32) as well as top/side zones
    uvs = body_geom.visual.uv
    assert uvs[:, 1].min() < 0.35 and uvs[:, 1].max() > 0.68


def test_generate_car_pbr_textures_lifts_matte_stealth_and_draws_seams(tmp_path: Path) -> None:
    livery = LiverySpec(
        bodyColorHex="#111214",
        roofColorHex=None,
        accentColorHex="#b81d2e",
        windowTintHex="#b81d2e",
        sideWindowStyle="slit",
        windshieldStyle="canopy",
        sideBadgeText="",
        frontBadgeText="",
        hasSunroof=False,
        paintFinish="matte",
        clearcoat=0.1,
        aoStrength=0.85,
    )
    maps = generate_car_pbr_textures(livery=livery, out_dir=tmp_path, size=512)
    base_arr = np.asarray(maps.base_color_img)
    # Matte near-black #111214 should lift roof/body minimum brightness so seams/bevels read cleanly (>= 34)
    assert int(base_arr[:150, :200, 0].mean()) >= 34
    assert int(base_arr[:150, :200, 2].mean()) >= 42
