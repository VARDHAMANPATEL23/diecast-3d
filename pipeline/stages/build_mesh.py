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
    LiverySpec,
    LoftPrimitive,
    LoftStation,
    Manifest,
    MeshPartSpec,
    PartManifest,
    RawMeshPrimitive,
    TextureManifest,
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


def _station_ring(station: LoftStation, radial_segments: int) -> np.ndarray:
    """Create a sculpted closed multi-beltline ring in (X, Y, Z)."""
    n_top = max(5, radial_segments // 2)
    belt_y = station.yBelt if station.yBelt is not None else (station.yBottom + station.yTop) * 0.52
    belt_w = station.halfWidthBelt if station.halfWidthBelt is not None else max(station.halfWidthBottom, station.halfWidthTop)

    pts: list[list[float]] = [
        [-station.halfWidthBottom, station.yBottom, station.z],
        [station.halfWidthBottom, station.yBottom, station.z],
        [belt_w, belt_y, station.z],
    ]
    for i in range(n_top + 1):
        u = i / n_top  # 0 = right roof shoulder, 1 = left roof shoulder
        x = station.halfWidthTop * (1.0 - 2.0 * u)
        arch = math.sin(math.pi * u) * station.crown
        y = station.yTop + arch
        pts.append([x, y, station.z])
    pts.append([-belt_w, belt_y, station.z])
    return np.asarray(pts, dtype=np.float64)


def _compile_loft(prim: LoftPrimitive) -> trimesh.Trimesh:
    subdivs = max(28, prim.subdivisions)
    radial = max(12, prim.radialSegments)
    samples = _sample_stations(prim.stations, subdivs)
    rings = [_station_ring(st, radial) for st in samples]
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
    return _ensure_outward_winding(mesh)


def _build_single_wheel(radius: float, width: float, spoke_count: int) -> trimesh.Trimesh:
    parts: list[trimesh.Trimesh] = []
    rot_x = trimesh.transformations.rotation_matrix(math.pi / 2.0, [0.0, 1.0, 0.0])

    # Main tire cylinder + inner wheel rim flange
    tire = trimesh.creation.cylinder(radius=radius, height=width, sections=32)
    tire.apply_transform(rot_x)
    parts.append(tire)

    rim = trimesh.creation.cylinder(radius=radius * 0.68, height=width * 0.94, sections=24)
    rim.apply_transform(rot_x)
    parts.append(rim)

    hub = trimesh.creation.cylinder(radius=radius * 0.28, height=width * 0.98, sections=16)
    hub.apply_transform(rot_x)
    parts.append(hub)

    # Recessed flush spokes — never protrude past tire width
    spoke_len = radius * 0.56
    for i in range(spoke_count):
        angle = (2.0 * math.pi * i) / spoke_count
        spoke = trimesh.creation.box(extents=[width * 0.86, radius * 0.12, spoke_len])
        spoke.apply_translation([0.0, 0.0, spoke_len * 0.5])
        spoke.apply_transform(trimesh.transformations.rotation_matrix(angle, [1.0, 0.0, 0.0]))
        parts.append(spoke)

    return trimesh.util.concatenate(parts)


def _compile_wheel_set(prim: WheelSetPrimitive) -> trimesh.Trimesh:
    meshes: list[trimesh.Trimesh] = []
    for side in (-1.0, 1.0):
        front_y = prim.yCenter if prim.yCenter is not None else prim.frontRadius
        rear_y = prim.yCenter if prim.yCenter is not None else prim.rearRadius

        fw = _build_single_wheel(prim.frontRadius, prim.frontWidth, prim.spokeCount)
        fw.apply_translation([side * prim.trackHalfWidth, front_y, prim.frontZ])
        meshes.append(fw)

        rw = _build_single_wheel(prim.rearRadius, prim.rearWidth, prim.spokeCount)
        rw.apply_translation([side * prim.trackHalfWidth, rear_y, prim.rearZ])
        meshes.append(rw)

    return trimesh.util.concatenate(meshes)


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


def _compile_extrude(prim: ExtrudeProfilePrimitive) -> trimesh.Trimesh:
    pts = list(prim.points2d)
    n = len(pts)
    tris = _triangulate_ear_clip(pts)
    half_d = prim.depth / 2.0

    verts: list[list[float]] = []
    for u, v in pts:
        if prim.axis == "x":
            verts.append([-half_d, v, u])
        else:
            verts.append([u, v, -half_d])
    for u, v in pts:
        if prim.axis == "x":
            verts.append([half_d, v, u])
        else:
            verts.append([u, v, half_d])

    faces: list[list[int]] = []
    for a, b, c in tris:
        faces.append([a, c, b])
        faces.append([n + a, n + b, n + c])
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, n + j])
        faces.append([i, n + j, n + i])

    mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64), process=True)
    return _apply_offset_and_mirror(_ensure_outward_winding(mesh), prim.offset, prim.mirrorX)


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


def _compile_cylinder(prim: CylinderPrimitive) -> trimesh.Trimesh:
    mesh = trimesh.creation.cylinder(radius=prim.radius, height=prim.height, sections=prim.sections)
    if prim.axis == "x":
        mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2.0, [0.0, 1.0, 0.0]))
    elif prim.axis == "y":
        mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2.0, [1.0, 0.0, 0.0]))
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


def _compute_car_atlas_uvs(mesh: trimesh.Trimesh) -> trimesh.Trimesh:
    """Split faces cleanly and project into a 4-quadrant car UV atlas:
    - Top (ny > 0.55):       u in [0.02..0.48], v in [0.52..0.98] (PIL top row -> GLTF top-left)
    - Side (|nx| >= |nz|):   u in [0.52..0.98], v in [0.52..0.98]
    - Front (nz <= -0.55):   u in [0.02..0.48], v in [0.02..0.48]
    - Rear (nz > 0.55):      u in [0.52..0.98], v in [0.02..0.48]
    """
    verts = mesh.vertices
    faces = mesh.faces
    fn = mesh.face_normals
    bmin, bmax = mesh.bounds
    span = np.maximum(bmax - bmin, 1e-4)

    # Compute crease-aware smooth normals on the welded mesh before splitting for UV seams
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
            out_normals[base + k] = vn if dot > 0.72 else f_norm

            ux = (x - bmin[0]) / span[0]
            uy = (y - bmin[1]) / span[1]
            uz = (z - bmin[2]) / span[2]

            if ny > 0.55:
                u = 0.02 + ux * 0.46
                v = 0.52 + (1.0 - uz) * 0.46
            elif abs(nx) >= abs(nz):
                # Mirror longitudinal U on +X vs -X side so decals read left-to-right on both flanks
                side_u = (1.0 - uz) if nx > 0 else uz
                u = 0.52 + side_u * 0.46
                v = 0.52 + uy * 0.46
            elif nz <= 0:
                u = 0.02 + ux * 0.46
                v = 0.02 + uy * 0.46
            else:
                u = 0.52 + (1.0 - ux) * 0.46
                v = 0.02 + uy * 0.46

            out_uvs[base + k] = [u, v]

    textured = trimesh.Trimesh(
        vertices=out_verts,
        faces=out_faces,
        vertex_normals=out_normals,
        process=False,
    )
    textured.visual = trimesh.visual.TextureVisuals(uv=out_uvs)
    return textured


def _extract_max_chassis_width(spec: DiecastMeshSpec) -> float | None:
    for part in spec.parts:
        for prim in part.primitives:
            if isinstance(prim, WheelSetPrimitive):
                inner_half = prim.trackHalfWidth - max(prim.frontWidth, prim.rearWidth) * 0.5 - 0.8
                return max(4.0, inner_half * 2.0)
    return None


def _compile_part(
    part: MeshPartSpec,
    max_chassis_width: float | None,
    pbr_maps: GeneratedPbrMaps | None,
) -> trimesh.Trimesh:
    meshes: list[trimesh.Trimesh] = []
    clamp_w = max_chassis_width if part.name.lower() == "chassis" else None
    for prim in part.primitives:
        if isinstance(prim, LoftPrimitive):
            meshes.append(_compile_loft(prim))
        elif isinstance(prim, WheelSetPrimitive):
            meshes.append(_compile_wheel_set(prim))
        elif isinstance(prim, ExtrudeProfilePrimitive):
            meshes.append(_compile_extrude(prim))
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

    if part.name.lower() == "body" and pbr_maps is not None:
        combined = _compute_car_atlas_uvs(combined)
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
        return combined

    rgba = _hex_to_rgba(part.material.baseColorHex, part.material.opacity)
    material = PBRMaterial(
        name=part.name,
        baseColorFactor=rgba,
        metallicFactor=part.material.metallic,
        roughnessFactor=part.material.roughness,
        alphaMode="BLEND" if part.material.opacity < 0.99 else "OPAQUE",
    )
    combined.visual = trimesh.visual.TextureVisuals(material=material)
    return combined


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
    pbr_maps = generate_car_pbr_textures(livery=livery, out_dir=tex_work_dir, size=1024)

    max_chassis_width = _extract_max_chassis_width(spec)
    part_meshes: list[tuple[MeshPartSpec, trimesh.Trimesh]] = []
    total_faces = 0
    for part in spec.parts:
        mesh = _compile_part(part, max_chassis_width=max_chassis_width, pbr_maps=pbr_maps)
        total_faces += len(mesh.faces)
        part_meshes.append((part, mesh))

    if total_faces == 0 or total_faces > MAX_TOTAL_FACES:
        raise StageError(
            "build_mesh",
            f"Compiled face count {total_faces} outside valid range (1..{MAX_TOTAL_FACES}).",
        )

    scene = trimesh.Scene()
    for part, mesh in part_meshes:
        scene.add_geometry(mesh, node_name=part.name, geom_name=part.name)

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
        parts=[PartManifest(name=p.name, recolorable=p.recolorable) for p, _ in part_meshes],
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
