"""Stage 4: Compile DiecastMeshSpec into textured, grounded binary glTF (.glb) and manifest.json."""

import json
import math
import shutil
import uuid
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

from pipeline.config import SLUG_RE
from pipeline.errors import InputError, StageError
from pipeline.schema import (
    BoxPrimitive,
    CylinderPrimitive,
    DiecastMeshSpec,
    DimensionsMm,
    ExtrudeProfilePrimitive,
    LathePrimitive,
    LiverySpec,
    LoftPrimitive,
    LoftStation,
    Manifest,
    MeshPartSpec,
    PartManifest,
    RawMeshPrimitive,
    TextureManifest,
    TubePrimitive,
    WheelSetPrimitive,
)
from pipeline.stages.texture_gen import GeneratedPbrMaps, generate_car_pbr_textures

MAX_TOTAL_FACES = 150_000


def _hex_to_rgba(hex_color: str, opacity: float) -> list[int]:
    clean = hex_color.lstrip("#")
    r = int(clean[0:2], 16)
    g = int(clean[2:4], 16)
    b = int(clean[4:6], 16)
    a = max(0, min(255, round(opacity * 255)))
    return [r, g, b, a]


def _ensure_outward_winding(mesh: trimesh.Trimesh) -> trimesh.Trimesh:
    if mesh.is_watertight and mesh.volume < 0:
        mesh.invert()
    return mesh


def _catmull_rom(p0: float, p1: float, p2: float, p3: float, t: float) -> float:
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    )


def _norm_station(st: LoftStation) -> LoftStation:
    belt_y = st.yBelt if st.yBelt is not None else (st.yBottom + st.yTop) * 0.52
    belt_w = st.halfWidthBelt if st.halfWidthBelt is not None else max(st.halfWidthBottom, st.halfWidthTop) * 1.03
    return LoftStation(
        z=st.z,
        halfWidthBottom=st.halfWidthBottom,
        halfWidthBelt=belt_w,
        halfWidthTop=st.halfWidthTop,
        yBottom=st.yBottom,
        yBelt=belt_y,
        yTop=st.yTop,
        crown=st.crown,
    )


def _sample_stations(stations: list[LoftStation], count: int) -> list[LoftStation]:
    ordered = sorted((_norm_station(s) for s in stations), key=lambda s: s.z)
    if len(ordered) == 2:
        s0, s1 = ordered
        out: list[LoftStation] = []
        for i in range(count):
            t = i / max(1, count - 1)
            out.append(
                LoftStation(
                    z=s0.z + (s1.z - s0.z) * t,
                    halfWidthBottom=s0.halfWidthBottom + (s1.halfWidthBottom - s0.halfWidthBottom) * t,
                    halfWidthBelt=(s0.halfWidthBelt or 0.0) + ((s1.halfWidthBelt or 0.0) - (s0.halfWidthBelt or 0.0)) * t,
                    halfWidthTop=s0.halfWidthTop + (s1.halfWidthTop - s0.halfWidthTop) * t,
                    yBottom=s0.yBottom + (s1.yBottom - s0.yBottom) * t,
                    yBelt=(s0.yBelt or 0.0) + ((s1.yBelt or 0.0) - (s0.yBelt or 0.0)) * t,
                    yTop=s0.yTop + (s1.yTop - s0.yTop) * t,
                    crown=s0.crown + (s1.crown - s0.crown) * t,
                )
            )
        return out

    padded = [ordered[0], *ordered, ordered[-1]]
    segs = len(ordered) - 1
    out = []
    for i in range(count):
        u = (i / max(1, count - 1)) * segs
        idx = min(math.floor(u), segs - 1)
        t = u - idx
        a, b, c, d = padded[idx], padded[idx + 1], padded[idx + 2], padded[idx + 3]
        out.append(
            LoftStation(
                z=_catmull_rom(a.z, b.z, c.z, d.z, t),
                halfWidthBottom=max(0.2, _catmull_rom(a.halfWidthBottom, b.halfWidthBottom, c.halfWidthBottom, d.halfWidthBottom, t)),
                halfWidthBelt=max(0.2, _catmull_rom(a.halfWidthBelt or 0.0, b.halfWidthBelt or 0.0, c.halfWidthBelt or 0.0, d.halfWidthBelt or 0.0, t)),
                halfWidthTop=max(0.2, _catmull_rom(a.halfWidthTop, b.halfWidthTop, c.halfWidthTop, d.halfWidthTop, t)),
                yBottom=_catmull_rom(a.yBottom, b.yBottom, c.yBottom, d.yBottom, t),
                yBelt=_catmull_rom(a.yBelt or 0.0, b.yBelt or 0.0, c.yBelt or 0.0, d.yBelt or 0.0, t),
                yTop=_catmull_rom(a.yTop, b.yTop, c.yTop, d.yTop, t),
                crown=_catmull_rom(a.crown, b.crown, c.crown, d.crown, t),
            )
        )
    return out


def _station_ring(station: LoftStation, radial_segments: int, creased: bool = False) -> np.ndarray:
    """Create a sculpted closed cross-section ring in (X, Y, Z) with filleted curves or crisp facets."""
    n_top = max(6, radial_segments // 2)
    belt_y = station.yBelt if station.yBelt is not None else (station.yBottom + station.yTop) * 0.50
    belt_w = station.halfWidthBelt if station.halfWidthBelt is not None else max(station.halfWidthBottom, station.halfWidthTop)

    if creased:
        pts: list[list[float]] = [
            [-station.halfWidthBottom, station.yBottom, station.z],
            [station.halfWidthBottom, station.yBottom, station.z],
            [belt_w, belt_y, station.z],
        ]
        for i in range(n_top + 1):
            u = i / n_top
            x = station.halfWidthTop * (1.0 - 2.0 * u)
            arch = math.sin(math.pi * u) * station.crown
            pts.append([x, station.yTop + arch, station.z])
        pts.append([-belt_w, belt_y, station.z])
        return np.asarray(pts, dtype=np.float64)

    rocker_y = station.yBottom + (belt_y - station.yBottom) * 0.42
    rocker_w = station.halfWidthBottom + (belt_w - station.halfWidthBottom) * 0.78
    shoulder_y = belt_y + (station.yTop - belt_y) * 0.68
    shoulder_w = belt_w + (station.halfWidthTop - belt_w) * 0.40

    pts = [
        [-station.halfWidthBottom, station.yBottom, station.z],
        [station.halfWidthBottom, station.yBottom, station.z],
        [rocker_w, rocker_y, station.z],
        [belt_w, belt_y, station.z],
        [shoulder_w, shoulder_y, station.z],
    ]
    for i in range(n_top + 1):
        u = i / n_top
        x = station.halfWidthTop * (1.0 - 2.0 * u)
        arch = math.sin(math.pi * u) * station.crown
        y = station.yTop + arch
        pts.append([x, y, station.z])
    pts.append([-shoulder_w, shoulder_y, station.z])
    pts.append([-belt_w, belt_y, station.z])
    pts.append([-rocker_w, rocker_y, station.z])
    return np.asarray(pts, dtype=np.float64)


def _apply_wheel_arch_to_station(
    st: LoftStation,
    wheel_set: WheelSetPrimitive | None,
) -> LoftStation:
    if wheel_set is None:
        return st
    belt_y = st.yBelt if st.yBelt is not None else (st.yBottom + st.yTop) * 0.52
    y_bot = st.yBottom
    hw_bot = st.halfWidthBottom

    for wz, rad in ((wheel_set.frontZ, wheel_set.frontRadius), (wheel_set.rearZ, wheel_set.rearRadius)):
        yc = wheel_set.yCenter if wheel_set.yCenter is not None else rad
        arch_r = rad * 1.15
        dz = abs(st.z - wz)
        if dz < arch_r:
            arch_top = yc + math.sqrt(max(0.0, arch_r * arch_r - dz * dz)) * 0.85
            y_bot = max(y_bot, min(belt_y - 1.0, arch_top))
            tuck = 1.0 - 0.22 * (1.0 - dz / arch_r)
            hw_bot = min(hw_bot, st.halfWidthBottom * tuck)

    return LoftStation(
        z=st.z,
        halfWidthBottom=hw_bot,
        halfWidthBelt=st.halfWidthBelt,
        halfWidthTop=st.halfWidthTop,
        yBottom=y_bot,
        yBelt=st.yBelt,
        yTop=st.yTop,
        crown=st.crown,
    )


def _compile_loft(
    prim: LoftPrimitive,
    wheel_set: WheelSetPrimitive | None = None,
) -> trimesh.Trimesh:
    subdivs = max(44 if wheel_set is not None else 28, prim.subdivisions)
    radial = max(14, prim.radialSegments)
    carve_wheels = wheel_set if abs(prim.offsetX) < 1e-4 else None
    samples = [_apply_wheel_arch_to_station(s, carve_wheels) for s in _sample_stations(prim.stations, subdivs)]
    rings = [_station_ring(st, radial, creased=prim.creased) for st in samples]
    ring_len = len(rings[0])
    faces: list[list[int]] = []

    for s in range(len(rings) - 1):
        base0 = s * ring_len
        base1 = (s + 1) * ring_len
        for j in range(ring_len):
            jn = (j + 1) % ring_len
            a, b = base0 + j, base0 + jn
            c, d = base1 + jn, base1 + j
            faces.append([a, b, c])
            faces.append([a, c, d])

    all_verts = np.vstack(rings)
    front_center_idx = len(all_verts)
    front_center = rings[0].mean(axis=0)
    rear_center_idx = len(all_verts) + 1
    rear_center = rings[-1].mean(axis=0)
    all_verts = np.vstack([all_verts, front_center, rear_center])

    for j in range(ring_len):
        jn = (j + 1) % ring_len
        faces.append([front_center_idx, jn, j])

    last_base = (len(rings) - 1) * ring_len
    for j in range(ring_len):
        jn = (j + 1) % ring_len
        faces.append([rear_center_idx, last_base + j, last_base + jn])

    mesh = trimesh.Trimesh(vertices=all_verts, faces=np.asarray(faces, dtype=np.int64), process=True)
    mesh = _ensure_outward_winding(mesh)
    if abs(prim.offsetX) > 1e-6 or prim.mirrorX:
        return _apply_offset_and_mirror(mesh, (prim.offsetX, 0.0, 0.0), prim.mirrorX)
    return mesh


def _make_wheel_lip_ring(radius_outer: float, radius_inner: float, width: float, sections: int = 28) -> trimesh.Trimesh:
    """Create a hollow X-aligned alloy wheel lip ring enclosing dark spokes/drum."""
    hx = width * 0.5
    verts: list[list[float]] = []
    for x in (-hx, hx):
        for r in (radius_outer, radius_inner):
            for i in range(sections):
                a = (2.0 * math.pi * i) / sections
                verts.append([x, math.cos(a) * r, math.sin(a) * r])

    faces: list[list[int]] = []
    o_neg, i_neg = 0, sections
    o_pos, i_pos = 2 * sections, 3 * sections
    for k in range(sections):
        kn = (k + 1) % sections
        # Outer cylindrical surface & inner cylindrical wall
        faces.extend([[o_neg + k, o_pos + k, o_pos + kn], [o_neg + k, o_pos + kn, o_neg + kn]])
        faces.extend([[i_neg + k, i_neg + kn, i_pos + kn], [i_neg + k, i_pos + kn, i_pos + k]])
        # Side faces (-X and +X rings)
        faces.extend([[o_neg + k, o_neg + kn, i_neg + kn], [o_neg + k, i_neg + kn, i_neg + k]])
        faces.extend([[o_pos + k, i_pos + kn, o_pos + kn], [o_pos + k, i_pos + k, i_pos + kn]])
    mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64), process=True)
    return _ensure_outward_winding(mesh)


def _revolve_profile_y(profile_ry: list[tuple[float, float]], sections: int = 28) -> trimesh.Trimesh:
    """Revolve a 2D (radius, axial_y) profile around the Y axis into a closed mesh."""
    pts = [(max(0.0, float(r)), float(y)) for r, y in profile_ry]
    n = len(pts)
    verts: list[list[float]] = []
    for r, y in pts:
        for i in range(sections):
            a = (2.0 * math.pi * i) / sections
            verts.append([math.cos(a) * r, y, math.sin(a) * r])

    faces: list[list[int]] = []
    for row in range(n - 1):
        b0 = row * sections
        b1 = (row + 1) * sections
        for i in range(sections):
            inext = (i + 1) % sections
            faces.append([b0 + i, b1 + inext, b0 + inext])
            faces.append([b0 + i, b1 + i, b1 + inext])

    if pts[0][0] > 1e-4:
        bot_c = len(verts)
        verts.append([0.0, pts[0][1], 0.0])
        for i in range(sections):
            faces.append([bot_c, i, (i + 1) % sections])
    if pts[-1][0] > 1e-4:
        top_c = len(verts)
        verts.append([0.0, pts[-1][1], 0.0])
        top_row = (n - 1) * sections
        for i in range(sections):
            faces.append([top_c, top_row + (i + 1) % sections, top_row + i])

    mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64), process=True)
    return _ensure_outward_winding(mesh)


def _build_single_wheel(
    radius: float,
    width: float,
    spoke_count: int,
    has_lip_stripe: bool = False,
) -> tuple[trimesh.Trimesh, trimesh.Trimesh, trimesh.Trimesh | None]:
    tire_parts: list[trimesh.Trimesh] = []
    rim_parts: list[trimesh.Trimesh] = []
    rot_x = trimesh.transformations.rotation_matrix(math.pi / 2.0, [0.0, 0.0, 1.0])
    hw = width * 0.48

    # Profiled rubber tire with rounded sidewalls + subtle inner dark barrel
    tire_profile = [
        (radius * 0.68, -hw * 0.92),
        (radius * 0.92, -hw * 0.92),
        (radius, -hw * 0.58),
        (radius, hw * 0.58),
        (radius * 0.92, hw * 0.92),
        (radius * 0.68, hw * 0.92),
    ]
    tire = _revolve_profile_y(tire_profile, sections=36)
    tire.apply_transform(rot_x)
    tire_parts.append(tire)

    # Outer lip ring sits slightly proud of dark barrel so dark gaps show between spokes
    lip_ring = _make_wheel_lip_ring(radius * 0.72, radius * 0.56, width * 0.95, sections=28)
    lip_mesh: trimesh.Trimesh | None = None
    if has_lip_stripe:
        lip_mesh = _make_wheel_lip_ring(radius * 0.74, radius * 0.63, width * 0.98, sections=28)
        rim_parts.append(_make_wheel_lip_ring(radius * 0.63, radius * 0.54, width * 0.95, sections=28))
    else:
        rim_parts.append(lip_ring)

    hub = trimesh.creation.cylinder(radius=radius * 0.24, height=width * 1.01, sections=18)
    hub.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2.0, [0.0, 1.0, 0.0]))
    rim_parts.append(hub)

    spoke_len = radius * 0.58
    for i in range(spoke_count):
        angle = (2.0 * math.pi * i) / spoke_count
        spoke = trimesh.creation.box(extents=[width * 0.95, radius * 0.11, spoke_len])
        spoke.apply_translation([0.0, 0.0, spoke_len * 0.5])
        spoke.apply_transform(trimesh.transformations.rotation_matrix(angle, [1.0, 0.0, 0.0]))
        rim_parts.append(spoke)

    return trimesh.util.concatenate(tire_parts), trimesh.util.concatenate(rim_parts), lip_mesh


def _compile_wheel_set(prim: WheelSetPrimitive) -> tuple[trimesh.Trimesh, trimesh.Trimesh, trimesh.Trimesh | None]:
    tires: list[trimesh.Trimesh] = []
    rims: list[trimesh.Trimesh] = []
    lips: list[trimesh.Trimesh] = []
    f_track = prim.frontTrackHalfWidth if prim.frontTrackHalfWidth is not None else prim.trackHalfWidth
    r_track = prim.rearTrackHalfWidth if prim.rearTrackHalfWidth is not None else prim.trackHalfWidth
    has_lip = bool(prim.rimLipColorHex)

    for side in (-1.0, 1.0):
        front_y = prim.yCenter if prim.yCenter is not None else prim.frontRadius
        rear_y = prim.yCenter if prim.yCenter is not None else prim.rearRadius

        ft, fr, fl = _build_single_wheel(prim.frontRadius, prim.frontWidth, prim.spokeCount, has_lip_stripe=has_lip)
        ft.apply_translation([side * f_track, front_y, prim.frontZ])
        fr.apply_translation([side * f_track, front_y, prim.frontZ])
        tires.append(ft)
        rims.append(fr)
        if fl is not None:
            fl.apply_translation([side * f_track, front_y, prim.frontZ])
            lips.append(fl)

        rt, rr, rl = _build_single_wheel(prim.rearRadius, prim.rearWidth, prim.spokeCount, has_lip_stripe=has_lip)
        rt.apply_translation([side * r_track, rear_y, prim.rearZ])
        rr.apply_translation([side * r_track, rear_y, prim.rearZ])
        tires.append(rt)
        rims.append(rr)
        if rl is not None:
            rl.apply_translation([side * r_track, rear_y, prim.rearZ])
            lips.append(rl)

    return (
        trimesh.util.concatenate(tires),
        trimesh.util.concatenate(rims),
        trimesh.util.concatenate(lips) if lips else None,
    )


def _polygon_area(pts: list[tuple[float, float]]) -> float:
    area = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        area += x1 * y2 - x2 * y1
    return 0.5 * area


def _point_in_tri(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> bool:
    def sign(p1: tuple[float, float], p2: tuple[float, float], p3: tuple[float, float]) -> float:
        return (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])

    d1, d2, d3 = sign(p, a, b), sign(p, b, c), sign(p, c, a)
    has_neg = (d1 < -1e-9) or (d2 < -1e-9) or (d3 < -1e-9)
    has_pos = (d1 > 1e-9) or (d2 > 1e-9) or (d3 > 1e-9)
    return not (has_neg and has_pos)


def _triangulate_ear_clip(pts: list[tuple[float, float]]) -> list[tuple[int, int, int]]:
    ordered = list(pts)
    indices = list(range(len(ordered)))
    if _polygon_area(ordered) < 0:
        indices.reverse()

    tris: list[tuple[int, int, int]] = []
    guard = 0
    while len(indices) > 3 and guard < 500:
        guard += 1
        ear_found = False
        m = len(indices)
        for i in range(m):
            i0 = indices[(i - 1) % m]
            i1 = indices[i]
            i2 = indices[(i + 1) % m]
            a, b, c = ordered[i0], ordered[i1], ordered[i2]
            cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if cross <= 1e-9:
                continue
            if any(_point_in_tri(ordered[j], a, b, c) for j in indices if j not in (i0, i1, i2)):
                continue
            tris.append((i0, i1, i2))
            del indices[i]
            ear_found = True
            break
        if not ear_found:
            break
    if len(indices) == 3:
        tris.append((indices[0], indices[1], indices[2]))
    if not tris:
        for i in range(1, len(ordered) - 1):
            tris.append((0, i, i + 1))
    return tris


def _inset_polygon(pts: list[tuple[float, float]], inset: float) -> list[tuple[float, float]]:
    if inset <= 1e-5:
        return pts
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    out: list[tuple[float, float]] = []
    for u, v in pts:
        du, dv = u - cx, v - cy
        dist = math.hypot(du, dv)
        scale = max(0.25, (dist - inset) / dist) if dist > 1e-5 else 1.0
        out.append((cx + du * scale, cy + dv * scale))
    return out


def _compile_extrude(prim: ExtrudeProfilePrimitive) -> trimesh.Trimesh:
    pts = list(prim.points2d)
    n = len(pts)
    tris = _triangulate_ear_clip(pts)
    half_d = prim.depth / 2.0
    bev = min(prim.bevelSize, half_d * 0.45)

    def to_3d(u: float, v: float, d: float) -> list[float]:
        return [d, v, u] if prim.axis == "x" else [u, v, d]

    if bev > 1e-4:
        inner = _inset_polygon(pts, bev)
        verts = (
            [to_3d(u, v, -half_d) for u, v in inner]
            + [to_3d(u, v, -half_d + bev) for u, v in pts]
            + [to_3d(u, v, half_d - bev) for u, v in pts]
            + [to_3d(u, v, half_d) for u, v in inner]
        )
        faces: list[list[int]] = []
        for a, b, c in tris:
            faces.append([a, c, b])
            faces.append([3 * n + a, 3 * n + b, 3 * n + c])
        for ring_idx in range(3):
            b0 = ring_idx * n
            b1 = (ring_idx + 1) * n
            for i in range(n):
                j = (i + 1) % n
                faces.append([b0 + i, b0 + j, b1 + j])
                faces.append([b0 + i, b1 + j, b1 + i])
    else:
        verts = [to_3d(u, v, -half_d) for u, v in pts] + [to_3d(u, v, half_d) for u, v in pts]
        faces = []
        for a, b, c in tris:
            faces.append([a, c, b])
            faces.append([n + a, n + b, n + c])
        for i in range(n):
            j = (i + 1) % n
            faces.append([i, j, n + j])
            faces.append([i, n + j, n + i])

    mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64), process=True)
    rx, ry, rz = [math.radians(a) for a in prim.rotationDeg]
    if abs(rx) + abs(ry) + abs(rz) > 1e-6:
        mesh.apply_transform(trimesh.transformations.euler_matrix(rx, ry, rz))
    return _apply_offset_and_mirror(_ensure_outward_winding(mesh), prim.offset, prim.mirrorX)


def _sample_curve_3d(pts: list[tuple[float, float, float]], count: int, closed: bool) -> np.ndarray:
    arr = np.asarray(pts, dtype=np.float64)
    if len(arr) == 2 and not closed:
        ts = np.linspace(0.0, 1.0, count)[:, None]
        return arr[0] + (arr[1] - arr[0]) * ts
    if closed:
        padded = np.vstack([arr[-1], arr, arr[0], arr[1]])
        segs = len(arr)
    else:
        padded = np.vstack([arr[0], arr, arr[-1]])
        segs = len(arr) - 1
    out: list[np.ndarray] = []
    for i in range(count):
        u = (i / (count if closed else max(1, count - 1))) * segs
        idx = min(math.floor(u), segs - 1)
        t = u - idx
        a, b, c, d = padded[idx], padded[idx + 1], padded[idx + 2], padded[idx + 3]
        p = np.array([
            _catmull_rom(a[k], b[k], c[k], d[k], t)
            for k in range(3)
        ], dtype=np.float64)
        out.append(p)
    return np.asarray(out, dtype=np.float64)


def _compile_tube(prim: TubePrimitive) -> trimesh.Trimesh:
    samples = _sample_curve_3d(prim.points3d, prim.tubularSegments, prim.closed)
    n_pts = len(samples)
    rad_seg = prim.radialSegments

    tangents = np.zeros_like(samples)
    for i in range(n_pts):
        p_prev = samples[(i - 1) % n_pts] if prim.closed else samples[max(0, i - 1)]
        p_next = samples[(i + 1) % n_pts] if prim.closed else samples[min(n_pts - 1, i + 1)]
        diff = p_next - p_prev
        norm = np.linalg.norm(diff)
        tangents[i] = diff / norm if norm > 1e-8 else np.array([0.0, 0.0, 1.0])

    # Parallel transport frame prevents torsion flips along coplanar curves
    ref = np.array([0.0, 1.0, 0.0]) if abs(tangents[0][1]) < 0.9 else np.array([1.0, 0.0, 0.0])
    normal = np.cross(tangents[0], ref)
    normal /= max(1e-8, float(np.linalg.norm(normal)))

    rings: list[np.ndarray] = []
    for i in range(n_pts):
        t = tangents[i]
        if i > 0:
            prev_t = tangents[i - 1]
            axis = np.cross(prev_t, t)
            axis_len = float(np.linalg.norm(axis))
            if axis_len > 1e-7:
                dot = float(np.clip(np.dot(prev_t, t), -1.0, 1.0))
                angle = math.acos(dot)
                rot = trimesh.transformations.rotation_matrix(angle, axis / axis_len)[:3, :3]
                normal = rot @ normal
            normal = normal - t * np.dot(normal, t)
            nlen = float(np.linalg.norm(normal))
            if nlen > 1e-8:
                normal /= nlen
        binormal = np.cross(t, normal)
        ring = np.array([
            samples[i] + prim.radius * (math.cos(2 * math.pi * k / rad_seg) * normal + math.sin(2 * math.pi * k / rad_seg) * binormal)
            for k in range(rad_seg)
        ])
        rings.append(ring)

    verts = np.vstack(rings)
    faces: list[list[int]] = []
    limit = n_pts if prim.closed else n_pts - 1
    for i in range(limit):
        b0 = i * rad_seg
        b1 = ((i + 1) % n_pts) * rad_seg
        for k in range(rad_seg):
            kn = (k + 1) % rad_seg
            faces.extend([[b0 + k, b0 + kn, b1 + kn], [b0 + k, b1 + kn, b1 + k]])

    if not prim.closed:
        c0 = len(verts)
        c1 = len(verts) + 1
        verts = np.vstack([verts, samples[0], samples[-1]])
        last_base = (n_pts - 1) * rad_seg
        for k in range(rad_seg):
            kn = (k + 1) % rad_seg
            faces.append([c0, kn, k])
            faces.append([c1, last_base + k, last_base + kn])

    mesh = trimesh.Trimesh(vertices=verts, faces=np.asarray(faces, dtype=np.int64), process=True)
    mesh = _ensure_outward_winding(mesh)
    if prim.mirrorX and any(abs(p[0]) > 1e-4 for p in prim.points3d):
        m2 = mesh.copy()
        m2.apply_scale([-1.0, 1.0, 1.0])
        m2.faces = m2.faces[:, ::-1]
        return trimesh.util.concatenate([mesh, m2])
    return mesh


def _compile_lathe(prim: LathePrimitive) -> trimesh.Trimesh:
    mesh = _revolve_profile_y(prim.profile2d, sections=prim.sections)
    if prim.axis == "x":
        mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2.0, [0.0, 0.0, 1.0]))
    elif prim.axis == "z":
        mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2.0, [1.0, 0.0, 0.0]))
    rx, ry, rz = [math.radians(a) for a in prim.rotationDeg]
    if abs(rx) + abs(ry) + abs(rz) > 1e-6:
        mesh.apply_transform(trimesh.transformations.euler_matrix(rx, ry, rz))
    return _apply_offset_and_mirror(mesh, prim.offset, prim.mirrorX)


def _apply_offset_and_mirror(
    mesh: trimesh.Trimesh,
    offset: tuple[float, float, float],
    mirror_x: bool,
) -> trimesh.Trimesh:
    m1 = mesh.copy()
    m1.apply_translation(offset)
    if not mirror_x or abs(offset[0]) < 1e-6:
        return m1
    m2 = mesh.copy()
    m2.apply_scale([-1.0, 1.0, 1.0])
    m2.faces = m2.faces[:, ::-1]
    m2.apply_translation([-offset[0], offset[1], offset[2]])
    return trimesh.util.concatenate([m1, m2])


def _compile_box(prim: BoxPrimitive, max_x_width: float | None = None) -> trimesh.Trimesh:
    sx, sy, sz = prim.size
    if max_x_width is not None and abs(prim.offset[0]) < 1e-4:
        sx = min(sx, max_x_width)
    mesh = trimesh.creation.box(extents=(sx, sy, sz))
    rx, ry, rz = [math.radians(a) for a in prim.rotationDeg]
    rot = trimesh.transformations.euler_matrix(rx, ry, rz)
    mesh.apply_transform(rot)
    return _apply_offset_and_mirror(mesh, prim.offset, prim.mirrorX)


def _make_frustum(r_bot: float, r_top: float, height: float, sections: int) -> trimesh.Trimesh:
    """Create a closed Z-aligned conical frustum between r_bot (-Z) and r_top (+Z)."""
    hz = height * 0.5
    verts: list[list[float]] = []
    for r, z in ((r_bot, -hz), (r_top, hz)):
        for i in range(sections):
            a = (2.0 * math.pi * i) / sections
            verts.append([math.cos(a) * r, math.sin(a) * r, z])
    bot_c = len(verts)
    verts.append([0.0, 0.0, -hz])
    top_c = len(verts)
    verts.append([0.0, 0.0, hz])
    faces: list[list[int]] = []
    for i in range(sections):
        j = (i + 1) % sections
        faces.extend([[i, sections + i, sections + j], [i, sections + j, j]])
        faces.append([bot_c, j, i])
        faces.append([top_c, sections + i, sections + j])
    mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64), process=True)
    return _ensure_outward_winding(mesh)


def _compile_cylinder(prim: CylinderPrimitive) -> trimesh.Trimesh:
    if prim.radiusTop is not None and abs(prim.radiusTop - prim.radius) > 1e-4:
        mesh = _make_frustum(prim.radius, prim.radiusTop, prim.height, prim.sections)
    else:
        mesh = trimesh.creation.cylinder(radius=prim.radius, height=prim.height, sections=prim.sections)
    if prim.axis == "x":
        mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2.0, [0.0, 1.0, 0.0]))
    elif prim.axis == "y":
        mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2.0, [1.0, 0.0, 0.0]))
    rx, ry, rz = [math.radians(a) for a in prim.rotationDeg]
    if abs(rx) + abs(ry) + abs(rz) > 1e-6:
        mesh.apply_transform(trimesh.transformations.euler_matrix(rx, ry, rz))
    return _apply_offset_and_mirror(mesh, prim.offset, prim.mirrorX)


def _compile_raw_mesh(prim: RawMeshPrimitive) -> trimesh.Trimesh:
    if not prim.vertices or not prim.faces:
        raise StageError("build_mesh", "raw_mesh primitive has empty vertices or faces.")
    verts = np.asarray(prim.vertices, dtype=np.float64)
    faces = np.asarray(prim.faces, dtype=np.int64)
    if not np.isfinite(verts).all():
        raise StageError("build_mesh", "raw_mesh contains non-finite vertex coordinates.")
    if faces.min() < 0 or faces.max() >= len(verts):
        raise StageError("build_mesh", "raw_mesh face indices out of bounds.")
    return trimesh.Trimesh(vertices=verts, faces=faces, process=True)


def _smooth_vertex_normals(
    verts: np.ndarray,
    faces: np.ndarray,
    face_normals: np.ndarray,
) -> np.ndarray:
    vn = np.zeros_like(verts, dtype=np.float64)
    for k in range(3):
        np.add.at(vn, faces[:, k], face_normals)
    norms = np.linalg.norm(vn, axis=1, keepdims=True)
    norms = np.where(norms > 1e-9, norms, 1.0)
    return vn / norms


def _compute_car_atlas_uvs(
    mesh: trimesh.Trimesh,
    smooth_cos_threshold: float = 0.72,
) -> trimesh.Trimesh:
    """Split faces cleanly and project into the 6-zone 1024x1024 car UV atlas:
    - Top    (ny > 0.55):       u in [0.02..0.48], v in [0.685..0.985]
    - +XSide (|nx|>=|nz|, nx>0):u in [0.52..0.98], v in [0.685..0.985]
    - Front  (nz <= 0):         u in [0.02..0.48], v in [0.350..0.650]
    - -XSide (|nx|>=|nz|, nx<0):u in [0.52..0.98], v in [0.350..0.650]
    - Rear   (nz > 0):          u in [0.02..0.48], v in [0.020..0.320]
    - Bottom (ny < -0.55):      u in [0.52..0.98], v in [0.020..0.320]
    """
    verts = mesh.vertices
    faces = mesh.faces
    fn = mesh.face_normals
    bmin, bmax = mesh.bounds
    span = np.maximum(bmax - bmin, 1e-4)

    welded_vn = _smooth_vertex_normals(verts, faces, fn)
    out_verts = np.zeros((len(faces) * 3, 3), dtype=np.float64)
    out_normals = np.zeros((len(faces) * 3, 3), dtype=np.float64)
    out_uvs = np.zeros((len(faces) * 3, 2), dtype=np.float64)
    out_faces = np.arange(len(faces) * 3, dtype=np.int64).reshape(-1, 3)

    for fi, face in enumerate(faces):
        nx, ny, nz = fn[fi]
        f_norm = fn[fi]
        tri = verts[face]
        base = fi * 3
        out_verts[base : base + 3] = tri

        for k in range(3):
            x, y, z = tri[k]
            vn = welded_vn[face[k]]
            dot = float(np.clip(np.dot(vn, f_norm), -1.0, 1.0))
            out_normals[base + k] = vn if dot > smooth_cos_threshold else f_norm

            ux = (x - bmin[0]) / span[0]
            uy = (y - bmin[1]) / span[1]
            uz = (z - bmin[2]) / span[2]

            if ny > 0.55:
                u = 0.02 + ux * 0.46
                v = 0.685 + (1.0 - uz) * 0.30
            elif ny < -0.55:
                u = 0.52 + ux * 0.46
                v = 0.02 + uz * 0.30
            elif abs(nx) >= abs(nz):
                if nx > 0:
                    u = 0.52 + (1.0 - uz) * 0.46
                    v = 0.685 + uy * 0.30
                else:
                    u = 0.52 + uz * 0.46
                    v = 0.35 + uy * 0.30
            elif nz <= 0:
                u = 0.02 + ux * 0.46
                v = 0.35 + uy * 0.30
            else:
                u = 0.02 + (1.0 - ux) * 0.46
                v = 0.02 + uy * 0.30

            out_uvs[base + k] = [u, v]

    textured = trimesh.Trimesh(
        vertices=out_verts,
        faces=out_faces,
        vertex_normals=out_normals,
        process=False,
    )
    textured.visual = trimesh.visual.TextureVisuals(uv=out_uvs)
    return textured


def _extract_wheel_set(spec: DiecastMeshSpec) -> WheelSetPrimitive | None:
    for part in spec.parts:
        for prim in part.primitives:
            if isinstance(prim, WheelSetPrimitive):
                return prim
    return None


def _extract_max_chassis_width(spec: DiecastMeshSpec) -> float | None:
    ws = _extract_wheel_set(spec)
    if ws is None:
        return None
    f_track = ws.frontTrackHalfWidth if ws.frontTrackHalfWidth is not None else ws.trackHalfWidth
    r_track = ws.rearTrackHalfWidth if ws.rearTrackHalfWidth is not None else ws.trackHalfWidth
    inner_half = min(f_track - ws.frontWidth * 0.5, r_track - ws.rearWidth * 0.5) - 0.8
    return max(4.0, inner_half * 2.0)


def _compile_part(
    part: MeshPartSpec,
    max_chassis_width: float | None,
    wheel_set: WheelSetPrimitive | None,
    pbr_maps: GeneratedPbrMaps | None,
    smooth_cos_threshold: float = 0.72,
) -> list[tuple[str, trimesh.Trimesh]]:
    meshes: list[trimesh.Trimesh] = []
    rim_meshes: list[trimesh.Trimesh] = []
    lip_meshes: list[trimesh.Trimesh] = []
    wheel_prim: WheelSetPrimitive | None = None
    is_body = part.name.lower() == "body"
    clamp_w = max_chassis_width if part.name.lower() == "chassis" else None
    for prim in part.primitives:
        if isinstance(prim, LoftPrimitive):
            meshes.append(_compile_loft(prim, wheel_set=wheel_set if is_body else None))
        elif isinstance(prim, WheelSetPrimitive):
            wheel_prim = prim
            tires, rims, lips = _compile_wheel_set(prim)
            meshes.append(tires)
            rim_meshes.append(rims)
            if lips is not None:
                lip_meshes.append(lips)
        elif isinstance(prim, ExtrudeProfilePrimitive):
            meshes.append(_compile_extrude(prim))
        elif isinstance(prim, TubePrimitive):
            meshes.append(_compile_tube(prim))
        elif isinstance(prim, LathePrimitive):
            meshes.append(_compile_lathe(prim))
        elif isinstance(prim, BoxPrimitive):
            meshes.append(_compile_box(prim, max_x_width=clamp_w))
        elif isinstance(prim, CylinderPrimitive):
            meshes.append(_compile_cylinder(prim))
        elif isinstance(prim, RawMeshPrimitive):
            meshes.append(_compile_raw_mesh(prim))

    if not meshes:
        raise StageError("build_mesh", f"Part '{part.name}' compiled to zero meshes.")

    combined = trimesh.util.concatenate(meshes)
    if len(combined.faces) == 0 or not np.isfinite(combined.vertices).all():
        raise StageError("build_mesh", f"Part '{part.name}' produced invalid geometry.")

    if is_body and pbr_maps is not None:
        combined = _compute_car_atlas_uvs(combined, smooth_cos_threshold=smooth_cos_threshold)
        material = PBRMaterial(
            name=part.name,
            baseColorFactor=[255, 255, 255, 255],
            metallicFactor=1.0,
            roughnessFactor=1.0,
            baseColorTexture=pbr_maps.base_color_img,
            metallicRoughnessTexture=pbr_maps.metallic_roughness_img,
            occlusionTexture=pbr_maps.occlusion_img,
            alphaMode="OPAQUE",
        )
        combined.visual = trimesh.visual.TextureVisuals(uv=combined.visual.uv, material=material)
        return [(part.name, combined)]

    if rim_meshes:
        tire_mat = PBRMaterial(
            name=f"{part.name}_tire",
            baseColorFactor=[22, 24, 28, 255],
            metallicFactor=0.05,
            roughnessFactor=0.86,
            alphaMode="OPAQUE",
        )
        combined.visual = trimesh.visual.TextureVisuals(material=tire_mat)

        rim_hex = wheel_prim.rimColorHex if wheel_prim else "#dfe4e9"
        is_dark_rim = int(rim_hex.lstrip("#")[0:2], 16) < 90
        rim_combined = trimesh.util.concatenate(rim_meshes)
        rim_mat = PBRMaterial(
            name=f"{part.name}_rim",
            baseColorFactor=_hex_to_rgba(rim_hex, 1.0),
            metallicFactor=0.45 if is_dark_rim else 0.94,
            roughnessFactor=0.42 if is_dark_rim else 0.16,
            alphaMode="OPAQUE",
        )
        rim_combined.visual = trimesh.visual.TextureVisuals(material=rim_mat)
        out_parts: list[tuple[str, trimesh.Trimesh]] = [(part.name, combined), (f"{part.name}_rim", rim_combined)]
        if lip_meshes and wheel_prim and wheel_prim.rimLipColorHex:
            lip_combined = trimesh.util.concatenate(lip_meshes)
            lip_mat = PBRMaterial(
                name=f"{part.name}_lip",
                baseColorFactor=_hex_to_rgba(wheel_prim.rimLipColorHex, 1.0),
                metallicFactor=0.65,
                roughnessFactor=0.25,
                alphaMode="OPAQUE",
            )
            lip_combined.visual = trimesh.visual.TextureVisuals(material=lip_mat)
            out_parts.append((f"{part.name}_lip", lip_combined))
        return out_parts

    rgba = _hex_to_rgba(part.material.baseColorHex, part.material.opacity)
    eff_metallic = part.material.metallic
    eff_roughness = part.material.roughness
    if part.name.lower() in ("engine", "sunroof"):
        eff_metallic = min(eff_metallic, 0.28)
        eff_roughness = max(eff_roughness, 0.52)
    material = PBRMaterial(
        name=part.name,
        baseColorFactor=rgba,
        metallicFactor=eff_metallic,
        roughnessFactor=eff_roughness,
        alphaMode="BLEND" if part.material.opacity < 0.99 else "OPAQUE",
    )
    combined.visual = trimesh.visual.TextureVisuals(material=material)
    return [(part.name, combined)]


def run_build_mesh(
    spec: DiecastMeshSpec,
    slug: str,
    source_photo_count: int,
    work_dir: Path,
    library_dir: Path,
) -> Manifest:
    """Compile DiecastMeshSpec into a textured, grounded GLB and manifest.json."""
    if not SLUG_RE.match(slug):
        raise InputError(f"Invalid slug '{slug}': must match {SLUG_RE.pattern}")
    if not spec.parts:
        raise StageError("build_mesh", "DiecastMeshSpec has no parts.")

    body_part = next((p for p in spec.parts if p.name.lower() == "body"), spec.parts[0])
    livery = spec.livery or LiverySpec(
        bodyColorHex=body_part.material.baseColorHex,
        paintFinish="metallic" if body_part.material.metallic > 0.65 else "gloss",
    )

    tex_work_dir = work_dir / slug / "textures"
    pbr_maps = generate_car_pbr_textures(
        livery=livery,
        out_dir=tex_work_dir,
        size=1024,
        dims=spec.dimensionsMm,
    )
    is_creased = any(isinstance(p, LoftPrimitive) and p.creased for p in body_part.primitives)
    smooth_threshold = 0.91 if (is_creased or livery.paintFinish == "matte") else 0.72

    wheel_set = _extract_wheel_set(spec)
    max_chassis_width = _extract_max_chassis_width(spec)
    compiled_geoms: list[tuple[str, trimesh.Trimesh]] = []
    manifest_parts: list[PartManifest] = []
    total_faces = 0
    for part in spec.parts:
        sub_geoms = _compile_part(
            part,
            max_chassis_width=max_chassis_width,
            wheel_set=wheel_set,
            pbr_maps=pbr_maps,
            smooth_cos_threshold=smooth_threshold,
        )
        for node_name, mesh in sub_geoms:
            total_faces += len(mesh.faces)
            compiled_geoms.append((node_name, mesh))
        manifest_parts.append(PartManifest(name=part.name, recolorable=part.recolorable))

    if total_faces == 0 or total_faces > MAX_TOTAL_FACES:
        raise StageError(
            "build_mesh",
            f"Compiled face count {total_faces} outside valid range (1..{MAX_TOTAL_FACES}).",
        )

    scene = trimesh.Scene()
    for node_name, mesh in compiled_geoms:
        scene.add_geometry(mesh, node_name=node_name, geom_name=node_name)

    bounds = scene.bounds
    if bounds is None:
        raise StageError("build_mesh", "Scene has no bounding box.")

    cx = float((bounds[0][0] + bounds[1][0]) / 2.0)
    min_y = float(bounds[0][1])
    cz = float((bounds[0][2] + bounds[1][2]) / 2.0)
    for geom in scene.geometry.values():
        geom.apply_translation([-cx, -min_y, -cz])
        geom.apply_scale(0.001)

    scaled_bounds = scene.bounds
    assert scaled_bounds is not None
    extents_mm = (scaled_bounds[1] - scaled_bounds[0]) * 1000.0
    actual_dims = DimensionsMm(
        length=round(float(extents_mm[2]), 2),
        width=round(float(extents_mm[0]), 2),
        height=round(float(extents_mm[1]), 2),
    )

    manifest = Manifest(
        schemaVersion=1,
        slug=slug,
        name=spec.name,
        casting=spec.casting,
        modelNumber=spec.modelNumber,
        dimensionsMm=actual_dims,
        parts=manifest_parts,
        glbPath="model.glb",
        textures=TextureManifest(),
        sourcePhotoCount=source_photo_count,
        createdAt=datetime.now(UTC).isoformat(),
        generator="gemini-api",
    )

    library_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = library_dir / f".tmp-{slug}-{uuid.uuid4().hex[:8]}"
    target_dir = library_dir / slug
    try:
        tmp_dir.mkdir(parents=True, exist_ok=True)
        glb_bytes = scene.export(file_type="glb")
        (tmp_dir / "model.glb").write_bytes(glb_bytes)
        (tmp_dir / "manifest.json").write_text(
            json.dumps(manifest.model_dump(), indent=2),
            encoding="utf-8",
        )
        tex_lib_dir = tmp_dir / "textures"
        tex_lib_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(pbr_maps.base_color_path, tex_lib_dir / "base_color.png")
        shutil.copy2(pbr_maps.metallic_roughness_path, tex_lib_dir / "metallic_roughness.png")
        shutil.copy2(pbr_maps.occlusion_path, tex_lib_dir / "occlusion.png")
        shutil.copy2(pbr_maps.livery_path, tex_lib_dir / "livery.json")
        if target_dir.exists():
            shutil.rmtree(target_dir)
        tmp_dir.rename(target_dir)
    finally:
        if tmp_dir.exists():
            shutil.rmtree(tmp_dir, ignore_errors=True)

    stage_dir = work_dir / slug / "build_mesh"
    stage_dir.mkdir(parents=True, exist_ok=True)
    (stage_dir / "done.json").write_text(
        json.dumps({"faces": total_faces, "manifest": manifest.model_dump()}, indent=2),
        encoding="utf-8",
    )
    return manifest
