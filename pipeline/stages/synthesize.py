"""Stage 3: 3D mesh specification synthesis via Gemini API."""

import json
from pathlib import Path
from typing import Any

from pipeline.errors import StageError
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

    hardware_parts = [p for p in spec.parts if p.name.lower() in ("trim", "engine", "sunroof")]
    hardware_count = sum(len(p.primitives) for p in hardware_parts)
    body_extras = sum(1 for p in body_part.primitives if not isinstance(p, LoftPrimitive))
    if hardware_count + body_extras < 2:
        issues.append("Exterior hardware detail is sparse; add at least 2 sculpted parts (spoiler/wings, chrome bumpers, exhausts, wheelie bars, engine/turbine, or headlights).")
    if spec.livery and spec.livery.windshieldStyle == "split" and body_extras == 0:
        issues.append("'body' lacks its signature extruded rear roof spoiler / ducktail wing ('extrude' axis='x') matching the rear roof overhang.")

    title_low = f"{spec.name} {spec.casting}".lower()
    if "kombi" in title_low:
        part_names = {p.name.lower() for p in spec.parts}
        if "engine" not in part_names and hardware_count < 4:
            issues.append("Kool Kombi needs an exposed dark gunmetal 'engine' assembly inside a stepped rear bay under the rear spoiler, plus chrome wheelie bars and upturned exhausts.")
    if "batmobile" in title_low or "tumbler" in title_low:
        mirrored_pods = sum(
            1
            for part in spec.parts
            if part.name.lower() in ("body", "trim")
            for prim in part.primitives
            if (
                (isinstance(prim, LoftPrimitive) and prim.mirrorX and abs(prim.offsetX) > 1e-4)
                or (isinstance(prim, ExtrudeProfilePrimitive) and prim.mirrorX and abs(prim.offset[0]) > 1e-4)
            )
        )
        if mirrored_pods < 2:
            issues.append("Tumbler Batmobile requires multi-volume open-wheel topology: a narrow front nose bridge plus mirrored front wheel fender pods/sponsons and mirrored rear aero tail fins (mirrorX=true).")

    # Ban flat rectangular roof_panel boxes sitting on curved lofts
    for part in spec.parts:
        if "roof" in part.name.lower() and any(isinstance(pr, BoxPrimitive) for pr in part.primitives):
            issues.append(f"Remove flat slab part '{part.name}'; curved two-tone roof paint is already UV-mapped onto the contoured 'body' loft.")

    # Catch shifted centered extrude wings (non-zero offset[2] on axis='x' body spoiler)
    for bprim in body_part.primitives:
        if isinstance(bprim, ExtrudeProfilePrimitive) and bprim.axis == "x" and not bprim.mirrorX and abs(bprim.offset[2]) > 3.0:
            issues.append("'body' extruded rear spoiler has non-zero Z offset shifting it forward into the roof; put exact Z coordinates in points2d and keep offset=[0, 0, 0].")
            break

    # Catch occluded glass canopy buried inside secondary body lofts
    glass_part = next((p for p in spec.parts if p.name.lower() == "glass"), None)
    if glass_part and len(body_lofts) > 1:
        max_glass_y = 0.0
        for gprim in glass_part.primitives:
            if isinstance(gprim, LoftPrimitive) and gprim.stations:
                max_glass_y = max(max_glass_y, max(s.yTop + s.crown for s in gprim.stations))
            elif isinstance(gprim, BoxPrimitive):
                max_glass_y = max(max_glass_y, gprim.offset[1] + gprim.size[1] * 0.5)
        for bl in body_lofts:
            if abs(bl.offsetX) < 2.0 and bl.stations:
                max_body_y = max(s.yTop + s.crown for s in bl.stations)
                if max_glass_y > 0 and max_glass_y <= max_body_y - 0.15:
                    issues.append("'glass' canopy is hidden below a taller centered 'body' loft; raise glass canopy yTop >= overlapping body yTop + 0.4.")
                    break

    # Catch broken mirrorX, shifted primary wide lofts, vertical rear turbines, fat wheelie blocks, or oversized wheels
    for part in spec.parts:
        for prim in part.primitives:
            if isinstance(prim, LoftPrimitive):
                if prim.mirrorX and abs(prim.offsetX) < 1e-4:
                    issues.append(f"Part '{part.name}' uses LoftPrimitive mirrorX=true with offsetX=0; set non-zero offsetX.")
                    break
                max_bw = max((s.halfWidthBelt or s.halfWidthBottom for s in prim.stations), default=0.0)
                if (prim.mirrorX or abs(prim.offsetX) > 0.5) and max_bw >= 8.0:
                    issues.append(f"Primary full-width loft in '{part.name}' (halfWidth={max_bw:.1f}mm) has offsetX={prim.offsetX}, mirrorX={prim.mirrorX}, widening the body and burying wheels; main body loft MUST keep offsetX=0.0 and mirrorX=false.")
                    break
            if (
                isinstance(prim, (BoxPrimitive, CylinderPrimitive, ExtrudeProfilePrimitive))
                and prim.mirrorX
                and abs(prim.offset[0]) < 1e-4
            ):
                issues.append(f"Part '{part.name}' uses mirrorX=true with offset[0]=0; set non-zero X offset (e.g. 4.5) so left/right pairs mirror properly.")
                break
            if isinstance(prim, CylinderPrimitive) and prim.axis == "z" and prim.offset[2] > spec.dimensionsMm.length * 0.35 and abs(prim.rotationDeg[0]) > 45.0:
                issues.append(f"Rear Z-axis cylinder in '{part.name}' has vertical rotationDeg={prim.rotationDeg}; set rotationDeg=[0, 0, 0] (or [-28, 0, 0] for upturned exhausts).")
                break
            if isinstance(prim, BoxPrimitive) and part.name.lower() == "trim" and prim.offset[2] > spec.dimensionsMm.length * 0.38 and prim.size[0] >= 8.0:
                issues.append("Wheelie bar uses a single wide brick box; replace with twin thin wheelie rails (size[0]<=1.8, offset[0]=4.2, mirrorX=true) and a center cylinder tail roller.")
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
    client: Any,
    slug: str,
    analysis: CarAnalysis,
    photo_paths: list[Path],
    work_dir: Path,
) -> DiecastMeshSpec:
    """Call multimodal vision provider to synthesize a multi-part DiecastMeshSpec."""
    spec = client.synthesize_mesh(analysis=analysis, photo_paths=photo_paths)
    if not spec.parts:
        raise StageError("synthesize", "AI provider returned 0 mesh parts.")

    if isinstance(getattr(client, "provider_name", None), str) and hasattr(client, "repair_mesh_spec"):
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
