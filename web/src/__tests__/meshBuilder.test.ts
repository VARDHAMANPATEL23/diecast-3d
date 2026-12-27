import { describe, expect, it } from "vitest";
import { buildGlbFromMeshSpec, type DiecastMeshSpec } from "@/lib/meshBuilder";

describe("TypeScript GLB meshBuilder", () => {
  it("compiles a DiecastMeshSpec into a valid binary glTF 2.0 GLB grounded at y=0", () => {
    const spec: DiecastMeshSpec = {
      name: "Test Box",
      casting: "Box",
      modelNumber: "BOX01",
      dimensionsMm: { length: 70, width: 30, height: 20 },
      parts: [
        {
          name: "body",
          recolorable: true,
          material: { baseColorHex: "#c81e1e", metallic: 0.4, roughness: 0.5, opacity: 1.0 },
          primitives: [
            {
              kind: "box",
              size: [30, 20, 70],
              offset: [0, 40, 0],
              rotationDeg: [0, 0, 0],
              mirrorX: false,
            },
          ],
        },
        {
          name: "wheels",
          recolorable: false,
          material: { baseColorHex: "#141619", metallic: 0.1, roughness: 0.85, opacity: 1.0 },
          primitives: [
            {
              kind: "wheel_set",
              frontZ: -20,
              rearZ: 20,
              trackHalfWidth: 13,
              frontRadius: 5,
              rearRadius: 5,
              frontWidth: 4,
              rearWidth: 4,
              spokeCount: 5,
            },
          ],
        },
      ],
    };

    const { glb, manifest } = buildGlbFromMeshSpec(spec, "test-box", 0);
    // Verify GLB header: magic 'glTF' (0x46546C67), version 2
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    expect(view.getUint32(0, true)).toBe(0x46546c67);
    expect(view.getUint32(4, true)).toBe(2);
    expect(view.getUint32(8, true)).toBe(glb.byteLength);

    // Parse JSON chunk
    const jsonLen = view.getUint32(12, true);
    expect(view.getUint32(16, true)).toBe(0x4e4f534a);
    const jsonText = new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)).trim();
    const gltf = JSON.parse(jsonText);
    expect(gltf.asset.version).toBe("2.0");
    expect(gltf.nodes.map((n: { name: string }) => n.name)).toEqual(["body", "wheels", "wheels_rim"]);

    // Verify overall model is grounded at y=0 across all parts
    const posAccessors = gltf.meshes.map(
      (m: { primitives: Array<{ attributes: { POSITION: number } }> }) =>
        gltf.accessors[m.primitives[0].attributes.POSITION],
    );
    const minY = Math.min(...posAccessors.map((a: { min: number[] }) => a.min[1]));
    expect(minY).toBeCloseTo(0, 4);
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.parts).toEqual([
      { name: "body", recolorable: true },
      { name: "wheels", recolorable: false },
    ]);
  });

  it("carves wheel arches into body lofts and tilts rotated exhaust cylinders", () => {
    const spec: DiecastMeshSpec = {
      name: "Sculpted Kombi",
      casting: "Kool Kombi",
      modelNumber: "KOM80",
      dimensionsMm: { length: 60, width: 28, height: 26 },
      parts: [
        {
          name: "body",
          recolorable: true,
          material: { baseColorHex: "#d0312d", metallic: 0.4, roughness: 0.25 },
          primitives: [
            {
              kind: "loft",
              subdivisions: 48,
              stations: [
                { z: -28, halfWidthBottom: 11.5, halfWidthBelt: 13, halfWidthTop: 10.5, yBottom: 2.5, yBelt: 14, yTop: 24.5, crown: 1.2 },
                { z: 0, halfWidthBottom: 12.2, halfWidthBelt: 13.4, halfWidthTop: 11, yBottom: 2.5, yBelt: 14.5, yTop: 25, crown: 1.3 },
                { z: 28, halfWidthBottom: 11.8, halfWidthBelt: 13, halfWidthTop: 10.8, yBottom: 3, yBelt: 14.5, yTop: 24.8, crown: 1.0 },
              ],
            },
          ],
        },
        {
          name: "wheels",
          recolorable: false,
          material: { baseColorHex: "#141619", metallic: 0.1, roughness: 0.85 },
          primitives: [
            {
              kind: "wheel_set",
              frontZ: -16,
              rearZ: 14,
              trackHalfWidth: 10.5,
              frontRadius: 5,
              rearRadius: 5.8,
              frontWidth: 4.2,
              rearWidth: 5.2,
            },
          ],
        },
        {
          name: "trim",
          recolorable: false,
          material: { baseColorHex: "#cfd4da", metallic: 0.9, roughness: 0.2 },
          primitives: [
            {
              kind: "cylinder",
              radius: 1.1,
              height: 7.5,
              axis: "z",
              offset: [4.5, 6.2, 28],
              rotationDeg: [-28, 0, 0],
              mirrorX: true,
            },
          ],
        },
      ],
    };
    const { glb } = buildGlbFromMeshSpec(spec, "sculpted-kombi", 5);
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    const jsonLen = view.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)).trim());
    expect(gltf.nodes.map((n: { name: string }) => n.name)).toEqual(["body", "wheels", "wheels_rim", "trim"]);
  });

  it("compiles beveled extrude, swept tube paths, and lathe nozzles cleanly", () => {
    const spec: DiecastMeshSpec = {
      name: "CAD Tube Lathe Demo",
      casting: "Demo",
      modelNumber: "CAD02",
      dimensionsMm: { length: 68, width: 32, height: 24 },
      parts: [
        {
          name: "body",
          recolorable: true,
          material: { baseColorHex: "#20242a", metallic: 0.4, roughness: 0.55 },
          primitives: [
            {
              kind: "extrude",
              axis: "x",
              points2d: [[-30, 4], [20, 4], [18, 18], [-28, 14]],
              depth: 18,
              bevelSize: 0.5,
              rotationDeg: [0, 0, 0],
              offset: [0, 0, 0],
            },
          ],
        },
        {
          name: "trim",
          recolorable: false,
          material: { baseColorHex: "#cfd4da", metallic: 0.9, roughness: 0.2 },
          primitives: [
            {
              kind: "tube",
              points3d: [
                [4.2, 4.0, 22],
                [4.6, 5.5, 28],
                [5.0, 8.2, 33],
              ],
              radius: 0.9,
              tubularSegments: 16,
              radialSegments: 8,
              mirrorX: true,
            },
            {
              kind: "lathe",
              axis: "z",
              profile2d: [[2.5, -2], [1.9, 1], [1.2, 3]],
              offset: [0, 9, 31],
              sections: 18,
            },
          ],
        },
      ],
    };
    const { glb } = buildGlbFromMeshSpec(spec, "cad-ts-demo", 0);
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    expect(view.getUint32(0, true)).toBe(0x46546c67);
    const jsonLen = view.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)).trim());
    expect(gltf.nodes.map((n: { name: string }) => n.name)).toEqual(["body", "trim"]);
    const trimAccessor = gltf.accessors[gltf.meshes[1].primitives[0].attributes.POSITION];
    expect(trimAccessor.max[0] - trimAccessor.min[0]).toBeGreaterThan(0.008);
    expect(trimAccessor.max[2]).toBeGreaterThan(0.03);
  });
});
