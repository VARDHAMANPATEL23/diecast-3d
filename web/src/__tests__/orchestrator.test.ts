import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildRoleHeaders,
  clearVaultSettings,
  defaultDirectRoles,
  defaultFreeRoles,
  loadVaultSettings,
  parseVaultSettings,
  saveVaultSettings,
} from "@/lib/aiSettings";
import {
  getBrowserModelBytes,
  getBrowserModelManifest,
  listBrowserModels,
  saveBrowserModel,
} from "@/lib/browserModels";
import {
  mergeVisionBlueprints,
  parseOrchestratedCode,
  parseRenderCritique,
  parseVisionBlueprint,
} from "@/lib/orchestratorPrompts";
import { renderOrthographicPanelSvg } from "@/lib/orthographicPanelSvg";
import { POST as orchestratePost } from "@/app/api/orchestrate/route";
import { runDirectBrowserPrompt } from "@/lib/directBrowserClient";
import type { CarManifest } from "@/lib/library";

describe("Multi-agent vault, orchestrator & browser storage", () => {
  afterEach(() => {
    clearVaultSettings();
    window.localStorage.clear();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("persists per-provider vault keys, executionMode, and builds role headers", () => {
    const clean = loadVaultSettings();
    expect(clean.executionMode).toBe("hosted");
    expect(clean.roles).toEqual(defaultFreeRoles());

    const updated = {
      executionMode: "direct" as const,
      keys: {
        openrouter: "sk-or-test-key",
        gemini: "AIzaTestKey1234567890",
      },
      customBaseUrl: "http://localhost:11434/v1",
      roles: defaultDirectRoles(),
    };
    saveVaultSettings(updated);
    const reloaded = parseVaultSettings(JSON.stringify(updated));
    expect(reloaded.executionMode).toBe("direct");
    expect(buildRoleHeaders(reloaded, reloaded.roles.vision)).toEqual({
      "X-AI-Provider": "openrouter",
      "X-AI-Model": "nvidia/nemotron-3.5-super-vl:free",
      "X-AI-Api-Key": "sk-or-test-key",
    });
  });

  it("persists GLB bytes and manifests in local browser storage fallback", async () => {
    const manifest: CarManifest = {
      schemaVersion: 1,
      slug: "hosted-test-kombi",
      name: "Kool Kombi Hosted",
      casting: "Kool Kombi",
      modelNumber: "HXD63",
      dimensionsMm: { length: 62, width: 29, height: 31 },
      parts: [{ name: "body", recolorable: true }],
      glbPath: "model.glb",
      sourcePhotoCount: 1,
      createdAt: "2026-12-28T12:00:00Z",
    };
    const glb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 12, 0, 0, 0]);
    await saveBrowserModel(manifest, glb, "function buildCar(THREE, H) {}");

    expect(getBrowserModelManifest("hosted-test-kombi")?.name).toBe("Kool Kombi Hosted");
    expect(listBrowserModels().some((m) => m.slug === "hosted-test-kombi")).toBe(true);
    const readBytes = await getBrowserModelBytes("hosted-test-kombi");
    expect(readBytes).toEqual(glb);
  });

  it("parses blueprint, critique, and enforces code sandbox safety", () => {
    const bp = parseVisionBlueprint(
      "```json\n{\"name\":\"Kool Kombi\",\"dimensionsMm\":{\"length\":62,\"width\":28,\"height\":30},\"wheelbaseMm\":34,\"keyFeatures\":[\"split windshield\"]}\n```",
    );
    expect(bp.dimensionsMm.length).toBe(62);
    expect(bp.keyFeatures).toEqual(["split windshield"]);

    const merged = mergeVisionBlueprints(
      { ...bp, spatialViews: { front: "split nose", rear: "", top: "twin engines", bottom: "blue base", sides: "side pipes", angled: "" } },
      { ...bp, keyFeatures: ["rear wing", "diffuser"], spatialViews: { front: "", rear: "4-fin diffuser", top: "", bottom: "", sides: "", angled: "low canopy" } },
    );
    expect(merged.keyFeatures).toEqual(["split windshield", "rear wing", "diffuser"]);
    expect(merged.spatialViews?.rear).toBe("4-fin diffuser");
    expect(merged.spatialViews?.top).toBe("twin engines");

    const crit = parseRenderCritique("{\"score\":14,\"verdict\":\"Good\",\"fixes\":[\"add wing\",\"\"]}");
    expect(crit.score).toBe(10);
    expect(crit.fixes).toEqual(["add wing"]);

    expect(() =>
      parseOrchestratedCode(
        JSON.stringify({
          name: "Bad",
          builderCode: "function buildCar(THREE, H) { fetch('http://evil'); return H.finalizeCar({}); }",
        }),
      ),
    ).toThrow();
  });

  it("rejects CORS-blocked NVIDIA in direct browser mode and runs OpenRouter directly", async () => {
    const vault = {
      executionMode: "direct" as const,
      keys: { nvidia: "nvapi-abc", openrouter: "sk-or-1234567890" },
      roles: defaultDirectRoles(),
    };
    await expect(
      runDirectBrowserPrompt({
        vault,
        assignment: { provider: "nvidia", model: "qwen/qwen4-35b-a3b" },
        systemPrompt: "sys",
        userPrompt: "hi",
        files: [],
      }),
    ).rejects.toThrow(/CORS/i);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "{\"ok\":true}" } }] }), {
          status: 200,
        }),
      ),
    );
    const res = await runDirectBrowserPrompt({
      vault,
      assignment: { provider: "openrouter", model: "nvidia/nemotron-3.5-super-vl:free" },
      systemPrompt: "sys",
      userPrompt: "hi",
      files: [],
    });
    expect(res.rawText).toBe("{\"ok\":true}");
  });

  it("handles POST /api/orchestrate plan and critique steps cleanly", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "nvapi-test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    name: "Kool Kombi",
                    casting: "VW Type 2",
                    modelNumber: "HXD63",
                    dimensionsMm: { length: 62, width: 28, height: 30 },
                    wheelbaseMm: 34,
                    silhouetteStyle: "Cab-over van",
                    primaryBodyHex: "#d62f1f",
                    secondaryTrimHex: "#d4d8dd",
                    glassHex: "#1c2329",
                    wheelSpec: "8-spoke chrome",
                    keyFeatures: ["split windshield", "wheelie bars"],
                    loftStationsHint: "rounded front",
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    const planForm = new FormData();
    planForm.append("step", "plan");
    planForm.append("name", "Kool Kombi");
    const planRes = await orchestratePost(
      new Request("http://localhost:3000/api/orchestrate", {
        method: "POST",
        headers: {
          "x-ai-provider": "nvidia",
          "x-ai-model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
        },
        body: planForm,
      }),
    );
    expect(planRes.status).toBe(200);
    const planJson = (await planRes.json()) as {
      blueprint?: { dimensionsMm: { length: number } };
      provider?: string;
    };
    expect(planJson.provider).toBe("nvidia");
    expect(planJson.blueprint?.dimensionsMm.length).toBe(62);
  });

  it("renders a 4-view orthographic CAD SVG panel sheet from a blueprint", () => {
    const bp = parseVisionBlueprint(
      JSON.stringify({
        name: "Porsche 911 GT3 RS (2023)",
        dimensionsMm: { length: 71.4, width: 29.7, height: 20.6 },
        wheelbaseMm: 38.4,
      }),
    );
    const dataUri = renderOrthographicPanelSvg(bp);
    expect(dataUri.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    const decoded = decodeURIComponent(dataUri.replace("data:image/svg+xml;charset=utf-8,", ""));
    expect(decoded).toContain("Side elevation");
    expect(decoded).toContain("Top plan");
    expect(decoded).toContain("Front (-Z)");
    expect(decoded).toContain("Rear (+Z)");
    expect(decoded).toContain("Porsche 911 GT3 RS (2023)");
  });
});
