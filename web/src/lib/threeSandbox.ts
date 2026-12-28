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
  previewDataUrls?: Array<{ label: string; dataUrl: string }>;
}

function executeCarBuilder(builderCode: string): THREE.Object3D {
  sanitizeBuilderCodeSafety(builderCode);

  const H = instantiateThreeHelpers(THREE);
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
  return root;
}

function captureOffscreenSnapshots(
  root: THREE.Object3D,
  size: THREE.Vector3,
): Array<{ label: string; dataUrl: string }> {
  if (typeof document === "undefined") return [];
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 288;
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      alpha: false,
    });
  } catch {
    return [];
  }
  if (!renderer || !renderer.getContext()) {
    renderer?.dispose();
    return [];
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16171b);
  const hemi = new THREE.HemisphereLight(0xf8fafc, 0x475569, 1.4);
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(0.12, 0.16, 0.1);
  const rim = new THREE.DirectionalLight(0xdbeafe, 0.9);
  rim.position.set(-0.12, 0.08, -0.12);
  const underFill = new THREE.DirectionalLight(0xe2e8f0, 0.85);
  underFill.position.set(0.04, -0.18, 0.06);
  scene.add(hemi, key, rim, underFill, root);

  const span = Math.max(size.x, size.y, size.z, 0.05);
  const centerY = Math.max(size.y * 0.48, 0.008);
  const camera = new THREE.PerspectiveCamera(34, 384 / 288, 0.001, 10);
  const views: Array<{ label: string; pos: [number, number, number] }> = [
    { label: "angled", pos: [span * 1.15, centerY + span * 0.55, -span * 1.45] },
    { label: "side", pos: [span * 1.75, centerY + span * 0.1, 0] },
    { label: "front", pos: [0, centerY + span * 0.16, -span * 1.8] },
    { label: "rear", pos: [0, centerY + span * 0.18, span * 1.8] },
    { label: "top", pos: [0.0001, centerY + span * 1.85, 0.001] },
    { label: "bottom", pos: [0.0001, centerY - span * 1.85, 0.001] },
  ];

  const snapshots: Array<{ label: string; dataUrl: string }> = [];
  try {
    renderer.setSize(384, 288, false);
    for (const v of views) {
      camera.position.set(v.pos[0], v.pos[1], v.pos[2]);
      camera.lookAt(0, centerY, 0);
      renderer.render(scene, camera);
      const url = canvas.toDataURL("image/jpeg", 0.82);
      if (url.startsWith("data:image/")) {
        snapshots.push({ label: v.label, dataUrl: url });
      }
    }
  } catch {
    // Ignore software WebGL limitations in headless contexts
  } finally {
    scene.remove(root);
    renderer.dispose();
  }
  return snapshots;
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

function applyWhiteClayOverride(root: THREE.Object3D): void {
  const matClayBody = new THREE.MeshStandardMaterial({
    color: 0xf3f5f8,
    roughness: 0.52,
    metalness: 0.05,
  });
  const matClayGlass = new THREE.MeshPhysicalMaterial({
    color: 0xb4becb,
    roughness: 0.22,
    metalness: 0.05,
    transparent: true,
    opacity: 0.82,
  });
  const matClayTrim = new THREE.MeshStandardMaterial({
    color: 0xd9dee6,
    roughness: 0.45,
    metalness: 0.12,
  });
  const matClayChassis = new THREE.MeshStandardMaterial({
    color: 0xc5ccd6,
    roughness: 0.58,
    metalness: 0.08,
  });
  const matClayWheelDark = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.78,
    metalness: 0.04,
  });

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    let cur: THREE.Object3D | null = obj;
    let groupName = "";
    while (cur && cur.parent) {
      if (["body", "glass", "wheels", "chassis", "trim", "engine", "sunroof"].includes(cur.name)) {
        groupName = cur.name;
        break;
      }
      cur = cur.parent;
    }
    if (groupName === "body") {
      obj.material = matClayBody;
    } else if (groupName === "glass") {
      obj.material = matClayGlass;
    } else if (groupName === "chassis") {
      obj.material = matClayChassis;
    } else if (groupName === "wheels") {
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const col = (mat as THREE.MeshStandardMaterial | undefined)?.color;
      const lum = col ? col.r * 0.299 + col.g * 0.587 + col.b * 0.114 : 0.2;
      obj.material = lum < 0.25 ? matClayWheelDark : matClayTrim;
    } else {
      obj.material = matClayTrim;
    }
  });
}

export async function compileThreeBuilderToGlb(
  builderCode: string,
  options?: { capturePreviews?: boolean; whiteClay?: boolean },
): Promise<CompiledThreeCar> {
  const root = executeCarBuilder(builderCode);
  if (options?.whiteClay) {
    applyWhiteClayOverride(root);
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

    const previewDataUrls = options?.capturePreviews
      ? captureOffscreenSnapshots(root, size)
      : undefined;

    return {
      glb: new Uint8Array(buffer),
      validation: {
        partNames,
        triangleCount,
        dimensionsMm: { length: lengthMm, width: widthMm, height: heightMm },
      },
      previewDataUrls,
    };
  } finally {
    disposeObjectResources(root);
  }
}
