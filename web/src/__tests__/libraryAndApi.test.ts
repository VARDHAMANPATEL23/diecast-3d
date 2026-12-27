import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseManifest } from "@/lib/library";
import { GET as getModel } from "@/app/api/models/[slug]/route";
import { GET as getModels, POST as saveModel } from "@/app/api/models/route";
import { GET as getModelGlb } from "@/app/api/models/[slug]/glb/route";
import { POST as generateModel } from "@/app/api/generate/route";
import { POST as generateThreeModel } from "@/app/api/generate-three/route";
import * as geminiMod from "@/lib/gemini";
import * as threeCodeGenMod from "@/lib/threeCodeGen";

describe("library and model APIs", () => {
  const prevLibDir = process.env.LIBRARY_DIR;

  afterEach(() => {
    if (prevLibDir === undefined) {
      delete process.env.LIBRARY_DIR;
    } else {
      process.env.LIBRARY_DIR = prevLibDir;
    }
    vi.restoreAllMocks();
  });

  it("rejects manifest with wrong schemaVersion", () => {
    expect(() =>
      parseManifest({
        schemaVersion: 2,
        slug: "batmobile",
        name: "Batmobile",
        dimensionsMm: { length: 70, width: 30, height: 20 },
        parts: [{ name: "body", recolorable: true }],
      }),
    ).toThrow(/schemaVersion/);
  });

  it("serves 200 for existing fixture slug, 404 for unknown, 400 for traversal slug", async () => {
    const tmpLib = fs.mkdtempSync(path.join(os.tmpdir(), "diecast-lib-"));
    process.env.LIBRARY_DIR = tmpLib;
    const carDir = path.join(tmpLib, "sample-car");
    fs.mkdirSync(carDir, { recursive: true });
    fs.writeFileSync(path.join(carDir, "model.glb"), new Uint8Array([0x67, 0x6c, 0x54, 0x46]));
    fs.writeFileSync(
      path.join(carDir, "manifest.json"),
      JSON.stringify({
        schemaVersion: 1,
        slug: "sample-car",
        name: "Sample Car",
        casting: "Sample",
        modelNumber: "SMP01",
        dimensionsMm: { length: 70, width: 30, height: 20 },
        parts: [{ name: "body", recolorable: true }],
        glbPath: "model.glb",
        sourcePhotoCount: 0,
        createdAt: "2026-12-26T00:00:00Z",
      }),
    );

    const okRes = await getModel(new Request("http://localhost/api/models/sample-car"), {
      params: Promise.resolve({ slug: "sample-car" }),
    });
    expect(okRes.status).toBe(200);

    const okGlb = await getModelGlb(new Request("http://localhost/api/models/sample-car/glb"), {
      params: Promise.resolve({ slug: "sample-car" }),
    });
    expect(okGlb.status).toBe(200);
    expect(okGlb.headers.get("content-type")).toBe("model/gltf-binary");

    const missingRes = await getModel(new Request("http://localhost/api/models/missing-car"), {
      params: Promise.resolve({ slug: "missing-car" }),
    });
    expect(missingRes.status).toBe(404);

    const badRes = await getModel(new Request("http://localhost/api/models/.."), {
      params: Promise.resolve({ slug: "../etc" }),
    });
    expect(badRes.status).toBe(400);

    fs.rmSync(tmpLib, { recursive: true, force: true });
  });

  it("POST /api/generate calls Gemini and writes GLB + manifest", async () => {
    const tmpLib = fs.mkdtempSync(path.join(os.tmpdir(), "diecast-gen-"));
    process.env.LIBRARY_DIR = tmpLib;

    vi.spyOn(geminiMod, "generateCarMeshSpec").mockResolvedValue({
      name: "THE DARK KNIGHT BATMOBILE",
      casting: "Tumbler",
      modelNumber: "JJL13-N7C5",
      dimensionsMm: { length: 75, width: 34, height: 21 },
      parts: [
        {
          name: "body",
          recolorable: true,
          material: { baseColorHex: "#1f2328", metallic: 0.5, roughness: 0.4 },
          primitives: [{ kind: "box", size: [30, 15, 70], offset: [0, 10, 0] }],
        },
      ],
    });

    const res = await generateModel(
      new Request("http://localhost/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "THE DARK KNIGHT BATMOBILE",
          modelNumber: "JJL13-N7C5",
          slug: "the-dark-knight-batmobile",
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.manifest.slug).toBe("the-dark-knight-batmobile");
    expect(body.glbUrl).toBe("/api/models/the-dark-knight-batmobile/glb");
    expect(fs.existsSync(path.join(tmpLib, "the-dark-knight-batmobile", "model.glb"))).toBe(true);

    fs.rmSync(tmpLib, { recursive: true, force: true });
  });

  it("POST /api/generate-three and POST /api/models handle Three.js code-gen and atomic save", async () => {
    const tmpLib = fs.mkdtempSync(path.join(os.tmpdir(), "diecast-three-"));
    process.env.LIBRARY_DIR = tmpLib;

    vi.spyOn(threeCodeGenMod, "generateThreeCarBuilder").mockResolvedValue({
      metadata: {
        name: "Ford F-150 Lightning SuperTruck",
        casting: "F-150 SuperTruck",
        modelNumber: "JJL92-N7C5",
        dimensionsMm: { length: 76, width: 35, height: 24 },
        parts: [
          { name: "body", recolorable: true },
          { name: "glass", recolorable: false },
        ],
      },
      builderCode: "function buildCar(THREE, H) { return H.finalizeCar({}); }",
      modelUsed: "gemini-2.5-flash",
    });

    const genRes = await generateThreeModel(
      new Request("http://localhost/api/generate-three", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Ford F-150 Lightning SuperTruck", modelNumber: "JJL92-N7C5" }),
      }),
    );
    expect(genRes.status).toBe(200);
    const genJson = await genRes.json();
    expect(genJson.slug).toBe("ford-f-150-lightning-supertruck");
    expect(genJson.builderCode).toContain("function buildCar");

    const manifest = {
      schemaVersion: 1,
      slug: "ford-f150-lightning-supertruck",
      name: "Ford F-150 Lightning SuperTruck",
      casting: "F-150 SuperTruck",
      modelNumber: "JJL92-N7C5",
      dimensionsMm: { length: 76, width: 35, height: 24 },
      parts: [{ name: "body", recolorable: true }],
      glbPath: "model.glb",
      sourcePhotoCount: 2,
      createdAt: "2026-12-27T00:00:00Z",
      generator: "threejs-gemini-2.5-flash",
    };
    const fakeGlb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 16, 0, 0, 0, 0, 0, 0, 0]);
    const saveReq = {
      formData: async () => ({
        get: (k: string) => {
          if (k === "slug") return "ford-f150-lightning-supertruck";
          if (k === "manifest") return JSON.stringify(manifest);
          if (k === "builderCode") return "function buildCar(THREE, H) { return H.finalizeCar({}); }";
          if (k === "glb") return { size: fakeGlb.byteLength, arrayBuffer: async () => fakeGlb.buffer };
          return null;
        },
      }),
    } as unknown as Request;

    const saveRes = await saveModel(saveReq);
    expect(saveRes.status).toBe(200);
    expect(fs.existsSync(path.join(tmpLib, "ford-f150-lightning-supertruck", "builder.js"))).toBe(true);

    const listRes = await getModels();
    const listJson = await listRes.json();
    expect(listJson.models).toHaveLength(1);

    fs.rmSync(tmpLib, { recursive: true, force: true });
  });
});
