"""Stage 3: 3D mesh specification synthesis via Gemini API."""

import json
from pathlib import Path

from pipeline.errors import StageError
from pipeline.gemini_client import GeminiClient
from pipeline.schema import (
    BoxPrimitive,
    CarAnalysis,
    CylinderPrimitive,
    DiecastMeshSpec,
    ExtrudeProfilePrimitive,
    LoftPrimitive,
    WheelSetPrimitive,
)


def inspect_mesh_spec_quality(spec: DiecastMeshSpec) -> list[str]:
    """Identify coarse or buried geometry that hurts physical resemblance."""
    issues: list[str] = []
    body_part = next((p for p in spec.parts if p.name.lower() == "body"), None)
    if body_part is None:
        return ["Missing 'body' part."]

    body_lofts = [p for p in body_part.primitives if isinstance(p, LoftPrimitive)]
    if not body_lofts:
        issues.append("'body' should contain a multi-station 'loft' contour matching the photos.")
    else:
        main_loft = max(body_lofts, key=lambda l: len(l.stations))
        if len(main_loft.stations) < 8:
            issues.append(f"'body' loft only has {len(main_loft.stations)} stations; use 10-14 stations to sculpt the nose, windshield rake, roof, and tail.")
        ys = [s.yTop for s in main_loft.stations]
        if ys and (max(ys) - min(ys)) < spec.dimensionsMm.height * 0.16:
            issues.append("'body' roof/nose profile is too flat (yTop barely varies); model the real sloped nose/hood/windshield drop.")
        belt_ws = [max(s.halfWidthBottom, s.halfWidthBelt or s.halfWidthBottom) for s in main_loft.stations]
        top_ws = [s.halfWidthTop for s in main_loft.stations]
        if belt_ws and top_ws and (max(belt_ws) - min(top_ws)) < 1.8:
            issues.append("'body' side profile is too boxy; taper halfWidthTop inward relative to halfWidthBelt/lower flares.")

        # Check whether any glass box is buried inside body loft X/Y/Z bounds
        b_min_x = -max(belt_ws) if belt_ws else -spec.dimensionsMm.width / 2
        b_max_x = max(belt_ws) if belt_ws else spec.dimensionsMm.width / 2
        b_max_y = max(s.yTop + s.crown for s in main_loft.stations)
        glass_part = next((p for p in spec.parts if p.name.lower() == "glass"), None)
        if glass_part:
            for gprim in glass_part.primitives:
                if isinstance(gprim, BoxPrimitive):
                    if abs(gprim.rotationDeg[1]) > 15.0 or abs(gprim.rotationDeg[2]) > 15.0:
                        issues.append("'glass' box has awkward Y/Z twist rotationDeg; use a multi-station 'loft' hugging the windshield or pitch only on X (ry=0, rz=0).")
                        break
                    gx = abs(gprim.offset[0]) + gprim.size[0] * 0.5
                    gy = gprim.offset[1] + gprim.size[1] * 0.5
                    if gx <= b_max_x - 0.15 and gy <= b_max_y - 0.15 and abs(gprim.offset[0]) >= 0:
                        # Buried inside opaque body unless at open front/rear end
                        b_min_z = min(s.z for s in main_loft.stations)
                        b_max_z = max(s.z for s in main_loft.stations)
                        gz_min = gprim.offset[2] - gprim.size[2] * 0.5
                        gz_max = gprim.offset[2] + gprim.size[2] * 0.5
                        if gz_min > b_min_z + 0.2 and gz_max < b_max_z - 0.2 and abs(b_min_x) > 0:
                            issues.append("'glass' box is buried completely inside 'body'; offset glass +0.35mm proud along windshield/canopy.")
                            break

    trim_part = next((p for p in spec.parts if p.name.lower() == "trim"), None)
    trim_count = len(trim_part.primitives) if trim_part else 0
    body_extras = sum(1 for p in body_part.primitives if not isinstance(p, LoftPrimitive))
    if trim_count + body_extras < 2:
        issues.append("Exterior hardware detail is sparse; add at least 2 sculpted parts (spoiler/wings, chrome bumpers, exhausts, wheelie bars, engine/turbine, or headlights).")
    if spec.livery and spec.livery.windshieldStyle == "split" and body_extras == 0:
        issues.append("'body' lacks its signature extruded rear roof spoiler / ducktail wing ('extrude' axis='x') matching the rear roof overhang.")

    # Catch broken mirrorX with x=0 offset or wheels sticking outside fendered van/sedan bodies
    for part in spec.parts:
        for prim in part.primitives:
            if (
                isinstance(prim, (BoxPrimitive, CylinderPrimitive, ExtrudeProfilePrimitive))
                and prim.mirrorX
                and abs(prim.offset[0]) < 1e-4
            ):
                issues.append(f"Part '{part.name}' uses mirrorX=true with offset[0]=0; set non-zero X offset (e.g. 5.5) so left/right pairs mirror properly.")
                break
            if isinstance(prim, WheelSetPrimitive) and spec.livery and spec.livery.windshieldStyle in ("split", "panoramic"):
                outer_half = prim.trackHalfWidth + max(prim.frontWidth, prim.rearWidth) * 0.5
                if outer_half > spec.dimensionsMm.width * 0.5 + 0.6:
                    issues.append(
                        f"Wheel outer span ({outer_half:.1f}mm half-width) protrudes too far outside fendered body ({spec.dimensionsMm.width*0.5:.1f}mm); reduce trackHalfWidth/tire width so wheels sit tucked inside wheel wells."
                    )
                    break

    return issues


def run_synthesize(
    client: GeminiClient,
    slug: str,
    analysis: CarAnalysis,
    photo_paths: list[Path],
    work_dir: Path,
) -> DiecastMeshSpec:
    """Call Gemini to synthesize a multi-part DiecastMeshSpec."""
    spec = client.synthesize_mesh(analysis=analysis, photo_paths=photo_paths)
    if not spec.parts:
        raise StageError("synthesize", "Gemini returned 0 mesh parts.")

    if isinstance(client, GeminiClient):
        issues = inspect_mesh_spec_quality(spec)
        if issues:
            repaired = client.repair_mesh_spec(
                analysis=analysis,
                photo_paths=photo_paths,
                prior_spec=spec,
                issues=issues,
            )
            if repaired.parts:
                spec = repaired

    stage_dir = work_dir / slug / "synthesize"
    stage_dir.mkdir(parents=True, exist_ok=True)
    payload = spec.model_dump()
    (stage_dir / "mesh_spec.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    (stage_dir / "done.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return spec
