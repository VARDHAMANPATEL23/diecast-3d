import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import {
  instantiateThreeHelpers,
  sanitizeBuilderCodeSafety,
  type BuiltCarValidation,
} from "@/lib/threeFramework";

export interface CompiledThreeCar {
  glb: Uint8Array;
  validation: BuiltCarValidation;
}

function disposeObjectResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const key of ["map", "roughnessMap", "metalnessMap", "aoMap", "normalMap", "bumpMap"]) {
          const tex = (m as unknown as Record<string, unknown>)[key];
          if (tex && typeof (tex as { dispose?: () => void }).dispose === "function") {
            (tex as { dispose: () => void }).dispose();
          }
        }
        m.dispose?.();
      }
    }
  });
}

/**
 * Execute an AI-generated `buildCar(THREE, H)` script in an isolated strict scope,
 * validate geometry bounds & triangle counts, and export a binary `.glb` via `GLTFExporter`.
 */
export async function compileThreeBuilderToGlb(
  builderCode: string,
): Promise<CompiledThreeCar> {
  sanitizeBuilderCodeSafety(builderCode);

  const H = instantiateThreeHelpers(THREE);
  // Shadow host globals inside strict-mode function scope so generated code cannot read storage/cookies/network
  const runner = new Function(
    "THREE",
    "H",
    "window",
    "document",
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "localStorage",
    "sessionStorage",
    "navigator",
    "location",
    `"use strict";\n${builderCode}\nif (typeof buildCar !== "function") { throw new Error("buildCar(THREE, H) function missing."); }\nreturn buildCar(THREE, H);`,
  );

  const root = runner(
    THREE,
    H,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ) as THREE.Object3D;

  if (!root || !(root instanceof THREE.Object3D)) {
    throw new Error("buildCar(THREE, H) must return a THREE.Object3D / THREE.Group from H.finalizeCar(...).");
  }

  try {
    root.updateMatrixWorld(true);
    let triangleCount = 0;
    const partNames: string[] = [];

    for (const child of root.children) {
      if (child.name) partNames.push(child.name);
    }

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        const pos = obj.geometry.attributes?.position;
        if (!pos || pos.count === 0) {
          throw new Error(`Mesh '${obj.name || "unnamed"}' has empty vertex positions.`);
        }
        for (let i = 0; i < pos.count; i++) {
          if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
            throw new Error(`Mesh '${obj.name || "unnamed"}' has non-finite NaN/Infinity vertices.`);
          }
        }
        triangleCount += obj.geometry.index
          ? Math.floor(obj.geometry.index.count / 3)
          : Math.floor(pos.count / 3);
      }
    });

    if (triangleCount < 150) {
      throw new Error(`Generated mesh is too coarse (${triangleCount} triangles; minimum 150 required).`);
    }

    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) {
      throw new Error("Generated 3D scene has an empty bounding box.");
    }
    const size = new THREE.Vector3();
    box.getSize(size);
    const lengthMm = Math.round(size.z * 1000 * 100) / 100;
    const widthMm = Math.round(size.x * 1000 * 100) / 100;
    const heightMm = Math.round(size.y * 1000 * 100) / 100;

    if (lengthMm < 20 || widthMm < 10 || heightMm < 5 || widthMm > lengthMm * 0.72 || heightMm > 42) {
      throw new Error(
        `Generated car dimensions look distorted (${lengthMm}x${widthMm}x${heightMm}mm). Check H.beveledExtrude axis ('x'=[z,y], 'z'=[x,y]) and floating part heights.`,
      );
    }

    const exporter = new GLTFExporter();
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        root,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            reject(new Error("GLTFExporter did not produce binary GLB ArrayBuffer."));
          }
        },
        (err) => reject(err instanceof Error ? err : new Error(String(err))),
        { binary: true, onlyVisible: true },
      );
    });

    return {
      glb: new Uint8Array(buffer),
      validation: {
        partNames,
        triangleCount,
        dimensionsMm: { length: lengthMm, width: widthMm, height: heightMm },
      },
    };
  } finally {
    disposeObjectResources(root);
  }
}
