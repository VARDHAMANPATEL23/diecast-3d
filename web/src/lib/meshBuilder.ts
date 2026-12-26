import type { CarManifest } from "@/lib/library";

export interface MeshMaterialSpec {
  baseColorHex: string;
  metallic?: number;
  roughness?: number;
  opacity?: number;
}

export interface LoftStation {
  z: number;
  halfWidthBottom: number;
  halfWidthBelt?: number | null;
  halfWidthTop: number;
  yBottom: number;
  yBelt?: number | null;
  yTop: number;
  crown?: number;
}

export type PrimitiveSpec =
  | {
      kind: "loft";
      stations: LoftStation[];
      subdivisions?: number;
      radialSegments?: number;
      offsetX?: number;
      mirrorX?: boolean;
      creased?: boolean;
    }
  | {
      kind: "wheel_set";
      frontZ: number;
      rearZ: number;
      trackHalfWidth: number;
      frontTrackHalfWidth?: number | null;
      rearTrackHalfWidth?: number | null;
      frontRadius: number;
      rearRadius: number;
      frontWidth: number;
      rearWidth: number;
      yCenter?: number | null;
      spokeCount?: number;
      rimColorHex?: string;
      rimLipColorHex?: string | null;
    }
  | {
      kind: "extrude";
      axis?: "x" | "z";
      points2d: Array<[number, number]>;
      depth: number;
      offset?: [number, number, number];
      mirrorX?: boolean;
    }
  | {
      kind: "box";
      size: [number, number, number];
      offset?: [number, number, number];
      rotationDeg?: [number, number, number];
      mirrorX?: boolean;
    }
  | {
      kind: "cylinder";
      radius: number;
      radiusTop?: number | null;
      height: number;
      axis?: "x" | "y" | "z";
      offset?: [number, number, number];
      rotationDeg?: [number, number, number];
      sections?: number;
      mirrorX?: boolean;
    }
  | {
      kind: "raw_mesh";
      vertices: Array<[number, number, number]>;
      faces: Array<[number, number, number]>;
    };

export interface MeshPartSpec {
  name: string;
  recolorable: boolean;
  material: MeshMaterialSpec;
  primitives: PrimitiveSpec[];
}

export interface DiecastMeshSpec {
  name: string;
  casting: string;
  modelNumber: string;
  dimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
  parts: MeshPartSpec[];
}

interface RawGeometry {
  positions: number[];
  indices: number[];
}

function appendGeometry(target: RawGeometry, src: RawGeometry): void {
  const offset = target.positions.length / 3;
  for (let i = 0; i < src.positions.length; i++) {
    target.positions.push(src.positions[i]);
  }
  for (let i = 0; i < src.indices.length; i++) {
    target.indices.push(src.indices[i] + offset);
  }
}

function transformPositions(
  positions: number[],
  fn: (x: number, y: number, z: number) => [number, number, number],
): number[] {
  const out = new Array<number>(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const [nx, ny, nz] = fn(positions[i], positions[i + 1], positions[i + 2]);
    out[i] = nx;
    out[i + 1] = ny;
    out[i + 2] = nz;
  }
  return out;
}

function flipWinding(indices: number[]): number[] {
  const out = new Array<number>(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    out[i] = indices[i];
    out[i + 1] = indices[i + 2];
    out[i + 2] = indices[i + 1];
  }
  return out;
}

function applyOffsetAndMirror(
  geom: RawGeometry,
  offset: [number, number, number] = [0, 0, 0],
  mirrorX = false,
): RawGeometry {
  const [ox, oy, oz] = offset;
  const primary: RawGeometry = {
    positions: transformPositions(geom.positions, (x, y, z) => [x + ox, y + oy, z + oz]),
    indices: [...geom.indices],
  };
  if (!mirrorX || Math.abs(ox) < 1e-6) {
    return primary;
  }
  const mirrored: RawGeometry = {
    positions: transformPositions(geom.positions, (x, y, z) => [-x - ox, y + oy, z + oz]),
    indices: flipWinding(geom.indices),
  };
  appendGeometry(primary, mirrored);
  return primary;
}

function compileBox(
  size: [number, number, number],
  offset: [number, number, number] = [0, 0, 0],
  rotationDeg: [number, number, number] = [0, 0, 0],
  mirrorX = false,
): RawGeometry {
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const corners: Array<[number, number, number]> = [
    [-hx, -hy, -hz],
    [hx, -hy, -hz],
    [hx, hy, -hz],
    [-hx, hy, -hz],
    [-hx, -hy, hz],
    [hx, -hy, hz],
    [hx, hy, hz],
    [-hx, hy, hz],
  ];
  const [rx, ry, rz] = rotationDeg.map((d) => (d * Math.PI) / 180);
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  const positions: number[] = [];
  for (const [px, py, pz] of corners) {
    const y1 = py * cx - pz * sx;
    const z1 = py * sx + pz * cx;
    const x2 = px * cy + z1 * sy;
    const z2 = -px * sy + z1 * cy;
    const x3 = x2 * cz - y1 * sz;
    const y3 = x2 * sz + y1 * cz;
    positions.push(x3, y3, z2);
  }
  // Outward CCW faces
  const indices = [
    0, 2, 1, 0, 3, 2, // -Z
    4, 5, 6, 4, 6, 7, // +Z
    0, 1, 5, 0, 5, 4, // -Y
    3, 7, 6, 3, 6, 2, // +Y
    0, 4, 7, 0, 7, 3, // -X
    1, 2, 6, 1, 6, 5, // +X
  ];
  return applyOffsetAndMirror({ positions, indices }, offset, mirrorX);
}

function rotatePositions(positions: number[], rotationDeg: [number, number, number]): number[] {
  const [rx, ry, rz] = rotationDeg.map((d) => (d * Math.PI) / 180);
  if (Math.abs(rx) + Math.abs(ry) + Math.abs(rz) < 1e-6) return positions;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  return transformPositions(positions, (px, py, pz) => {
    const y1 = py * cx - pz * sx;
    const z1 = py * sx + pz * cx;
    const x2 = px * cy + z1 * sy;
    const z2 = -px * sy + z1 * cy;
    const x3 = x2 * cz - y1 * sz;
    const y3 = x2 * sz + y1 * cz;
    return [x3, y3, z2];
  });
}

function compileCylinder(
  radius: number,
  height: number,
  axis: "x" | "y" | "z" = "y",
  sections = 20,
  offset: [number, number, number] = [0, 0, 0],
  rotationDeg: [number, number, number] = [0, 0, 0],
  mirrorX = false,
  radiusTop: number | null = null,
): RawGeometry {
  const half = height / 2;
  const rTop = radiusTop ?? radius;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < sections; i++) {
    const a = (2 * Math.PI * i) / sections;
    positions.push(Math.cos(a) * radius, -half, Math.sin(a) * radius);
  }
  for (let i = 0; i < sections; i++) {
    const a = (2 * Math.PI * i) / sections;
    positions.push(Math.cos(a) * rTop, half, Math.sin(a) * rTop);
  }
  const botCenter = sections * 2;
  const topCenter = sections * 2 + 1;
  positions.push(0, -half, 0, 0, half, 0);

  for (let i = 0; i < sections; i++) {
    const j = (i + 1) % sections;
    indices.push(i, j, sections + j, i, sections + j, sections + i);
    indices.push(botCenter, j, i);
    indices.push(topCenter, sections + i, sections + j);
  }

  let rotated = positions;
  if (axis === "x") {
    rotated = transformPositions(positions, (x, y, z) => [y, x, -z]);
  } else if (axis === "z") {
    rotated = transformPositions(positions, (x, y, z) => [x, -z, y]);
  }
  rotated = rotatePositions(rotated, rotationDeg);
  return applyOffsetAndMirror({ positions: rotated, indices }, offset, mirrorX);
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

type WheelSetSpec = Extract<PrimitiveSpec, { kind: "wheel_set" }>;

function normStation(st: LoftStation): Required<Omit<LoftStation, "halfWidthBelt" | "yBelt">> & { halfWidthBelt: number; yBelt: number } {
  const yBelt = st.yBelt ?? (st.yBottom + st.yTop) * 0.52;
  const halfWidthBelt = st.halfWidthBelt ?? Math.max(st.halfWidthBottom, st.halfWidthTop) * 1.03;
  return {
    z: st.z,
    halfWidthBottom: st.halfWidthBottom,
    halfWidthBelt,
    halfWidthTop: st.halfWidthTop,
    yBottom: st.yBottom,
    yBelt,
    yTop: st.yTop,
    crown: st.crown ?? 0,
  };
}

function applyWheelArch(
  st: ReturnType<typeof normStation>,
  wheelSet: WheelSetSpec | null,
): ReturnType<typeof normStation> {
  if (!wheelSet) return st;
  let yBot = st.yBottom;
  let hwBot = st.halfWidthBottom;
  for (const [wz, rad] of [
    [wheelSet.frontZ, wheelSet.frontRadius],
    [wheelSet.rearZ, wheelSet.rearRadius],
  ] as const) {
    const yc = wheelSet.yCenter ?? rad;
    const archR = rad * 1.15;
    const dz = Math.abs(st.z - wz);
    if (dz < archR) {
      const archTop = yc + Math.sqrt(Math.max(0, archR * archR - dz * dz)) * 0.85;
      yBot = Math.max(yBot, Math.min(st.yBelt - 1.0, archTop));
      const tuck = 1.0 - 0.22 * (1.0 - dz / archR);
      hwBot = Math.min(hwBot, st.halfWidthBottom * tuck);
    }
  }
  return { ...st, yBottom: yBot, halfWidthBottom: hwBot };
}

function compileLoft(
  stations: LoftStation[],
  subdivisions = 36,
  radialSegments = 16,
  wheelSet: WheelSetSpec | null = null,
  offsetX = 0,
  mirrorX = false,
): RawGeometry {
  const ordered = [...stations].map(normStation).sort((a, b) => a.z - b.z);
  const effectiveSubdivs = Math.max(wheelSet ? 44 : 28, subdivisions);
  const samples: Array<ReturnType<typeof normStation>> = [];
  if (ordered.length === 2) {
    const [s0, s1] = ordered;
    for (let i = 0; i < effectiveSubdivs; i++) {
      const t = i / Math.max(1, effectiveSubdivs - 1);
      samples.push({
        z: s0.z + (s1.z - s0.z) * t,
        halfWidthBottom: s0.halfWidthBottom + (s1.halfWidthBottom - s0.halfWidthBottom) * t,
        halfWidthBelt: s0.halfWidthBelt + (s1.halfWidthBelt - s0.halfWidthBelt) * t,
        halfWidthTop: s0.halfWidthTop + (s1.halfWidthTop - s0.halfWidthTop) * t,
        yBottom: s0.yBottom + (s1.yBottom - s0.yBottom) * t,
        yBelt: s0.yBelt + (s1.yBelt - s0.yBelt) * t,
        yTop: s0.yTop + (s1.yTop - s0.yTop) * t,
        crown: s0.crown + (s1.crown - s0.crown) * t,
      });
    }
  } else {
    const padded = [ordered[0], ...ordered, ordered[ordered.length - 1]];
    const segs = ordered.length - 1;
    for (let i = 0; i < effectiveSubdivs; i++) {
      const u = (i / Math.max(1, effectiveSubdivs - 1)) * segs;
      const idx = Math.min(Math.floor(u), segs - 1);
      const t = u - idx;
      const a = padded[idx], b = padded[idx + 1], c = padded[idx + 2], d = padded[idx + 3];
      samples.push({
        z: catmullRom(a.z, b.z, c.z, d.z, t),
        halfWidthBottom: Math.max(0.2, catmullRom(a.halfWidthBottom, b.halfWidthBottom, c.halfWidthBottom, d.halfWidthBottom, t)),
        halfWidthBelt: Math.max(0.2, catmullRom(a.halfWidthBelt, b.halfWidthBelt, c.halfWidthBelt, d.halfWidthBelt, t)),
        halfWidthTop: Math.max(0.2, catmullRom(a.halfWidthTop, b.halfWidthTop, c.halfWidthTop, d.halfWidthTop, t)),
        yBottom: catmullRom(a.yBottom, b.yBottom, c.yBottom, d.yBottom, t),
        yBelt: catmullRom(a.yBelt, b.yBelt, c.yBelt, d.yBelt, t),
        yTop: catmullRom(a.yTop, b.yTop, c.yTop, d.yTop, t),
        crown: catmullRom(a.crown, b.crown, c.crown, d.crown, t),
      });
    }
  }

  const carved = samples.map((st) => applyWheelArch(st, Math.abs(offsetX) < 1e-4 ? wheelSet : null));
  const nTop = Math.max(6, Math.floor(radialSegments / 2));
  const ringLen = 8 + (nTop + 1);
  const positions: number[] = [];
  const indices: number[] = [];

  for (const st of carved) {
    const rockerY = st.yBottom + (st.yBelt - st.yBottom) * 0.48;
    const rockerW = st.halfWidthBottom + (st.halfWidthBelt - st.halfWidthBottom) * 0.72;
    const shoulderY = st.yBelt + (st.yTop - st.yBelt) * 0.62;
    const shoulderW = st.halfWidthBelt + (st.halfWidthTop - st.halfWidthBelt) * 0.48;
    positions.push(-st.halfWidthBottom, st.yBottom, st.z);
    positions.push(st.halfWidthBottom, st.yBottom, st.z);
    positions.push(rockerW, rockerY, st.z);
    positions.push(st.halfWidthBelt, st.yBelt, st.z);
    positions.push(shoulderW, shoulderY, st.z);
    for (let i = 0; i <= nTop; i++) {
      const u = i / nTop;
      const x = st.halfWidthTop * (1 - 2 * u);
      const y = st.yTop + Math.sin(Math.PI * u) * st.crown;
      positions.push(x, y, st.z);
    }
    positions.push(-shoulderW, shoulderY, st.z);
    positions.push(-st.halfWidthBelt, st.yBelt, st.z);
    positions.push(-rockerW, rockerY, st.z);
  }

  for (let s = 0; s < carved.length - 1; s++) {
    const b0 = s * ringLen;
    const b1 = (s + 1) * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      indices.push(b0 + j, b0 + jn, b1 + jn, b0 + j, b1 + jn, b1 + j);
    }
  }

  const frontCenterIdx = positions.length / 3;
  let fcx = 0, fcy = 0, fcz = 0;
  for (let j = 0; j < ringLen; j++) {
    fcx += positions[j * 3];
    fcy += positions[j * 3 + 1];
    fcz += positions[j * 3 + 2];
  }
  positions.push(fcx / ringLen, fcy / ringLen, fcz / ringLen);

  const lastBase = (carved.length - 1) * ringLen;
  const rearCenterIdx = positions.length / 3;
  let rcx = 0, rcy = 0, rcz = 0;
  for (let j = 0; j < ringLen; j++) {
    rcx += positions[(lastBase + j) * 3];
    rcy += positions[(lastBase + j) * 3 + 1];
    rcz += positions[(lastBase + j) * 3 + 2];
  }
  positions.push(rcx / ringLen, rcy / ringLen, rcz / ringLen);

  for (let j = 0; j < ringLen; j++) {
    const jn = (j + 1) % ringLen;
    indices.push(frontCenterIdx, jn, j);
    indices.push(rearCenterIdx, lastBase + j, lastBase + jn);
  }
  const loftGeom = { positions, indices };
  return Math.abs(offsetX) > 1e-6 || mirrorX ? applyOffsetAndMirror(loftGeom, [offsetX, 0, 0], mirrorX) : loftGeom;
}

function compileWheelSet(prim: WheelSetSpec): { tires: RawGeometry; rims: RawGeometry; lips: RawGeometry } {
  const tires: RawGeometry = { positions: [], indices: [] };
  const rims: RawGeometry = { positions: [], indices: [] };
  const lips: RawGeometry = { positions: [], indices: [] };
  const spokes = prim.spokeCount ?? 5;
  const fTrack = prim.frontTrackHalfWidth ?? prim.trackHalfWidth;
  const rTrack = prim.rearTrackHalfWidth ?? prim.trackHalfWidth;
  const hasLip = Boolean(prim.rimLipColorHex);
  const buildWheel = (radius: number, width: number, cx: number, cy: number, cz: number) => {
    appendGeometry(tires, compileCylinder(radius, width * 0.9, "x", 28, [cx, cy, cz]));
    if (hasLip) {
      appendGeometry(lips, compileCylinder(radius * 0.72, width * 0.97, "x", 24, [cx, cy, cz]));
      appendGeometry(rims, compileCylinder(radius * 0.62, width * 0.95, "x", 24, [cx, cy, cz]));
    } else {
      appendGeometry(rims, compileCylinder(radius * 0.68, width * 0.94, "x", 24, [cx, cy, cz]));
    }
    appendGeometry(rims, compileCylinder(radius * 0.25, width * 0.99, "x", 16, [cx, cy, cz]));
    for (let i = 0; i < spokes; i++) {
      const deg = (360 * i) / spokes;
      appendGeometry(
        rims,
        compileBox([width * 0.96, radius * 0.11, radius * 0.58], [cx, cy, cz], [deg, 0, 0]),
      );
    }
  };
  for (const side of [-1, 1]) {
    const fy = prim.yCenter ?? prim.frontRadius;
    const ry = prim.yCenter ?? prim.rearRadius;
    buildWheel(prim.frontRadius, prim.frontWidth, side * fTrack, fy, prim.frontZ);
    buildWheel(prim.rearRadius, prim.rearWidth, side * rTrack, ry, prim.rearZ);
  }
  return { tires, rims, lips };
}

function compileExtrude(prim: Extract<PrimitiveSpec, { kind: "extrude" }>): RawGeometry {
  const pts = prim.points2d;
  const n = pts.length;
  const halfD = prim.depth / 2;
  const axis = prim.axis ?? "x";
  const positions: number[] = [];
  for (const [u, v] of pts) {
    if (axis === "x") positions.push(-halfD, v, u);
    else positions.push(u, v, -halfD);
  }
  for (const [u, v] of pts) {
    if (axis === "x") positions.push(halfD, v, u);
    else positions.push(u, v, halfD);
  }
  const indices: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    indices.push(0, i + 1, i);
    indices.push(n, n + i, n + i + 1);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, j, n + j, i, n + j, n + i);
  }
  return applyOffsetAndMirror({ positions, indices }, prim.offset ?? [0, 0, 0], prim.mirrorX ?? false);
}

function explodeFlatNormals(geom: RawGeometry): {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
} {
  const triCount = geom.indices.length / 3;
  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const indices = new Uint32Array(triCount * 3);

  for (let t = 0; t < triCount; t++) {
    const i0 = geom.indices[t * 3];
    const i1 = geom.indices[t * 3 + 1];
    const i2 = geom.indices[t * 3 + 2];

    const ax = geom.positions[i0 * 3], ay = geom.positions[i0 * 3 + 1], az = geom.positions[i0 * 3 + 2];
    const bx = geom.positions[i1 * 3], by = geom.positions[i1 * 3 + 1], bz = geom.positions[i1 * 3 + 2];
    const cx = geom.positions[i2 * 3], cy = geom.positions[i2 * 3 + 1], cz = geom.positions[i2 * 3 + 2];

    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const base = t * 9;
    positions[base] = ax; positions[base + 1] = ay; positions[base + 2] = az;
    positions[base + 3] = bx; positions[base + 4] = by; positions[base + 5] = bz;
    positions[base + 6] = cx; positions[base + 7] = cy; positions[base + 8] = cz;

    for (let k = 0; k < 3; k++) {
      normals[base + k * 3] = nx;
      normals[base + k * 3 + 1] = ny;
      normals[base + k * 3 + 2] = nz;
      indices[t * 3 + k] = t * 3 + k;
    }
  }
  return { positions, normals, indices };
}

function hexToRgbaFactor(hex: string, opacity = 1.0): [number, number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.2,
    Number.isFinite(g) ? g : 0.2,
    Number.isFinite(b) ? b : 0.2,
    Math.max(0.05, Math.min(1, opacity)),
  ];
}

export function buildGlbFromMeshSpec(
  spec: DiecastMeshSpec,
  slug: string,
  sourcePhotoCount = 0,
): { glb: Uint8Array; manifest: CarManifest } {
  if (!spec.parts || spec.parts.length === 0) {
    throw new Error("DiecastMeshSpec has no parts.");
  }

  const wheelSet =
    spec.parts.flatMap((p) => p.primitives).find((pr): pr is WheelSetSpec => pr.kind === "wheel_set") ?? null;

  const rawParts: Array<{ nodeName: string; recolorable: boolean; material: MeshMaterialSpec; geom: RawGeometry }> = [];
  const manifestParts: Array<{ name: string; recolorable: boolean }> = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const part of spec.parts) {
    const geom: RawGeometry = { positions: [], indices: [] };
    const rimGeom: RawGeometry = { positions: [], indices: [] };
    const lipGeom: RawGeometry = { positions: [], indices: [] };
    let wheelSpec: WheelSetSpec | null = null;
    const isBody = part.name.toLowerCase() === "body";

    for (const prim of part.primitives) {
      if (prim.kind === "loft") {
        appendGeometry(
          geom,
          compileLoft(prim.stations, prim.subdivisions, prim.radialSegments, isBody ? wheelSet : null, prim.offsetX ?? 0, prim.mirrorX ?? false),
        );
      } else if (prim.kind === "wheel_set") {
        wheelSpec = prim;
        const compiledWheels = compileWheelSet(prim);
        appendGeometry(geom, compiledWheels.tires);
        appendGeometry(rimGeom, compiledWheels.rims);
        appendGeometry(lipGeom, compiledWheels.lips);
      } else if (prim.kind === "extrude") {
        appendGeometry(geom, compileExtrude(prim));
      } else if (prim.kind === "box") {
        appendGeometry(geom, compileBox(prim.size, prim.offset, prim.rotationDeg, prim.mirrorX));
      } else if (prim.kind === "cylinder") {
        appendGeometry(
          geom,
          compileCylinder(prim.radius, prim.height, prim.axis, prim.sections, prim.offset, prim.rotationDeg, prim.mirrorX, prim.radiusTop ?? null),
        );
      } else if (prim.kind === "raw_mesh") {
        const positions = prim.vertices.flat();
        const indices = prim.faces.flat();
        if (positions.length === 0 || indices.length === 0) {
          throw new Error("raw_mesh primitive has empty geometry.");
        }
        appendGeometry(geom, { positions, indices });
      }
    }
    if (geom.indices.length === 0) {
      throw new Error(`Part '${part.name}' compiled to zero faces.`);
    }
    const pushPart = (nodeName: string, material: MeshMaterialSpec, g: RawGeometry) => {
      for (let i = 0; i < g.positions.length; i += 3) {
        const x = g.positions[i], y = g.positions[i + 1], z = g.positions[i + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          throw new Error(`Part '${nodeName}' contains non-finite coordinates.`);
        }
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      rawParts.push({ nodeName, recolorable: part.recolorable, material, geom: g });
    };

    if (rimGeom.indices.length > 0) {
      pushPart(part.name, { baseColorHex: "#16181c", metallic: 0.05, roughness: 0.86, opacity: 1 }, geom);
      const rimHex = wheelSpec?.rimColorHex ?? "#dfe4e9";
      pushPart(`${part.name}_rim`, { baseColorHex: rimHex, metallic: 0.88, roughness: 0.22, opacity: 1 }, rimGeom);
      if (lipGeom.indices.length > 0 && wheelSpec?.rimLipColorHex) {
        pushPart(`${part.name}_lip`, { baseColorHex: wheelSpec.rimLipColorHex, metallic: 0.65, roughness: 0.25, opacity: 1 }, lipGeom);
      }
    } else {
      pushPart(part.name, part.material, geom);
    }
    manifestParts.push({ name: part.name, recolorable: part.recolorable });
  }

  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const bufferChunks: Uint8Array[] = [];
  const bufferViews: Array<Record<string, unknown>> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const materials: Array<Record<string, unknown>> = [];
  const meshes: Array<Record<string, unknown>> = [];
  const nodes: Array<Record<string, unknown>> = [];
  let byteOffset = 0;

  const pushChunk = (typed: ArrayBufferView, target: number) => {
    const viewBytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (viewBytes.byteLength % 4)) % 4;
    const aligned = new Uint8Array(viewBytes.byteLength + pad);
    aligned.set(viewBytes);
    const bvIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: viewBytes.byteLength,
      target,
    });
    bufferChunks.push(aligned);
    byteOffset += aligned.byteLength;
    return bvIdx;
  };

  for (let i = 0; i < rawParts.length; i++) {
    const { nodeName, material: partMat, geom } = rawParts[i];
    const scaled: RawGeometry = {
      positions: transformPositions(geom.positions, (x, y, z) => [
        (x - cx) * 0.001,
        (y - minY) * 0.001,
        (z - cz) * 0.001,
      ]),
      indices: geom.indices,
    };
    const flat = explodeFlatNormals(scaled);

    const pMin = [Infinity, Infinity, Infinity];
    const pMax = [-Infinity, -Infinity, -Infinity];
    for (let j = 0; j < flat.positions.length; j += 3) {
      for (let a = 0; a < 3; a++) {
        const v = flat.positions[j + a];
        if (v < pMin[a]) pMin[a] = v;
        if (v > pMax[a]) pMax[a] = v;
      }
    }

    const posBv = pushChunk(flat.positions, 34962);
    const normBv = pushChunk(flat.normals, 34962);
    const idxBv = pushChunk(flat.indices, 34963);

    const posAcc = accessors.length;
    accessors.push({
      bufferView: posBv,
      componentType: 5126,
      count: flat.positions.length / 3,
      type: "VEC3",
      min: pMin,
      max: pMax,
    });
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normBv,
      componentType: 5126,
      count: flat.normals.length / 3,
      type: "VEC3",
    });
    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxBv,
      componentType: 5125,
      count: flat.indices.length,
      type: "SCALAR",
    });

    const matOpacity = partMat.opacity ?? 1.0;
    materials.push({
      name: nodeName,
      pbrMetallicRoughness: {
        baseColorFactor: hexToRgbaFactor(partMat.baseColorHex, matOpacity),
        metallicFactor: partMat.metallic ?? 0.4,
        roughnessFactor: partMat.roughness ?? 0.4,
      },
      alphaMode: matOpacity < 0.99 ? "BLEND" : "OPAQUE",
    });

    meshes.push({
      name: nodeName,
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: normAcc },
          indices: idxAcc,
          material: i,
        },
      ],
    });
    nodes.push({ name: nodeName, mesh: i });
  }

  const gltfJson = JSON.stringify({
    asset: { version: "2.0", generator: "diecast-3d-viewer-gemini" },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, idx) => idx) }],
    nodes,
    meshes,
    materials,
    buffers: [{ byteLength: byteOffset }],
    bufferViews,
    accessors,
  });

  const jsonRaw = new TextEncoder().encode(gltfJson);
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const jsonChunkLen = jsonRaw.byteLength + jsonPad;
  const totalLength = 12 + 8 + jsonChunkLen + 8 + byteOffset;

  const glb = new Uint8Array(totalLength);
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true); // "glTF"
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLength, true);

  view.setUint32(12, jsonChunkLen, true);
  view.setUint32(16, 0x4e4f534a, true); // "JSON"
  glb.set(jsonRaw, 20);
  for (let p = 0; p < jsonPad; p++) {
    glb[20 + jsonRaw.byteLength + p] = 0x20;
  }

  const binHeaderOffset = 20 + jsonChunkLen;
  view.setUint32(binHeaderOffset, byteOffset, true);
  view.setUint32(binHeaderOffset + 4, 0x004e4942, true); // "BIN\0"
  let cursor = binHeaderOffset + 8;
  for (const chunk of bufferChunks) {
    glb.set(chunk, cursor);
    cursor += chunk.byteLength;
  }

  const manifest: CarManifest = {
    schemaVersion: 1,
    slug,
    name: spec.name,
    casting: spec.casting,
    modelNumber: spec.modelNumber,
    dimensionsMm: {
      length: Math.round((maxZ - minZ) * 100) / 100,
      width: Math.round((maxX - minX) * 100) / 100,
      height: Math.round((maxY - minY) * 100) / 100,
    },
    parts: manifestParts,
    glbPath: "model.glb",
    sourcePhotoCount,
    createdAt: new Date().toISOString(),
    generator: "gemini-api",
  };

  return { glb, manifest };
}
