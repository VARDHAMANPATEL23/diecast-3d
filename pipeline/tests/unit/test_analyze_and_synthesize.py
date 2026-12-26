from pathlib import Path
from unittest.mock import MagicMock

import pytest

from pipeline.errors import StageError
from pipeline.schema import CarAnalysis, DiecastMeshSpec, DimensionsMm
from pipeline.stages.analyze import run_analyze
from pipeline.stages.synthesize import inspect_mesh_spec_quality, run_synthesize


def _sample_analysis() -> CarAnalysis:
    return CarAnalysis(
        name="THE DARK KNIGHT BATMOBILE",
        casting="Batmobile (The Dark Knight Tumbler)",
        modelNumber="JJL13-N7C5",
        dimensionsMm=DimensionsMm(length=72.0, width=32.0, height=22.0),
        silhouetteSummary="Armored angular wedge nose, twin front sponsons, split canopy, and wide rear aero fins.",
        partPalette={
            "body": "#1f2328",
            "glass": "#2b3945",
            "wheels": "#141619",
            "chassis": "#2c3036",
        },
        designNotes=["Matte tactical black-charcoal armor", "Wide dual rear tires"],
    )


def _sample_mesh_spec() -> DiecastMeshSpec:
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
                    "material": {"baseColorHex": "#23272e", "metallic": 0.45, "roughness": 0.55},
                    "primitives": [
                        {
                            "kind": "loft",
                            "stations": [
                                {"z": -36.0, "halfWidthBottom": 11.0, "halfWidthTop": 6.0, "yBottom": 3.5, "yTop": 8.0, "crown": 0.5},
                                {"z": -12.0, "halfWidthBottom": 14.0, "halfWidthTop": 10.0, "yBottom": 3.5, "yTop": 15.0, "crown": 1.2},
                                {"z": 12.0, "halfWidthBottom": 15.0, "halfWidthTop": 11.0, "yBottom": 4.0, "yTop": 20.0, "crown": 1.0},
                                {"z": 36.0, "halfWidthBottom": 13.0, "halfWidthTop": 9.0, "yBottom": 5.0, "yTop": 17.0, "crown": 0.4},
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
                            "trackHalfWidth": 13.5,
                            "frontRadius": 5.5,
                            "rearRadius": 7.0,
                            "frontWidth": 4.5,
                            "rearWidth": 6.5,
                        }
                    ],
                },
            ],
        }
    )


def test_analyze_calls_gemini_and_writes_output(tmp_path: Path) -> None:
    client = MagicMock()
    client.analyze_car.return_value = _sample_analysis()

    analysis = run_analyze(
        client=client,
        slug="the-dark-knight-batmobile",
        name="THE DARK KNIGHT BATMOBILE",
        model_number="JJL13-N7C5",
        photo_paths=[],
        work_dir=tmp_path / "work",
    )
    assert analysis.modelNumber == "JJL13-N7C5"
    assert (tmp_path / "work" / "the-dark-knight-batmobile" / "analyze" / "done.json").exists()
    client.analyze_car.assert_called_once()


def test_synthesize_calls_gemini_and_validates_spec(tmp_path: Path) -> None:
    client = MagicMock()
    client.synthesize_mesh.return_value = _sample_mesh_spec()

    spec = run_synthesize(
        client=client,
        slug="the-dark-knight-batmobile",
        analysis=_sample_analysis(),
        photo_paths=[],
        work_dir=tmp_path / "work",
    )
    assert len(spec.parts) == 2
    assert spec.parts[0].recolorable is True
    assert (tmp_path / "work" / "the-dark-knight-batmobile" / "synthesize" / "done.json").exists()


def test_synthesize_raises_stage_error_on_empty_parts(tmp_path: Path) -> None:
    client = MagicMock()
    client.synthesize_mesh.return_value = DiecastMeshSpec(
        name="Empty",
        casting="Empty",
        modelNumber="X",
        dimensionsMm=DimensionsMm(length=70.0, width=30.0, height=20.0),
        parts=[],
    )

    with pytest.raises(StageError, match="part"):
        run_synthesize(
            client=client,
            slug="empty",
            analysis=_sample_analysis(),
            photo_paths=[],
            work_dir=tmp_path / "work",
        )


def test_inspect_mesh_spec_quality_flags_boxy_loft_and_missing_trim() -> None:
    boxy = DiecastMeshSpec.model_validate(
        {
            "name": "Boxy Van",
            "casting": "Van",
            "modelNumber": "B01",
            "dimensionsMm": {"length": 60.0, "width": 28.0, "height": 26.0},
            "parts": [
                {
                    "name": "body",
                    "recolorable": True,
                    "material": {"baseColorHex": "#d0312d"},
                    "primitives": [
                        {
                            "kind": "loft",
                            "stations": [
                                {"z": -28.0, "halfWidthBottom": 13.0, "halfWidthTop": 13.0, "yBottom": 3.0, "yTop": 25.0},
                                {"z": 28.0, "halfWidthBottom": 13.0, "halfWidthTop": 13.0, "yBottom": 3.0, "yTop": 25.0},
                            ],
                        }
                    ],
                },
                {
                    "name": "glass",
                    "recolorable": False,
                    "material": {"baseColorHex": "#202428"},
                    "primitives": [{"kind": "box", "size": [18.0, 6.0, 8.0], "offset": [0.0, 18.0, 0.0]}],
                },
            ],
        }
    )
    issues = inspect_mesh_spec_quality(boxy)
    assert any("stations" in msg for msg in issues)
    assert any("boxy" in msg for msg in issues)
    assert any("buried" in msg for msg in issues)
    assert any("hardware detail" in msg for msg in issues)
