"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DEFAULT_FINISH_SETTINGS, type FinishSettings } from "@/components/ColorPicker";
import {
  DEFAULT_GARAGE_MODS,
  buildGarageLiveryTexture,
  ensureCarBoxUVs,
  restoreOriginalUVs,
  type GarageModState,
} from "@/lib/garageMods";
import type { ManifestPart } from "@/lib/library";

export interface TestDisposeHooks {
  onRendererDispose?: () => void;
  onGeometryDispose?: () => void;
  onMaterialDispose?: () => void;
  onTextureDispose?: () => void;
}

interface ViewerProps {
  glbUrl: string | null;
  parts: ManifestPart[];
  selectedColors: Record<string, string>;
  finishSettings?: FinishSettings;
  garageMods?: GarageModState;
  exportNonce?: number;
  carName: string;
  compact?: boolean;
  _testDisposeHooks?: TestDisposeHooks;
}

function sampleBaseHexFromMap(tex: THREE.Texture | null): string | null {
  if (!tex || typeof document === "undefined") return null;
  try {
    const img = tex.image as HTMLImageElement | HTMLCanvasElement | undefined;
    if (!img) return null;
    const c = document.createElement("canvas");
    c.width = 8;
    c.height = 8;
    const g = c.getContext("2d");
    if (!g) return null;
    g.drawImage(img as CanvasImageSource, 0, 0, 8, 8);
    // Sample side/bottom corner pixel away from central roof/decal graphics
    const px = g.getImageData(1, 4, 1, 1).data;
    const toHex = (n: number) => n.toString(16).padStart(2, "0");
    return `#${toHex(px[0])}${toHex(px[1])}${toHex(px[2])}`;
  } catch {
    return null;
  }
}

export function Viewer({
  glbUrl,
  parts,
  selectedColors,
  finishSettings = DEFAULT_FINISH_SETTINGS,
  garageMods = DEFAULT_GARAGE_MODS,
  exportNonce = 0,
  carName,
  compact = false,
  _testDisposeHooks,
}: ViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const defaultCamPosRef = useRef<THREE.Vector3>(new THREE.Vector3(0.08, 0.05, 0.1));
  const defaultTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0.01, 0));
  const modelRootRef = useRef<THREE.Object3D | null>(null);
  const garageTexRef = useRef<THREE.CanvasTexture | null>(null);
  const [loadedSticker, setLoadedSticker] = useState<HTMLImageElement | null>(null);
  const hooksRef = useRef<TestDisposeHooks | undefined>(_testDisposeHooks);
  useEffect(() => {
    hooksRef.current = _testDisposeHooks;
  });

  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    glbUrl ? "loading" : "idle",
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!garageMods.customStickerDataUrl) {
      queueMicrotask(() => setLoadedSticker(null));
      return;
    }
    const img = new Image();
    img.onload = () => setLoadedSticker(img);
    img.src = garageMods.customStickerDataUrl;
  }, [garageMods.customStickerDataUrl]);

  const applyMaterials = useCallback(
    (
      root: THREE.Object3D | null,
      colors: Record<string, string>,
      partList: ManifestPart[],
      finish: FinishSettings,
      mods: GarageModState,
      stickerImg: HTMLImageElement | null,
    ) => {
      if (!root) return;
      const recolorableNames = new Set(partList.filter((p) => p.recolorable).map((p) => p.name));

      if (garageTexRef.current) {
        garageTexRef.current.dispose();
        garageTexRef.current = null;
      }

      // Compute active base body hex for Garage livery overlay
      let sampledBodyHex = "#242830";
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && (obj.userData?.partName === "body" || obj.parent?.name === "body" || obj.name === "body")) {
          const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          if (mat instanceof THREE.MeshStandardMaterial) {
            const origMap = (mat.userData.originalMap as THREE.Texture | undefined) ?? mat.map;
            const s = sampleBaseHexFromMap(origMap);
            if (s) sampledBodyHex = s;
            else if (mat.userData.originalColor instanceof THREE.Color) {
              sampledBodyHex = `#${mat.userData.originalColor.getHexString()}`;
            } else {
              sampledBodyHex = `#${mat.color.getHexString()}`;
            }
          }
        }
      });
      const isWhiteClay = mods.surfaceMode === "white_clay";
      const activeBodyHex = isWhiteClay
        ? colors.body || "#e6e9ef"
        : colors.body || sampledBodyHex;
      const customTex = buildGarageLiveryTexture(mods, activeBodyHex, stickerImg);
      garageTexRef.current = customTex;

      // Shared full-body bounding box for seamless decals across multi-panel body castings
      const bodyBox = new THREE.Box3();
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && (obj.userData?.partName === "body" || obj.parent?.name === "body" || obj.name === "body")) {
          obj.geometry.computeBoundingBox();
          if (obj.geometry.boundingBox) bodyBox.union(obj.geometry.boundingBox);
        }
      });

      // Apply Stance & Ride Height offsets cleanly on top-level part groups
      for (const topChild of root.children) {
        const grp = topChild.name === "diecast_root" ? null : topChild;
        const targets = grp ? [grp] : topChild.children;
        for (const t of targets) {
          if (t.userData.origPosY === undefined) t.userData.origPosY = t.position.y;
          if (t.userData.origScaleX === undefined) t.userData.origScaleX = t.scale.x;
          if (/^wheels/i.test(t.name)) {
            t.scale.x = (t.userData.origScaleX as number) * mods.wheelTrackScale;
          } else {
            t.position.y = (t.userData.origPosY as number) + mods.rideHeightMm * 0.001;
          }
        }
      }

      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        let matchedName: string | null = null;
        if (typeof obj.userData?.partName === "string" && recolorableNames.has(obj.userData.partName)) {
          matchedName = obj.userData.partName;
        } else {
          let cur: THREE.Object3D | null = obj;
          while (cur) {
            if (recolorableNames.has(cur.name)) {
              matchedName = cur.name;
              break;
            }
            const prefix = cur.name.split("__")[0].replace(/_\d+$/, "");
            if (recolorableNames.has(prefix)) {
              matchedName = prefix;
              break;
            }
            cur = cur.parent;
          }
          if (!matchedName && recolorableNames.has("model")) {
            matchedName = "model";
          }
        }
        const isRecolorable = matchedName !== null;

        // Upgrade MeshStandardMaterial -> MeshPhysicalMaterial once so clearcoat works cleanly
        if (
          obj.material instanceof THREE.MeshStandardMaterial &&
          !(obj.material instanceof THREE.MeshPhysicalMaterial)
        ) {
          const std = obj.material;
          const phys = new THREE.MeshPhysicalMaterial({
            name: std.name,
            color: std.color,
            map: std.map,
            roughness: std.roughness,
            metalness: std.metalness,
            roughnessMap: std.roughnessMap,
            metalnessMap: std.metalnessMap,
            aoMap: std.aoMap,
            aoMapIntensity: std.aoMapIntensity,
            normalMap: std.normalMap,
            transparent: std.transparent,
            opacity: std.opacity,
            clearcoat: isRecolorable ? finish.clearcoat : 0.15,
            clearcoatRoughness: 0.12,
            envMapIntensity: finish.envIntensity,
          });
          phys.userData.originalColor = std.color.clone();
          phys.userData.originalRoughness = std.roughness;
          phys.userData.originalMetalness = std.metalness;
          phys.userData.originalMap = std.map ?? null;
          std.dispose();
          obj.material = phys;
        }

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
          if (!mat.userData.originalColor) {
            mat.userData.originalColor = mat.color.clone();
            mat.userData.originalRoughness = mat.roughness;
            mat.userData.originalMetalness = mat.metalness;
            mat.userData.originalMap = mat.map ?? null;
          }

          mat.envMapIntensity = finish.envIntensity;
          mat.aoMapIntensity = finish.aoIntensity;

          if (matchedName) {
            const hex = colors[matchedName];
            const origMap = (mat.userData.originalMap as THREE.Texture | null) ?? null;

            if (matchedName === "body" && customTex) {
              ensureCarBoxUVs(obj.geometry, bodyBox.isEmpty() ? undefined : bodyBox);
              mat.map = customTex;
              mat.color.set("#ffffff");
            } else if (isWhiteClay) {
              restoreOriginalUVs(obj.geometry);
              mat.map = null;
              mat.color.set(matchedName === "body" && hex ? hex : "#e6e9ef");
            } else if (matchedName === "body" && mods.liveryPreset === "clean") {
              restoreOriginalUVs(obj.geometry);
              mat.map = null;
              mat.color.set(hex || activeBodyHex);
            } else if (hex) {
              restoreOriginalUVs(obj.geometry);
              mat.color.set(hex);
              // Allow dark basecoats (e.g. matte black castings) to actually show vibrant swatch repaints
              if (origMap && mat.userData.isDarkMap === undefined) {
                let dark = false;
                try {
                  const img = origMap.image as HTMLImageElement | HTMLCanvasElement | undefined;
                  if (img && typeof document !== "undefined") {
                    const c = document.createElement("canvas");
                    c.width = 4;
                    c.height = 4;
                    const g = c.getContext("2d");
                    if (g) {
                      g.drawImage(img as CanvasImageSource, 0, 0, 4, 4);
                      const px = g.getImageData(2, 2, 1, 1).data;
                      dark = (px[0] + px[1] + px[2]) / 3 < 70;
                    }
                  }
                } catch {
                  dark = false;
                }
                mat.userData.isDarkMap = dark;
              }
              mat.map = mat.userData.isDarkMap ? null : origMap;
            } else {
              restoreOriginalUVs(obj.geometry);
              mat.color.copy(mat.userData.originalColor as THREE.Color);
              mat.map = origMap;
            }
            if (isWhiteClay && finish.roughness === null) {
              mat.roughness = 0.56;
              mat.metalness = 0.04;
              if (mat instanceof THREE.MeshPhysicalMaterial) {
                mat.clearcoat = 0.14;
                mat.clearcoatRoughness = 0.35;
              }
            } else {
              if (finish.roughness !== null) {
                mat.roughness = finish.roughness;
              } else {
                mat.roughness = (mat.userData.originalRoughness as number) ?? 0.35;
              }
              if (finish.metalness !== null) {
                mat.metalness = finish.metalness;
              } else {
                mat.metalness = (mat.userData.originalMetalness as number) ?? 0.4;
              }
              if (mat instanceof THREE.MeshPhysicalMaterial) {
                mat.clearcoat = finish.clearcoat;
                mat.clearcoatRoughness = Math.max(0.05, finish.roughness ?? 0.12);
              }
            }
          } else {
            // Wheel rim customization + white clay CAD tones on trim/chassis/glass
            let topGroupName = "";
            let cur: THREE.Object3D | null = obj;
            while (cur) {
              if (/^(wheels|glass|chassis|trim|engine|sunroof)/i.test(cur.name)) {
                topGroupName = cur.name.split("__")[0].replace(/_\d+$/, "").toLowerCase();
                break;
              }
              cur = cur.parent;
            }
            const origCol = mat.userData.originalColor as THREE.Color;
            const origRough = (mat.userData.originalRoughness as number) ?? 0.5;
            const origMetal = (mat.userData.originalMetalness as number) ?? 0.2;
            const origMap = (mat.userData.originalMap as THREE.Texture | null) ?? null;

            if (topGroupName.startsWith("wheels")) {
              const hsl = { h: 0, s: 0, l: 0 };
              origCol.getHSL(hsl);
              const looksLikeTire = origRough >= 0.72 && hsl.l < 0.22;
              if (!looksLikeTire && mods.rimColorHex) {
                mat.color.set(mods.rimColorHex);
              } else if (isWhiteClay && !looksLikeTire) {
                mat.color.set("#d8dde5");
              } else {
                mat.color.copy(origCol);
              }
            } else if (isWhiteClay) {
              mat.map = null;
              if (topGroupName === "glass") {
                mat.color.set("#a6b4c4");
                mat.roughness = 0.24;
                mat.metalness = 0.05;
              } else if (topGroupName === "chassis") {
                mat.color.set("#949ead");
                mat.roughness = 0.58;
                mat.metalness = 0.08;
              } else {
                mat.color.set("#bfc7d2");
                mat.roughness = 0.48;
                mat.metalness = 0.08;
              }
            } else {
              mat.color.copy(origCol);
              mat.map = origMap;
              mat.roughness = origRough;
              mat.metalness = origMetal;
            }
          }
          mat.needsUpdate = true;
        }
      });
    },
    [],
  );

  useEffect(() => {
    applyMaterials(modelRootRef.current, selectedColors, parts, finishSettings, garageMods, loadedSticker);
  }, [applyMaterials, selectedColors, parts, finishSettings, garageMods, loadedSticker]);

  useEffect(() => {
    if (!exportNonce || !modelRootRef.current) return;
    const exporter = new GLTFExporter();
    exporter.parse(
      modelRootRef.current,
      (res) => {
        if (!(res instanceof ArrayBuffer)) return;
        const blob = new Blob([res], { type: "model/gltf-binary" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${carName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-modded.glb`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      },
      () => {},
      { binary: true, onlyVisible: true },
    );
  }, [exportNonce, carName]);

  const handleResetView = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.copy(defaultCamPosRef.current);
    controlsRef.current.target.copy(defaultTargetRef.current);
    controlsRef.current.update();
  };

  useEffect(() => {
    if (!glbUrl || !containerRef.current) {
      return;
    }

    const host = containerRef.current;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    let pmrem: THREE.PMREMGenerator | null = null;
    let roomEnv: RoomEnvironment | null = null;
    let controls: OrbitControls | null = null;
    let resizeObserver: ResizeObserver | null = null;
    const scene = new THREE.Scene();

    try {
      const width = Math.max(host.clientWidth, 320);
      const height = Math.max(host.clientHeight, 260);
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      host.innerHTML = "";
      host.appendChild(renderer.domElement);

      const camera = new THREE.PerspectiveCamera(36, width / height, 0.001, 10);
      cameraRef.current = camera;
      scene.background = new THREE.Color(0x232d2a);

      pmrem = new THREE.PMREMGenerator(renderer);
      roomEnv = new RoomEnvironment();
      envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;

      const hemi = new THREE.HemisphereLight(0xf6f4ee, 0x26302c, 1.1);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
      keyLight.position.set(1.5, 2.5, 1.8);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x9fc7b8, 1.05);
      rimLight.position.set(-1.6, 1.2, -1.6);
      scene.add(rimLight);

      const fillLight = new THREE.DirectionalLight(0xe3e2da, 0.7);
      fillLight.position.set(-1.2, 0.8, 1.5);
      scene.add(fillLight);

      const plinthGeo = new THREE.CylinderGeometry(0.065, 0.068, 0.002, 48);
      const plinthMat = new THREE.MeshStandardMaterial({
        color: 0x2b3632,
        roughness: 0.88,
        metalness: 0.1,
      });
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.name = "__studio_plinth";
      plinth.position.set(0, -0.0012, 0);
      scene.add(plinth);

      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 0.03;
      controls.maxDistance = 0.8;
      controlsRef.current = controls;

      const loader = new GLTFLoader();
      loader.load(
        glbUrl,
        (gltf) => {
          if (disposed) return;
          // Ensure uv1 exists for Three.js aoMap compatibility across glTF exporters
          gltf.scene.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.geometry.attributes.uv && !obj.geometry.attributes.uv1) {
              obj.geometry.setAttribute("uv1", obj.geometry.attributes.uv);
            }
          });
          modelRootRef.current = gltf.scene;
          scene.add(gltf.scene);

          const box = new THREE.Box3().setFromObject(gltf.scene);
          const center = new THREE.Vector3();
          const size = new THREE.Vector3();
          box.getCenter(center);
          box.getSize(size);

          const maxDim = Math.max(size.x, size.y, size.z, 0.04);
          const dist = maxDim * 1.7;
          defaultTargetRef.current.copy(center);
          defaultCamPosRef.current.set(
            center.x + dist * 0.78,
            center.y + dist * 0.45,
            center.z + dist * 0.82,
          );
          camera.position.copy(defaultCamPosRef.current);
          controls?.target.copy(defaultTargetRef.current);
          controls?.update();

          applyMaterials(gltf.scene, selectedColors, parts, finishSettings, garageMods, loadedSticker);
          setStatus("ready");
        },
        undefined,
        (err) => {
          if (disposed) return;
          setErrorMsg(err instanceof Error ? err.message : "Failed to load 3D model.");
          setStatus("error");
        },
      );

      resizeObserver = new ResizeObserver((entries) => {
        if (!renderer || disposed) return;
        const rect = entries[0]?.contentRect;
        if (!rect || rect.width < 10 || rect.height < 10) return;
        camera.aspect = rect.width / rect.height;
        camera.updateProjectionMatrix();
        renderer.setSize(rect.width, rect.height);
      });
      resizeObserver.observe(host);

      const renderLoop = () => {
        if (disposed || !renderer) return;
        controls?.update();
        renderer.render(scene, camera);
        rafId = requestAnimationFrame(renderLoop);
      };
      renderLoop();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "WebGL unavailable in this environment.";
      queueMicrotask(() => {
        if (!disposed) {
          setErrorMsg(msg);
          setStatus("error");
        }
      });
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      controls?.dispose();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          hooksRef.current?.onGeometryDispose?.();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat) continue;
            for (const val of Object.values(mat)) {
              if (val && typeof val === "object" && "isTexture" in val) {
                (val as THREE.Texture).dispose();
                hooksRef.current?.onTextureDispose?.();
              }
            }
            mat.dispose();
            hooksRef.current?.onMaterialDispose?.();
          }
        }
      });

      envTarget?.dispose();
      pmrem?.dispose();
      roomEnv?.dispose();
      renderer?.dispose();
      hooksRef.current?.onRendererDispose?.();
      if (garageTexRef.current) {
        garageTexRef.current.dispose();
        garageTexRef.current = null;
      }
      modelRootRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glbUrl]);

  if (!glbUrl) {
    return (
      <Card
        data-ui
        className={`flex flex-col justify-between border-border bg-card ${
          compact ? "min-h-[280px]" : "min-h-[420px]"
        }`}
      >
        <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-6">
          <div className="flex flex-col gap-2">
            <p className="text-lg font-medium text-foreground">
              No 3D mesh built yet for {carName}
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Use the cloud 3D generator with your casting name, model code, or 3–6 sharp photos in even light to compile an interactive GLB model.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            Photo guide: place the car on a plain matte surface, shoot front/side/rear/three-quarter angles, and avoid harsh specular glare.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      data-ui
      data-model-ready={status === "ready" ? "true" : "false"}
      className="ui-stage relative flex flex-col gap-0 overflow-hidden py-0"
    >
      <div
        ref={containerRef}
        className={`w-full ${compact ? "h-[300px]" : "h-[440px] sm:h-[520px]"}`}
        aria-label={`Interactive 3D viewer for ${carName}`}
      />

      <div className="flex items-center justify-between gap-4 border-t border-border px-4 py-3">
        <span className="text-sm text-muted-foreground">
          {status === "loading"
            ? "Loading GLB mesh..."
            : status === "error"
              ? errorMsg || "3D render error"
              : "Drag to orbit · Scroll to zoom"}
        </span>
        <Button type="button" variant="secondary" size="sm" onClick={handleResetView}>
          Reset view
        </Button>
      </div>
    </Card>
  );
}
