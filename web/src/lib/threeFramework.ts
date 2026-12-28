import * as THREE from "three";

export interface ThreeCarMetadata {
  name: string;
  casting: string;
  modelNumber: string;
  dimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
  parts: Array<{ name: string; recolorable: boolean }>;
}

export interface BuiltCarValidation {
  partNames: string[];
  triangleCount: number;
  dimensionsMm: { length: number; width: number; height: number };
}

export function sanitizeBuilderCodeSafety(code: string): void {
  const forbidden = /\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|cookie|eval|Function|import\s*\(|require\s*\(|process|globalThis|window\.(?!Math)|top\.|parent\.)\b/;
  const m = code.match(forbidden);
  if (m) {
    throw new Error(`Unsafe token '${m[0]}' rejected in generated Three.js builder.`);
  }
  if (/\.add\([^;{}]+\)\s*\.\s*(position|rotation|scale)\b/.test(code)) {
    throw new Error(
      "Group.add(mesh).position chaining detected (shifts the entire group instead of the child mesh). Assign each mesh to a variable first.",
    );
  }
}

/**
 * Self-contained Three.js CAD & PBR canvas helper library injected into
 * sandboxed Three.js car builder scripts as `H`.
 */
export const THREE_HELPERS_SOURCE = /* js */ `
function createHelpers(THREE) {
  const H = {};

  H.makeColorTexture = function makeColorTexture(size, drawFn) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    drawFn(ctx, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  H.makeDataTexture = function makeDataTexture(size, drawFn) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    drawFn(ctx, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  H.catmullRom = function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  };

  /**
   * Sculpt a multi-station automotive loft in mm coordinates.
   * Each station: { z, halfWidthBottom, halfWidthBelt?, halfWidthTop, yBottom, yBelt?, yTop, crown? }
   */
  H.sculptLoft = function sculptLoft(stations, opts) {
    const o = opts || {};
    const subdivisions = Math.max(16, o.subdivisions || 44);
    const radialSegments = Math.max(8, o.radialSegments || 16);
    const creased = Boolean(o.creased);
    const archCuts = Array.isArray(o.wheelArches) ? o.wheelArches : [];
    const offsetX = o.offsetX || 0;

    const norm = stations.map(function (s) {
      return {
        z: s.z,
        wb: s.halfWidthBottom,
        wm: s.halfWidthBelt != null ? s.halfWidthBelt : Math.max(s.halfWidthBottom, s.halfWidthTop) * 1.03,
        wt: s.halfWidthTop,
        yb: s.yBottom,
        ym: s.yBelt != null ? s.yBelt : (s.yBottom + s.yTop) * 0.52,
        yt: s.yTop,
        cr: s.crown != null ? s.crown : 0,
      };
    }).sort(function (a, b) { return a.z - b.z; });

    const samples = [];
    if (norm.length <= 2) {
      const a = norm[0], b = norm[norm.length - 1];
      for (let i = 0; i < subdivisions; i++) {
        const t = i / Math.max(1, subdivisions - 1);
        samples.push({
          z: a.z + (b.z - a.z) * t,
          wb: a.wb + (b.wb - a.wb) * t,
          wm: a.wm + (b.wm - a.wm) * t,
          wt: a.wt + (b.wt - a.wt) * t,
          yb: a.yb + (b.yb - a.yb) * t,
          ym: a.ym + (b.ym - a.ym) * t,
          yt: a.yt + (b.yt - a.yt) * t,
          cr: a.cr + (b.cr - a.cr) * t,
        });
      }
    } else {
      const pad = [norm[0]].concat(norm, [norm[norm.length - 1]]);
      const segs = norm.length - 1;
      for (let i = 0; i < subdivisions; i++) {
        const u = (i / Math.max(1, subdivisions - 1)) * segs;
        const idx = Math.min(Math.floor(u), segs - 1);
        const t = u - idx;
        const a = pad[idx], b = pad[idx + 1], c = pad[idx + 2], d = pad[idx + 3];
        samples.push({
          z: H.catmullRom(a.z, b.z, c.z, d.z, t),
          wb: Math.max(0.25, H.catmullRom(a.wb, b.wb, c.wb, d.wb, t)),
          wm: Math.max(0.25, H.catmullRom(a.wm, b.wm, c.wm, d.wm, t)),
          wt: Math.max(0.25, H.catmullRom(a.wt, b.wt, c.wt, d.wt, t)),
          yb: H.catmullRom(a.yb, b.yb, c.yb, d.yb, t),
          ym: H.catmullRom(a.ym, b.ym, c.ym, d.ym, t),
          yt: H.catmullRom(a.yt, b.yt, c.yt, d.yt, t),
          cr: H.catmullRom(a.cr, b.cr, c.cr, d.cr, t),
        });
      }
    }

    const nTop = Math.max(6, Math.floor(radialSegments / 2));
    const minZ = samples[0].z;
    const spanZ = Math.max(1, samples[samples.length - 1].z - minZ);
    const rings = [];

    for (let si = 0; si < samples.length; si++) {
      let st = Object.assign({}, samples[si]);
      for (let ai = 0; ai < archCuts.length; ai++) {
        const cut = archCuts[ai];
        const archR = cut.radius * 1.18;
        const dz = Math.abs(st.z - cut.z);
        if (dz < archR) {
          const yc = cut.yCenter != null ? cut.yCenter : cut.radius;
          const archY = yc + Math.sqrt(Math.max(0, archR * archR - dz * dz)) * 0.92;
          st.yb = Math.max(st.yb, Math.min(st.ym - 0.8, archY));
          st.wb = Math.min(st.wb, st.wb * (1 - 0.24 * (1 - dz / archR)));
        }
      }
      const rockY = creased ? st.yb + (st.ym - st.yb) * 0.35 : st.yb + (st.ym - st.yb) * 0.48;
      const rockW = creased ? st.wb + (st.wm - st.wb) * 0.45 : st.wb + (st.wm - st.wb) * 0.78;
      const shY = creased ? st.ym + (st.yt - st.ym) * 0.65 : st.ym + (st.yt - st.ym) * 0.62;
      const shW = creased ? st.wm + (st.wt - st.wm) * 0.48 : st.wm + (st.wt - st.wm) * 0.46;

      const ring = [
        [-st.wb, st.yb, st.z],
        [st.wb, st.yb, st.z],
        [rockW, rockY, st.z],
        [st.wm, st.ym, st.z],
        [shW, shY, st.z],
      ];
      for (let k = 0; k <= nTop; k++) {
        const u = k / nTop;
        const x = st.wt * (1 - 2 * u);
        const crAmt = creased ? st.cr * (1 - Math.abs(2 * u - 1)) : Math.sin(Math.PI * u) * st.cr;
        ring.push([x, st.yt + crAmt, st.z]);
      }
      ring.push([-shW, shY, st.z]);
      ring.push([-st.wm, st.ym, st.z]);
      ring.push([-rockW, rockY, st.z]);
      rings.push(ring);
    }

    const ringLen = rings[0].length;
    const pos = [];
    const uvs = [];
    const idx = [];
    for (let s = 0; s < rings.length; s++) {
      const vCoord = 1 - (samples[s].z - minZ) / spanZ;
      for (let j = 0; j < ringLen; j++) {
        const p = rings[s][j];
        pos.push(p[0] + offsetX, p[1], p[2]);
        uvs.push(j / ringLen, vCoord);
      }
    }
    for (let s = 0; s < rings.length - 1; s++) {
      const b0 = s * ringLen;
      const b1 = (s + 1) * ringLen;
      for (let j = 0; j < ringLen; j++) {
        const jn = (j + 1) % ringLen;
        idx.push(b0 + j, b0 + jn, b1 + jn, b0 + j, b1 + jn, b1 + j);
      }
    }
    // End caps
    const fCenter = pos.length / 3;
    let fx = 0, fy = 0, fz = 0;
    for (let j = 0; j < ringLen; j++) {
      fx += pos[j * 3]; fy += pos[j * 3 + 1]; fz += pos[j * 3 + 2];
    }
    pos.push(fx / ringLen, fy / ringLen, fz / ringLen);
    uvs.push(0.5, 1);

    const lastB = (rings.length - 1) * ringLen;
    const rCenter = pos.length / 3;
    let rx = 0, ry = 0, rz = 0;
    for (let j = 0; j < ringLen; j++) {
      rx += pos[(lastB + j) * 3]; ry += pos[(lastB + j) * 3 + 1]; rz += pos[(lastB + j) * 3 + 2];
    }
    pos.push(rx / ringLen, ry / ringLen, rz / ringLen);
    uvs.push(0.5, 0);

    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      idx.push(fCenter, jn, j);
      idx.push(rCenter, lastB + j, lastB + jn);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(idx);
    geom.computeVertexNormals();
    return geom;
  };

  /**
   * Box/planar UV projection onto any BufferGeometry so Canvas atlases map cleanly across faces.
   */
  H.applyBoxUVs = function applyBoxUVs(geom, dimsMm) {
    geom.computeBoundingBox();
    const bb = geom.boundingBox;
    const spanX = Math.max(1e-3, bb.max.x - bb.min.x);
    const spanY = Math.max(1e-3, bb.max.y - bb.min.y);
    const spanZ = Math.max(1e-3, bb.max.z - bb.min.z);
    const pos = geom.attributes.position;
    let norm = geom.attributes.normal;
    if (!norm) {
      geom.computeVertexNormals();
      norm = geom.attributes.normal;
    }
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = Math.abs(norm.getX(i)), ny = norm.getY(i), nz = norm.getZ(i);
      const ux = (x - bb.min.x) / spanX;
      const uy = (y - bb.min.y) / spanY;
      const uz = (z - bb.min.z) / spanZ;
      let u = 0, v = 0;
      if (Math.abs(ny) > 0.6) {
        u = 0.02 + ux * 0.46;
        v = ny > 0 ? 0.68 + (1 - uz) * 0.30 : 0.02 + uz * 0.30;
      } else if (nx >= Math.abs(nz)) {
        u = norm.getX(i) > 0 ? 0.52 + (1 - uz) * 0.46 : 0.52 + uz * 0.46;
        v = norm.getX(i) > 0 ? 0.68 + uy * 0.30 : 0.35 + uy * 0.30;
      } else {
        u = nz <= 0 ? 0.02 + ux * 0.46 : 0.02 + (1 - ux) * 0.46;
        v = nz <= 0 ? 0.35 + uy * 0.30 : 0.02 + uy * 0.30;
      }
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }
    geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    return geom;
  };

  /**
   * Extrude a 2D polygon cleanly along 'x' (u=z, v=y), 'z' (u=x, v=y), or 'y' (u=x, v=z).
   */
  H.extrudeZY = function extrudeZY(pointsZY, widthX, opts) {
    return H.beveledExtrude(pointsZY, widthX, Object.assign({}, opts || {}, { axis: "x" }));
  };

  H.extrudeXY = function extrudeXY(pointsXY, depthZ, opts) {
    return H.beveledExtrude(pointsXY, depthZ, Object.assign({}, opts || {}, { axis: "z" }));
  };

  H.beveledExtrude = function beveledExtrude(points2d, depth, opts) {
    const o = opts || {};
    const shape = new THREE.Shape();
    shape.moveTo(points2d[0][0], points2d[0][1]);
    for (let i = 1; i < points2d.length; i++) {
      shape.lineTo(points2d[i][0], points2d[i][1]);
    }
    shape.closePath();
    const bev = o.bevelSize != null ? o.bevelSize : 0.3;
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: depth,
      bevelEnabled: bev > 0.01,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: o.bevelSegments || 2,
      curveSegments: 12,
    });
    const axis = o.axis || "x";
    if (axis === "x") {
      geom.translate(0, 0, -depth / 2);
      geom.rotateY(-Math.PI / 2);
    } else if (axis === "y") {
      geom.translate(0, 0, -depth / 2);
      geom.rotateX(-Math.PI / 2);
    } else {
      geom.translate(0, 0, -depth / 2);
    }
    geom.computeVertexNormals();
    return geom;
  };

  H.tubeCurve = function tubeCurve(points3d, radius, opts) {
    const o = opts || {};
    const curve = new THREE.CatmullRomCurve3(
      points3d.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }),
      Boolean(o.closed),
    );
    const geom = new THREE.TubeGeometry(curve, o.tubularSegments || 24, radius, o.radialSegments || 10, Boolean(o.closed));
    geom.computeVertexNormals();
    return geom;
  };

  H.latheAxis = function latheAxis(profile2d, opts) {
    const o = opts || {};
    const pts = profile2d.map(function (p) { return new THREE.Vector2(Math.max(0, p[0]), p[1]); });
    const geom = new THREE.LatheGeometry(pts, o.sections || 24);
    const axis = o.axis || "y";
    if (axis === "x") geom.rotateZ(-Math.PI / 2);
    else if (axis === "z") geom.rotateX(Math.PI / 2);
    geom.computeVertexNormals();
    return geom;
  };

  /**
   * Build a multi-part diecast wheel at (x, y, z) inside the provided parent Group:
   * - Profiled rubber tire (tireGroup / wheels)
   * - Alloy rim dish + hub + spokes (rimGroup / wheels)
   * - Optional outer rim stripe / chrome lip (wheels)
   */
  H.addWheel = function addWheel(parentGroup, opts) {
    const r = opts.radius || 5.2;
    const w = opts.width || 4.4;
    const cx = opts.x || 0;
    const cy = opts.y != null ? opts.y : r;
    const cz = opts.z || 0;
    const spokes = opts.spokeCount || 5;
    const sideSign = cx >= 0 ? 1 : -1;

    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(cx, cy, cz);

    const hw = w * 0.48;
    const tireProfile = [
      [r * 0.64, -hw * 0.90],
      [r * 0.88, -hw],
      [r, -hw * 0.72],
      [r, hw * 0.72],
      [r * 0.88, hw],
      [r * 0.64, hw * 0.90],
    ];
    const tireGeom = H.latheAxis(tireProfile, { axis: "x", sections: 32 });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.84,
      metalness: 0.06,
    });
    wheelGroup.add(new THREE.Mesh(tireGeom, tireMat));

    const rimColor = opts.rimColor || 0xdfe4e9;
    const rimMetal = opts.rimMetalness != null ? opts.rimMetalness : 0.88;
    const rimRough = opts.rimRoughness != null ? opts.rimRoughness : 0.18;
    const rimMat = new THREE.MeshStandardMaterial({
      color: rimColor,
      metalness: rimMetal,
      roughness: rimRough,
    });

    // Inner dark brake drum
    const drumGeom = new THREE.CylinderGeometry(r * 0.54, r * 0.54, w * 0.65, 20);
    drumGeom.rotateZ(Math.PI / 2);
    wheelGroup.add(new THREE.Mesh(drumGeom, new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.55, metalness: 0.6 })));

    // Outer metallic barrel ring
    const ringGeom = new THREE.TorusGeometry(r * 0.63, r * 0.065, 10, 28);
    ringGeom.rotateY(Math.PI / 2);
    ringGeom.translate(sideSign * hw * 0.72, 0, 0);
    wheelGroup.add(new THREE.Mesh(ringGeom, rimMat));

    // Optional red/painted outer rim stripe
    if (opts.rimLipColor) {
      const stripeGeom = new THREE.TorusGeometry(r * 0.69, r * 0.04, 10, 28);
      stripeGeom.rotateY(Math.PI / 2);
      stripeGeom.translate(sideSign * hw * 0.82, 0, 0);
      wheelGroup.add(new THREE.Mesh(stripeGeom, new THREE.MeshStandardMaterial({
        color: opts.rimLipColor,
        roughness: 0.25,
        metalness: 0.55,
      })));
    }

    // Center hub + spokes facing outward
    const hubGeom = new THREE.CylinderGeometry(r * 0.20, r * 0.22, w * 0.35, 16);
    hubGeom.rotateZ(Math.PI / 2);
    hubGeom.translate(sideSign * hw * 0.68, 0, 0);
    wheelGroup.add(new THREE.Mesh(hubGeom, rimMat));

    const spokeLen = r * 0.44;
    const spokeThick = r * (spokes >= 8 ? 0.075 : 0.11);
    for (let i = 0; i < spokes; i++) {
      const ang = (Math.PI * 2 * i) / spokes;
      const sg = new THREE.BoxGeometry(w * 0.14, spokeLen, spokeThick);
      const sm = new THREE.Mesh(sg, rimMat);
      sm.position.set(sideSign * hw * 0.72, Math.cos(ang) * r * 0.38, Math.sin(ang) * r * 0.38);
      sm.rotation.x = -ang;
      wheelGroup.add(sm);
    }

    parentGroup.add(wheelGroup);
    return wheelGroup;
  };

  /**
   * Standardize part names, grounding (y=0), centering (X=0, Z=0), and scaling from mm -> metres (*0.001).
   */
  H.finalizeCar = function finalizeCar(parts) {
    const root = new THREE.Group();
    root.name = "diecast_car";

    const recolorableNames = new Set(["body"]);
    Object.keys(parts).forEach(function (name) {
      const obj = parts[name];
      if (!obj) return;
      if (obj.position.lengthSq() > 1e-4) {
        throw new Error(
          "Top-level part group '" + name + "' has non-zero position (" +
          obj.position.toArray().join(",") + "). Keep part groups at origin and position child meshes instead."
        );
      }
      obj.name = name;
      const isRecolorable = recolorableNames.has(name.toLowerCase());
      let subIdx = 0;
      obj.traverse(function (child) {
        if (child.isMesh) {
          child.name = name + "__mesh_" + (subIdx++);
          child.userData.partName = name;
          child.userData.recolorable = isRecolorable;
          if (!child.geometry.attributes.normal) {
            child.geometry.computeVertexNormals();
          }
        }
      });
      root.add(obj);
    });

    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) {
      throw new Error("Generated Three.js car has empty bounding box.");
    }
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    const minY = box.min.y;

    // Normalize position in mm first, then scale mm -> m cleanly
    const wrapper = new THREE.Group();
    wrapper.name = "diecast_root";
    Object.keys(parts).forEach(function (name) {
      const grp = parts[name];
      if (!grp) return;
      grp.position.set(grp.position.x - cx, grp.position.y - minY, grp.position.z - cz);
      grp.scale.multiplyScalar(0.001);
      // Scale position relative to origin too
      grp.position.multiplyScalar(0.001);
      wrapper.add(grp);
    });

    wrapper.updateMatrixWorld(true);
    return wrapper;
  };

  return H;
}
`;

/**
 * Evaluate `H` directly inside a live runtime (browser/Node) for unit verification.
 */
export function instantiateThreeHelpers(threeModule: typeof THREE = THREE) {
  const fn = new Function("THREE", `${THREE_HELPERS_SOURCE}\nreturn createHelpers(THREE);`);
  return fn(threeModule);
}
