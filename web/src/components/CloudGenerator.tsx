"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AiProviderSettingsPanel } from "@/components/AiProviderSettings";
import { apiUrl, buildAiHeaders, loadVaultSettings } from "@/lib/aiSettings";
import { saveBrowserModel } from "@/lib/browserModels";
import type { CarManifest } from "@/lib/library";
import {
  buildFromOrthographicPlan,
  prepareOrthographicPlan,
  type AgentTraceEntry,
  type OrchestratedBuildOutput,
  type OrthographicPlanOutput,
} from "@/lib/orchestratorRunner";
import { renderOrthographicPanelSvg } from "@/lib/orthographicPanelSvg";
import type { ThreeCarMetadata } from "@/lib/threeFramework";
import { compileThreeBuilderToGlb } from "@/lib/threeSandbox";

interface CloudGeneratorProps {
  defaultName?: string;
  defaultModelNumber?: string;
  defaultSlug?: string;
  onGenerated?: (manifest: CarManifest) => void;
}

export function CloudGenerator({
  defaultName = "THE DARK KNIGHT BATMOBILE",
  defaultModelNumber = "JJL13-N7C5",
  defaultSlug = "",
  onGenerated,
}: CloudGeneratorProps) {
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [modelNumber, setModelNumber] = useState(defaultModelNumber);
  const [mode, setMode] = useState<"spec" | "photos">("spec");
  const [pipelineMode, setPipelineMode] = useState<"multi" | "single">("multi");
  const [buildMode, setBuildMode] = useState<"edition_livery" | "clean_base" | "white_clay">("edition_livery");
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [trace, setTrace] = useState<AgentTraceEntry[]>([]);
  const [pendingPlan, setPendingPlan] = useState<{
    plan: OrthographicPlanOutput;
    svgUrl: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const persistCompiledModel = async (opts: {
    slug: string;
    manifest: CarManifest;
    glb: Uint8Array;
    builderCode: string;
    preferBrowserOnly: boolean;
  }) => {
    // Always store locally in IndexedDB/browser storage so Hosted serverless users never lose builds
    await saveBrowserModel(opts.manifest, opts.glb, opts.builderCode);

    if (!opts.preferBrowserOnly) {
      try {
        const saveForm = new FormData();
        saveForm.append("slug", opts.slug);
        saveForm.append("manifest", JSON.stringify(opts.manifest));
        saveForm.append(
          "glb",
          new Blob([opts.glb.buffer as ArrayBuffer], { type: "model/gltf-binary" }),
          "model.glb",
        );
        saveForm.append("builderCode", opts.builderCode);
        const saveRes = await fetch("/api/models", { method: "POST", body: saveForm });
        if (saveRes.ok) {
          const saved = (await saveRes.json()) as { manifest?: CarManifest };
          if (saved.manifest) return saved.manifest;
        }
      } catch {
        // Ignore read-only disk on Vercel/hosted deployments; browser storage already persisted it
      }
    }
    return opts.manifest;
  };

  const finalizeOrchestratedOutput = async (
    out: OrchestratedBuildOutput,
    preferBrowserOnly: boolean,
  ) => {
    setTrace(out.trace);
    setStatus("Exporting binary .glb & saving to studio library...");
    const manifest: CarManifest = {
      schemaVersion: 1,
      slug: out.slug,
      name: out.metadata.name,
      casting: out.metadata.casting,
      modelNumber: out.metadata.modelNumber,
      dimensionsMm: out.compiled.validation.dimensionsMm,
      parts: out.metadata.parts,
      glbPath: "model.glb",
      sourcePhotoCount: out.sourcePhotoCount,
      createdAt: new Date().toISOString(),
      generator: `orchestrated-${out.critique ? `${out.critique.score}of10` : "three"}`,
    };
    const saved = await persistCompiledModel({
      slug: out.slug,
      manifest,
      glb: out.compiled.glb,
      builderCode: out.builderCode,
      preferBrowserOnly,
    });
    setPendingPlan(null);
    setStatus(`Compiled ${out.compiled.validation.triangleCount} triangles via multi-agent team.`);
    if (onGenerated) onGenerated(saved);
    else router.push(`/car/${saved.slug}`);
  };

  const handleConfirmBuild = async () => {
    if (!pendingPlan) return;
    setBusy(true);
    setError(null);
    setStatus("Building multi-section 3D model from confirmed orthographic panels...");
    try {
      const vault = loadVaultSettings();
      const out = await buildFromOrthographicPlan({
        vault,
        name,
        modelNumber,
        slug: defaultSlug,
        buildMode,
        files,
        plan: pendingPlan.plan,
        onProgress: (msg, t) => {
          setStatus(msg);
          setTrace(t);
        },
      });
      await finalizeOrchestratedOutput(out, vault.executionMode === "direct");
    } catch (err) {
      setError(err instanceof Error ? err.message : "3D model generation failed.");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setTrace([]);
    setStatus("Analyzing photos & web specs to synthesize orthographic blueprint panels...");
    try {
      const vault = loadVaultSettings();
      const externalBackend = apiUrl("/api/generate") !== "/api/generate";

      if (pipelineMode === "multi" && !externalBackend) {
        const plan = await prepareOrthographicPlan({
          vault,
          name,
          modelNumber,
          slug: defaultSlug,
          buildMode,
          files,
          onProgress: (msg, t) => {
            setStatus(msg);
            setTrace(t);
          },
        });
        setTrace(plan.trace);
        if (plan.blueprint) {
          setPendingPlan({
            plan,
            svgUrl: renderOrthographicPanelSvg(plan.blueprint),
          });
          setStatus("Orthographic panels ready — review & confirm proportions below to build the 3D model.");
          return;
        }
        const out = await buildFromOrthographicPlan({
          vault,
          name,
          modelNumber,
          slug: defaultSlug,
          buildMode,
          files,
          plan,
          onProgress: (msg, t) => {
            setStatus(msg);
            setTrace(t);
          },
        });
        await finalizeOrchestratedOutput(out, vault.executionMode === "direct");
        return;
      }

      const form = new FormData();
      if (name.trim()) form.append("name", name.trim());
      if (modelNumber.trim()) form.append("modelNumber", modelNumber.trim());
      if (defaultSlug.trim()) form.append("slug", defaultSlug.trim());
      form.append("buildMode", buildMode);
      for (const f of files) {
        form.append("photos", f);
      }

      if (externalBackend) {
        const res = await fetch(apiUrl("/api/generate"), {
          method: "POST",
          headers: buildAiHeaders(),
          body: form,
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || data.detail || "Cloud 3D generation failed.");
          setStatus(null);
          return;
        }
        let finalManifest: CarManifest | null = data.manifest ?? null;
        if (!finalManifest && data.jobId) {
          setStatus("Synthesizing 3D mesh & PBR textures on backend...");
          for (let i = 0; i < 90; i++) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            const poll = await fetch(apiUrl(`/api/jobs/${encodeURIComponent(data.jobId)}`), { cache: "no-store" });
            const job = await poll.json();
            if (job.status === "done" && job.manifest) {
              finalManifest = job.manifest;
              break;
            }
            if (job.status === "failed") {
              setError(job.error || "3D synthesis job failed.");
              setStatus(null);
              return;
            }
          }
        }
        if (!finalManifest) {
          setError("Timed out waiting for 3D model build job.");
          setStatus(null);
          return;
        }
        setStatus("Compiled glTF 2.0 binary mesh.");
        if (onGenerated) onGenerated(finalManifest);
        else router.push(`/car/${finalManifest.slug}`);
        return;
      }

      const res = await fetch("/api/generate-three", {
        method: "POST",
        headers: buildAiHeaders(),
        body: form,
      });
      const genData = (await res.json()) as {
        slug?: string;
        sourcePhotoCount?: number;
        metadata?: ThreeCarMetadata;
        builderCode?: string;
        modelUsed?: string;
        error?: string;
      };
      if (!res.ok || !genData.builderCode || !genData.metadata || !genData.slug) {
        setError(genData.error || "Three.js 3D generation failed.");
        setStatus(null);
        return;
      }

      let codeToCompile = genData.builderCode;
      let metadata = genData.metadata;
      let compiled;
      setStatus(`Building Three.js geometry (${genData.modelUsed || "cloud AI"})...`);
      try {
        compiled = await compileThreeBuilderToGlb(codeToCompile, {
          whiteClay: buildMode === "white_clay",
        });
      } catch (compileErr) {
        setStatus("Repairing Three.js geometry automatically...");
        const repairForm = new FormData();
        if (name.trim()) repairForm.append("name", name.trim());
        if (modelNumber.trim()) repairForm.append("modelNumber", modelNumber.trim());
        repairForm.append("slug", genData.slug);
        repairForm.append("buildMode", buildMode);
        repairForm.append("priorError", compileErr instanceof Error ? compileErr.message : String(compileErr));
        repairForm.append("priorCode", codeToCompile);
        for (const f of files) repairForm.append("photos", f);

        const repRes = await fetch("/api/generate-three", {
          method: "POST",
          headers: buildAiHeaders(),
          body: repairForm,
        });
        const repData = (await repRes.json()) as { metadata?: ThreeCarMetadata; builderCode?: string; error?: string };
        if (!repRes.ok || !repData.builderCode) {
          setError(repData.error || (compileErr instanceof Error ? compileErr.message : "Three.js compile failed."));
          setStatus(null);
          return;
        }
        codeToCompile = repData.builderCode;
        metadata = repData.metadata || metadata;
        compiled = await compileThreeBuilderToGlb(codeToCompile, {
          whiteClay: buildMode === "white_clay",
        });
      }

      setStatus("Exporting binary .glb & saving to library...");
      const manifest: CarManifest = {
        schemaVersion: 1,
        slug: genData.slug,
        name: metadata.name,
        casting: metadata.casting,
        modelNumber: metadata.modelNumber,
        dimensionsMm: compiled.validation.dimensionsMm,
        parts: metadata.parts,
        glbPath: "model.glb",
        sourcePhotoCount: genData.sourcePhotoCount ?? files.length,
        createdAt: new Date().toISOString(),
        generator: `threejs-${genData.modelUsed || "gemini"}`,
      };
      const saved = await persistCompiledModel({
        slug: genData.slug,
        manifest,
        glb: compiled.glb,
        builderCode: codeToCompile,
        preferBrowserOnly: false,
      });

      setStatus(`Compiled ${compiled.validation.triangleCount} triangles to glTF 2.0.`);
      if (onGenerated) {
        onGenerated(saved);
      } else {
        router.push(`/car/${saved.slug}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during 3D build.");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form data-ui onSubmit={handleSubmit} className="ui-dialog flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[16px] font-medium text-[var(--ink)]">Build 3D model via Cloud AI</span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setMode("spec")}
            className={`px-2.5 py-1 text-[14px] font-medium ${mode === "spec" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Casting code
          </button>
          <button
            type="button"
            onClick={() => setMode("photos")}
            className={`px-2.5 py-1 text-[14px] font-medium ${mode === "photos" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Upload photos
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="gen-car-name" className="text-[14px] text-[var(--muted)]">
          Diecast car name
        </label>
        <input
          id="gen-car-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. THE DARK KNIGHT BATMOBILE"
          className="ui-input px-3 py-2 text-[16px]"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="gen-model-no" className="text-[14px] text-[var(--muted)]">
          Product / casting number
        </label>
        <input
          id="gen-model-no"
          type="text"
          value={modelNumber}
          onChange={(e) => setModelNumber(e.target.value)}
          placeholder="e.g. JJL13-N7C5"
          className="ui-input px-3 py-2 text-[16px]"
        />
      </div>

      {mode === "photos" ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="gen-photos" className="text-[14px] text-[var(--muted)]">
            Car angles (JPG or PNG, up to 8 MB each)
          </label>
          <input
            id="gen-photos"
            type="file"
            multiple
            accept="image/jpeg,image/png"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            className="ui-input px-3 py-2 text-[14px]"
          />
          {files.length > 0 ? (
            <span className="text-[14px] text-[var(--muted)]">{files.length} photo(s) attached</span>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] text-[var(--muted)]">Agent workflow</span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPipelineMode("multi")}
            className={`px-3 py-2 text-left text-[13px] font-medium ${pipelineMode === "multi" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Multi-agent team (Vision + Build + Critic)
          </button>
          <button
            type="button"
            onClick={() => setPipelineMode("single")}
            className={`px-3 py-2 text-left text-[13px] font-medium ${pipelineMode === "single" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Fast single model
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] text-[var(--muted)]">Casting &amp; livery mode</span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setBuildMode("white_clay")}
            className={`px-3 py-2 text-left text-[13px] font-medium ${buildMode === "white_clay" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            White plain 3D clay
          </button>
          <button
            type="button"
            onClick={() => setBuildMode("clean_base")}
            className={`px-3 py-2 text-left text-[13px] font-medium ${buildMode === "clean_base" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Clean base (mod in Garage)
          </button>
          <button
            type="button"
            onClick={() => setBuildMode("edition_livery")}
            className={`px-3 py-2 text-left text-[13px] font-medium ${buildMode === "edition_livery" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Edition decals
          </button>
        </div>
      </div>

      <AiProviderSettingsPanel />

      <button
        type="submit"
        disabled={busy || (!name.trim() && !modelNumber.trim() && files.length === 0)}
        className="ui-btn h-12 w-full text-[16px] font-medium disabled:opacity-50"
      >
        {busy
          ? "Working with agents..."
          : pipelineMode === "multi"
            ? "1. Generate orthographic panels"
            : "Generate 3D Model"}
      </button>

      {pendingPlan?.plan.blueprint ? (
        <div data-ui className="ui-panel flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14px] font-medium text-[var(--ink)]">
              Orthographic CAD panels ({pendingPlan.plan.blueprint.name})
            </span>
            <button
              type="button"
              onClick={() => setPendingPlan(null)}
              className="ui-btn-ghost px-2.5 py-1 text-[12px]"
            >
              Reset
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={pendingPlan.svgUrl}
            alt="Extracted 4-view orthographic blueprint panels"
            className="w-full rounded bg-[#13171d]"
          />
          <div className="text-[13px] text-[var(--muted)]">
            Dimensions: {pendingPlan.plan.blueprint.dimensionsMm.length} ×{" "}
            {pendingPlan.plan.blueprint.dimensionsMm.width} ×{" "}
            {pendingPlan.plan.blueprint.dimensionsMm.height} mm · Wheelbase:{" "}
            {pendingPlan.plan.blueprint.wheelbaseMm} mm
            {pendingPlan.plan.dimensionsHint ? ` · Web ref: ${pendingPlan.plan.dimensionsHint}` : ""}
          </div>
          {pendingPlan.plan.blueprint.keyFeatures.length > 0 ? (
            <p className="text-[13px] text-[var(--muted)]">
              Detected features: {pendingPlan.plan.blueprint.keyFeatures.slice(0, 6).join(", ")}
            </p>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirmBuild}
            className="ui-btn h-11 w-full text-[15px] font-medium disabled:opacity-50"
          >
            {busy ? "Building 3D model..." : "2. Confirm panels & build 3D model"}
          </button>
        </div>
      ) : null}

      {status ? <p className="text-[14px] text-[var(--accent)]">{status}</p> : null}
      {trace.length > 0 ? (
        <ul className="flex flex-col gap-1 text-[13px] text-[var(--muted)]">
          {trace.map((item, idx) => (
            <li key={`${item.step}-${idx}`}>
              <strong className="font-medium text-[var(--ink)]">{item.step}</strong> ({item.provider}: {item.model},{" "}
              {item.latencyMs}ms) — {item.summary}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className="text-[14px] text-[#f0a899]" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
