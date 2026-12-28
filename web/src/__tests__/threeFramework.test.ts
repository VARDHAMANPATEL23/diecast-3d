import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { instantiateThreeHelpers, sanitizeBuilderCodeSafety } from "@/lib/threeFramework";

describe("Three.js CAD helper framework", () => {
  it("builds a grounded multi-part diecast car in metres using H helpers", () => {
    const H = instantiateThreeHelpers(THREE);
    const body = new THREE.Group();
    const hull = H.sculptLoft(
      [
        { z: -30, halfWidthBottom: 10, halfWidthBelt: 11, halfWidthTop: 9, yBottom: 2, yBelt: 8, yTop: 14, crown: 0.4 },
        { z: -10, halfWidthBottom: 12, halfWidthBelt: 13, halfWidthTop: 10, yBottom: 2, yBelt: 12, yTop: 22, crown: 0.6 },
        { z: 25, halfWidthBottom: 12, halfWidthBelt: 13, halfWidthTop: 10, yBottom: 2, yBelt: 12, yTop: 14, crown: 0.3 },
      ],
      { creased: true, subdivisions: 24 },
    );
    H.applyBoxUVs(hull);
    body.add(new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ color: 0xffffff })));

    const wing = H.beveledExtrude([[20, 20], [32, 22], [31, 24], [19, 22]], 26, { axis: "x", bevelSize: 0.3 });
    body.add(new THREE.Mesh(wing, new THREE.MeshStandardMaterial({ color: 0xffffff })));

    const trim = new THREE.Group();
    const exhaust = H.tubeCurve([[4, 4, 20], [4.5, 6, 28], [5, 9, 32]], 0.9, {});
    trim.add(new THREE.Mesh(exhaust, new THREE.MeshStandardMaterial({ color: 0xdddddd })));

    const nozzle = H.latheAxis([[2.5, -2], [1.8, 1], [1.0, 3]], { axis: "z", sections: 16 });
    trim.add(new THREE.Mesh(nozzle, new THREE.MeshStandardMaterial({ color: 0x333333 })));

    const blade = H.extrudeZY([[20, 21], [28, 23], [27, 24], [19, 22]], 22, { bevelSize: 0.2 });
    blade.computeBoundingBox();
    expect(blade.boundingBox!.min.z).toBeGreaterThan(15);
    expect(blade.boundingBox!.max.z).toBeGreaterThan(25);
    const glassPane = H.extrudeXY([[-8, 12], [-1, 12], [-1, 17], [-8, 17]], 0.8, { bevelSize: 0.1 });
    trim.add(new THREE.Mesh(blade, new THREE.MeshStandardMaterial({ color: 0xffffff })));
    trim.add(new THREE.Mesh(glassPane, new THREE.MeshStandardMaterial({ color: 0x223344 })));

    const wheels = new THREE.Group();
    H.addWheel(wheels, { x: -11, y: 5, z: -18, radius: 5, width: 4, spokeCount: 6, rimLipColor: 0xd6242e });
    H.addWheel(wheels, { x: 11, y: 5, z: -18, radius: 5, width: 4, spokeCount: 6, rimLipColor: 0xd6242e });

    const root = H.finalizeCar({ body, trim, wheels });
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    expect(box.min.y).toBeCloseTo(0, 4);
    expect(box.max.z - box.min.z).toBeGreaterThan(0.05);
    expect(root.children.map((c: THREE.Object3D) => c.name)).toEqual(["body", "trim", "wheels"]);
  });

  it("rejects non-zero parent group positions and unsafe tokens", () => {
    const H = instantiateThreeHelpers(THREE);
    const badGroup = new THREE.Group();
    badGroup.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshStandardMaterial()));
    badGroup.position.set(0, 15, 0);
    expect(() => H.finalizeCar({ body: badGroup })).toThrow(/non-zero position/i);

    expect(() =>
      sanitizeBuilderCodeSafety("function buildCar(THREE, H) { fetch('https://evil.test'); }"),
    ).toThrow(/Unsafe token/);
    expect(() =>
      sanitizeBuilderCodeSafety("function buildCar(THREE, H) { return localStorage.getItem('k'); }"),
    ).toThrow(/Unsafe token/);
    expect(() =>
      sanitizeBuilderCodeSafety("function buildCar(THREE, H) { g.add(new THREE.Mesh()).position.set(0, 5, 0); }"),
    ).toThrow(/chaining detected/i);
    expect(() =>
      sanitizeBuilderCodeSafety("function buildCar(THREE, H) { return H.finalizeCar({}); }"),
    ).not.toThrow();
  });
});
