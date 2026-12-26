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
    expect(gltf.nodes.map((n: { name: string }) => n.name)).toEqual(["body", "wheels"]);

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
});
