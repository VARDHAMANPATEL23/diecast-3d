/**
 * Generate Three.js procedural builders + binary .glb models for sample diecast cars
 * via cloud Gemini Thinking (`generateThreeCarBuilder`) + headless Chromium `GLTFExporter`.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { generateThreeCarBuilder, type LabeledPhotoInput } from "../src/lib/threeCodeGen";
import { writeLibraryModelAtomic, type CarManifest } from "../src/lib/library";
import { THREE_HELPERS_SOURCE } from "../src/lib/threeFramework";

interface CarTarget {
  slug: string;
  name: string;
  modelNumber: string;
  photosDir?: string;
  refsDir?: string;
}

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..", "..");
const THREE_DIR = path.resolve(SCRIPT_DIR, "..", "node_modules", "three");

function loadLabeledPhotos(target: CarTarget): LabeledPhotoInput[] {
  const photos: LabeledPhotoInput[] = [];
  const loadDir = (dirRel: string | undefined, isOnlineRef: boolean, maxFiles: number) => {
    if (!dirRel) return;
    const abs = path.resolve(ROOT_DIR, dirRel);
    if (!fs.existsSync(abs)) return;
    const files = fs
      .readdirSync(abs)
      .filter((f) => /\.(jpe?g|png)$/i.test(f))
      .sort()
      .slice(0, maxFiles);
    for (const file of files) {
      const buf = new Uint8Array(fs.readFileSync(path.join(abs, file)));
      const mimeType: "image/jpeg" | "image/png" = file.toLowerCase().endsWith(".png")
        ? "image/png"
        : "image/jpeg";
      photos.push({ bytes: buf, mimeType, isOnlineRef });
    }
  };
  loadDir(target.photosDir, false, 4);
  loadDir(target.refsDir, true, 3);
  return photos;
}

function startThreeAssetServer(): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || "/").split("?")[0];
    if (reqPath === "/sandbox") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(`<!doctype html><html><head>
        <script type="importmap">
          {
            "imports": {
              "three": "/three/build/three.module.js",
              "three/addons/": "/three/examples/jsm/"
            }
          }
        </script>
      </head><body>
        <script type="module">
          import * as THREE from "three";
          import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
          ${THREE_HELPERS_SOURCE}

          window.__compileCar = async function (builderCode) {
            const H = createHelpers(THREE);
            const runner = new Function(
              "THREE", "H", "window", "document", "fetch", "localStorage",
              '"use strict";\\n' + builderCode + '\\nreturn buildCar(THREE, H);'
            );
            const root = runner(THREE, H, undefined, undefined, undefined, undefined);
            if (!root || !(root instanceof THREE.Object3D)) {
              throw new Error("buildCar did not return THREE.Object3D");
            }
            root.updateMatrixWorld(true);
            let triCount = 0;
            root.traverse((obj) => {
              if (obj.isMesh && obj.geometry && obj.geometry.attributes.position) {
                const p = obj.geometry.attributes.position;
                for (let i = 0; i < p.count; i++) {
                  if (!Number.isFinite(p.getX(i)) || !Number.isFinite(p.getY(i)) || !Number.isFinite(p.getZ(i))) {
                    throw new Error("Non-finite vertex in " + obj.name);
                  }
                }
                triCount += obj.geometry.index ? Math.floor(obj.geometry.index.count / 3) : Math.floor(p.count / 3);
              }
            });
            if (triCount < 150) {
              throw new Error("Mesh too coarse: " + triCount + " triangles");
            }
            const box = new THREE.Box3().setFromObject(root);
            const sz = new THREE.Vector3();
            box.getSize(sz);
            const dimsMm = {
              length: Math.round(sz.z * 1000 * 100) / 100,
              width: Math.round(sz.x * 1000 * 100) / 100,
              height: Math.round(sz.y * 1000 * 100) / 100,
            };
            if (dimsMm.length < 20 || dimsMm.width < 10 || dimsMm.height < 5 || dimsMm.width > dimsMm.length * 0.72 || dimsMm.height > 42) {
              throw new Error("Distorted mm dimensions: " + JSON.stringify(dimsMm) + " (check beveledExtrude axis or floating parts)");
            }
            const exporter = new GLTFExporter();
            const glbBuffer = await new Promise((resolve, reject) => {
              exporter.parse(
                root,
                (res) => resolve(res),
                (err) => reject(err),
                { binary: true, onlyVisible: true },
              );
            });
            const bytes = Array.from(new Uint8Array(glbBuffer));
            return { bytes, triCount, dimsMm };
          };
          window.__sandboxReady = true;
        </script>
      </body></html>`);
      return;
    }

    if (reqPath.startsWith("/three/")) {
      const rel = reqPath.slice("/three/".length);
      const target = path.resolve(THREE_DIR, rel);
      if (target.startsWith(THREE_DIR + path.sep) && fs.existsSync(target)) {
        res.writeHead(200, { "Content-Type": "application/javascript" });
        res.end(fs.readFileSync(target));
        return;
      }
    }
    res.writeHead(404);
    res.end("Not found");
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 3199;
      resolve({
        url: `http://127.0.0.1:${port}/sandbox`,
        close: () => server.close(),
      });
    });
  });
}

const TARGETS: CarTarget[] = [
  {
    slug: "ford-f150-lightning-supertruck",
    name: "FORD F-150 LIGHTNING SUPERTRUCK",
    modelNumber: "JJL92-N7C5",
    photosDir: "data/ford-f150-lightning-supertruck",
    refsDir: "work/ford-f150-lightning-supertruck/refs",
  },
  {
    slug: "kool-kombi-80th",
    name: "Hot Wheels Kool Kombi 80th Anniversary",
    modelNumber: "HXD63",
    photosDir: "data/kool-kombi-80th",
    refsDir: "work/kool-kombi-80th/refs",
  },
  {
    slug: "the-dark-knight-batmobile",
    name: "THE DARK KNIGHT BATMOBILE",
    modelNumber: "JJL13-N7C5",
    refsDir: "work/the-dark-knight-batmobile/refs",
  },
];

async function main() {
  const onlySlug = process.argv.find((a) => a.startsWith("--slug="))?.split("=")[1]
    || (process.argv.indexOf("--slug") >= 0 ? process.argv[process.argv.indexOf("--slug") + 1] : undefined);
  const activeTargets = onlySlug ? TARGETS.filter((t) => t.slug === onlySlug) : TARGETS;
  if (activeTargets.length === 0) {
    throw new Error(`No matching target for --slug=${onlySlug}`);
  }
  const srv = await startThreeAssetServer();
  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader"],
  });
  try {
    const page = await browser.newPage();
    await page.goto(srv.url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean((window as unknown as { __sandboxReady?: boolean }).__sandboxReady));

    for (const target of activeTargets) {
      const photos = loadLabeledPhotos(target);
      const userCount = photos.filter((p) => !p.isOnlineRef).length;
      console.log(`\n=== Generating Three.js model for ${target.slug} (${photos.length} photos) ===`);
      let gen = await generateThreeCarBuilder({
        name: target.name,
        modelNumber: target.modelNumber,
        photos,
      });

      let compiled: { bytes: number[]; triCount: number; dimsMm: { length: number; width: number; height: number } };
      try {
        compiled = await page.evaluate(async (code) => {
          return await (window as unknown as { __compileCar: (c: string) => Promise<{ bytes: number[]; triCount: number; dimsMm: { length: number; width: number; height: number } }> }).__compileCar(code);
        }, gen.builderCode);
      } catch (err) {
        console.warn(`Repairing ${target.slug} after compile error:`, err);
        gen = await generateThreeCarBuilder({
          name: target.name,
          modelNumber: target.modelNumber,
          photos,
          priorError: err instanceof Error ? err.message : String(err),
          priorCode: gen.builderCode,
        });
        compiled = await page.evaluate(async (code) => {
          return await (window as unknown as { __compileCar: (c: string) => Promise<{ bytes: number[]; triCount: number; dimsMm: { length: number; width: number; height: number } }> }).__compileCar(code);
        }, gen.builderCode);
      }

      const manifest: CarManifest = {
        schemaVersion: 1,
        slug: target.slug,
        name: gen.metadata.name,
        casting: gen.metadata.casting,
        modelNumber: gen.metadata.modelNumber || target.modelNumber,
        dimensionsMm: compiled.dimsMm,
        parts: gen.metadata.parts,
        glbPath: "model.glb",
        sourcePhotoCount: userCount,
        createdAt: new Date().toISOString(),
        generator: `threejs-${gen.modelUsed}`,
      };

      const glbBytes = new Uint8Array(compiled.bytes);
      writeLibraryModelAtomic(
        target.slug,
        manifest,
        glbBytes,
        path.resolve(ROOT_DIR, "library"),
        gen.builderCode,
      );
      console.log(
        `Built ${target.slug} -> ${compiled.triCount} triangles, ${compiled.dimsMm.length}x${compiled.dimsMm.width}x${compiled.dimsMm.height} mm, ${glbBytes.byteLength} bytes (${gen.modelUsed})`,
      );
    }
  } finally {
    await browser.close();
    srv.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
