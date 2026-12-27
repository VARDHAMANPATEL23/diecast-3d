/**
 * Compare Gemini API configurations on `NISSAN MAXIMA DRIFT CAR` (JJK53-N7C5)
 * grounded with real 1981 Nissan/Datsun 810 Maxima external dimensions:
 *   1. nissan-maxima-flash-fast     (gemini-2.5-flash, thinkingBudget=0)
 *   2. nissan-maxima-flash-thinking (gemini-2.5-flash, thinkingBudget=16384)
 *   3. nissan-maxima-clean-base     (gemini-2.5-flash, thinkingBudget=16384, buildMode="clean_base")
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { generateThreeCarBuilder, type LabeledPhotoInput } from "../src/lib/threeCodeGen";
import { writeLibraryModelAtomic, type CarManifest } from "../src/lib/library";
import { THREE_HELPERS_SOURCE } from "../src/lib/threeFramework";
import { lookupVehicleDimensionsHint } from "../src/lib/wiki";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..", "..");
const THREE_DIR = path.resolve(SCRIPT_DIR, "..", "node_modules", "three");

function loadPhotos(): LabeledPhotoInput[] {
  const photos: LabeledPhotoInput[] = [];
  for (const [dirRel, isOnlineRef, limit] of [
    ["data/nissan-maxima-drift-car", false, 4],
    ["work/nissan-maxima-drift-car/refs", true, 3],
  ] as const) {
    const abs = path.resolve(ROOT_DIR, dirRel);
    if (!fs.existsSync(abs)) continue;
    for (const file of fs.readdirSync(abs).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort().slice(0, limit)) {
      photos.push({
        bytes: new Uint8Array(fs.readFileSync(path.join(abs, file))),
        mimeType: file.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg",
        isOnlineRef,
      });
    }
  }
  return photos;
}

function startServer(): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || "/").split("?")[0];
    if (reqPath === "/sandbox") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(`<!doctype html><html><head>
        <script type="importmap">
          { "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }
        </script>
      </head><body>
        <script type="module">
          import * as THREE from "three";
          import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
          ${THREE_HELPERS_SOURCE}
          window.__compileCar = async function (builderCode) {
            const H = createHelpers(THREE);
            const runner = new Function("THREE", "H", "window", "document", "fetch", "localStorage",
              '"use strict";\\n' + builderCode + '\\nreturn buildCar(THREE, H);');
            const root = runner(THREE, H, undefined, undefined, undefined, undefined);
            if (!root || !(root instanceof THREE.Object3D)) throw new Error("buildCar did not return Object3D");
            root.updateMatrixWorld(true);
            let triCount = 0;
            root.traverse((obj) => {
              if (obj.isMesh && obj.geometry && obj.geometry.attributes.position) {
                const p = obj.geometry.attributes.position;
                triCount += obj.geometry.index ? Math.floor(obj.geometry.index.count / 3) : Math.floor(p.count / 3);
              }
            });
            const box = new THREE.Box3().setFromObject(root);
            const sz = new THREE.Vector3();
            box.getSize(sz);
            const dimsMm = {
              length: Math.round(sz.z * 1000 * 100) / 100,
              width: Math.round(sz.x * 1000 * 100) / 100,
              height: Math.round(sz.y * 1000 * 100) / 100,
            };
            if (dimsMm.length < 20 || dimsMm.width < 10 || dimsMm.height < 5 || dimsMm.width > dimsMm.length * 0.72 || dimsMm.height > 42) {
              throw new Error("Invalid mm dimensions: " + JSON.stringify(dimsMm));
            }
            const exporter = new GLTFExporter();
            const glbBuffer = await new Promise((resolve, reject) => {
              exporter.parse(root, (r) => resolve(r), (e) => reject(e), { binary: true, onlyVisible: true });
            });
            return { bytes: Array.from(new Uint8Array(glbBuffer)), triCount, dimsMm };
          };
          window.__sandboxReady = true;
        </script>
      </body></html>`);
      return;
    }
    if (reqPath.startsWith("/three/")) {
      const target = path.resolve(THREE_DIR, reqPath.slice("/three/".length));
      if (target.startsWith(THREE_DIR + path.sep) && fs.existsSync(target)) {
        res.writeHead(200, { "Content-Type": "application/javascript" });
        res.end(fs.readFileSync(target));
        return;
      }
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ url: `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 3198}/sandbox`, close: () => server.close() });
    });
  });
}

async function main() {
  const photos = loadPhotos();
  const liveDimsHint = await lookupVehicleDimensionsHint("Nissan Maxima");
  const dimsHint =
    liveDimsHint ||
    "Real 1981 Datsun/Nissan 810 Maxima Station Wagon 1:64 targets: length=73.3mm (real 4690mm), width=25.9mm OEM / ~30.5mm widebody (real 1655mm), height=21.9mm (real 1400mm), wheelbase=41.0mm (real 2625mm).";
  console.log("Dimensions hint:", dimsHint);

  const runs = [
    {
      slug: "nissan-maxima-flash-fast",
      label: "Gemini 2.5 Flash (Fast, thinking=0)",
      thinkingBudget: 0,
      buildMode: "edition_livery" as const,
    },
    {
      slug: "nissan-maxima-flash-thinking",
      label: "Gemini 2.5 Flash (Reasoning, thinking=6144)",
      thinkingBudget: 6144,
      buildMode: "edition_livery" as const,
    },
    {
      slug: "nissan-maxima-clean-base",
      label: "Gemini 2.5 Flash (Clean OEM Base for Garage Modding)",
      thinkingBudget: 4096,
      buildMode: "clean_base" as const,
    },
  ];

  const srv = await startServer();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader"] });
  try {
    const page = await browser.newPage();
    await page.goto(srv.url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean((window as unknown as { __sandboxReady?: boolean }).__sandboxReady));

    for (const run of runs) {
      if (fs.existsSync(path.resolve(ROOT_DIR, "library", run.slug, "model.glb"))) {
        console.log(`Skipping already built ${run.slug}`);
        continue;
      }
      const t0 = Date.now();
      let gen = await generateThreeCarBuilder({
        name: "NISSAN MAXIMA DRIFT CAR",
        modelNumber: "JJK53-N7C5",
        photos,
        buildMode: run.buildMode,
        dimensionsHint: dimsHint,
        thinkingBudget: run.thinkingBudget,
      });
      let compiled: { bytes: number[]; triCount: number; dimsMm: { length: number; width: number; height: number } };
      try {
        compiled = await page.evaluate(
          (code) => (window as unknown as { __compileCar: (c: string) => Promise<{ bytes: number[]; triCount: number; dimsMm: { length: number; width: number; height: number } }> }).__compileCar(code),
          gen.builderCode,
        );
      } catch (err) {
        gen = await generateThreeCarBuilder({
          name: "NISSAN MAXIMA DRIFT CAR",
          modelNumber: "JJK53-N7C5",
          photos,
          buildMode: run.buildMode,
          dimensionsHint: dimsHint,
          thinkingBudget: run.thinkingBudget,
          priorError: err instanceof Error ? err.message : String(err),
          priorCode: gen.builderCode,
        });
        compiled = await page.evaluate(
          (code) => (window as unknown as { __compileCar: (c: string) => Promise<{ bytes: number[]; triCount: number; dimsMm: { length: number; width: number; height: number } }> }).__compileCar(code),
          gen.builderCode,
        );
      }
      const glbBytes = new Uint8Array(compiled.bytes);
      const manifest: CarManifest = {
        schemaVersion: 1,
        slug: run.slug,
        name: `Nissan Maxima Drift Car [${run.label}]`,
        casting: gen.metadata.casting,
        modelNumber: "JJK53-N7C5",
        dimensionsMm: compiled.dimsMm,
        parts: gen.metadata.parts,
        glbPath: "model.glb",
        sourcePhotoCount: photos.filter((p) => !p.isOnlineRef).length,
        createdAt: new Date().toISOString(),
        generator: `threejs-${run.slug}`,
      };
      writeLibraryModelAtomic(run.slug, manifest, glbBytes, path.resolve(ROOT_DIR, "library"), gen.builderCode);
      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`BUILT ${run.slug}: ${compiled.triCount} tris, ${compiled.dimsMm.length}x${compiled.dimsMm.width}x${compiled.dimsMm.height}mm, ${glbBytes.byteLength}B in ${sec}s`);
    }
  } finally {
    await browser.close();
    srv.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
