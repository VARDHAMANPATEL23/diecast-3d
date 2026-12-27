"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AiProviderSettingsPanel } from "@/components/AiProviderSettings";
import { apiUrl, buildAiHeaders } from "@/lib/aiSettings";
import type { CarManifest } from "@/lib/library";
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
  const [buildMode, setBuildMode] = useState<"edition_livery" | "clean_base">("edition_livery");
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStatus("Analyzing photos & synthesizing Three.js CAD builder...");
    try {
      const form = new FormData();
      if (name.trim()) form.append("name", name.trim());
      if (modelNumber.trim()) form.append("modelNumber", modelNumber.trim());
      if (defaultSlug.trim()) form.append("slug", defaultSlug.trim());
      form.append("buildMode", buildMode);
      for (const f of files) {
        form.append("photos", f);
      }

      const externalBackend = apiUrl("/api/generate") !== "/api/generate";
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

      // Three.js-native Direct Code-Gen -> Isolated Compiler -> GLTFExporter -> Library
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
        compiled = await compileThreeBuilderToGlb(codeToCompile);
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
        compiled = await compileThreeBuilderToGlb(codeToCompile);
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
      const saveForm = new FormData();
      saveForm.append("slug", genData.slug);
      saveForm.append("manifest", JSON.stringify(manifest));
      saveForm.append("glb", new Blob([compiled.glb.buffer as ArrayBuffer], { type: "model/gltf-binary" }), "model.glb");
      saveForm.append("builderCode", codeToCompile);

      const saveRes = await fetch("/api/models", { method: "POST", body: saveForm });
      const saved = (await saveRes.json()) as { manifest?: CarManifest; error?: string };
      if (!saveRes.ok || !saved.manifest) {
        setError(saved.error || "Failed to save compiled GLB model.");
        setStatus(null);
        return;
      }

      setStatus(`Compiled ${compiled.validation.triangleCount} triangles to glTF 2.0.`);
      if (onGenerated) {
        onGenerated(saved.manifest);
      } else {
        router.push(`/car/${saved.manifest.slug}`);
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
        <span className="text-[14px] text-[var(--muted)]">Casting &amp; livery mode</span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setBuildMode("edition_livery")}
            className={`px-3 py-2 text-left text-[13px] font-medium ${buildMode === "edition_livery" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Edition decals
          </button>
          <button
            type="button"
            onClick={() => setBuildMode("clean_base")}
            className={`px-3 py-2 text-left text-[13px] font-medium ${buildMode === "clean_base" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Clean base (mod in Garage)
          </button>
        </div>
      </div>

      <AiProviderSettingsPanel />

      <button
        type="submit"
        disabled={busy || (!name.trim() && !modelNumber.trim() && files.length === 0)}
        className="ui-btn h-12 w-full text-[16px] font-medium disabled:opacity-50"
      >
        {busy ? "Generating 3D GLB..." : "Generate 3D Model"}
      </button>

      {status ? <p className="text-[14px] text-[var(--accent)]">{status}</p> : null}
      {error ? (
        <p className="text-[14px] text-[#f0a899]" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
