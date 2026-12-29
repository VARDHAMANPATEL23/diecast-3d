"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
        // Ignore read-only disk on hosted deployments; browser storage already persisted it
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
    <Card data-ui className="border-border bg-card text-card-foreground">
      <CardHeader className="items-center">
        <CardTitle className="text-base font-medium">Build 3D model via Cloud AI</CardTitle>
        <CardAction>
          <div className="flex gap-1">
            <Button
              type="button"
              size="sm"
              variant={mode === "spec" ? "default" : "secondary"}
              onClick={() => setMode("spec")}
            >
              Casting code
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "photos" ? "default" : "secondary"}
              onClick={() => setMode("photos")}
            >
              Upload photos
            </Button>
          </div>
        </CardAction>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="gen-car-name" className="text-sm text-muted-foreground">
              Diecast car name
            </Label>
            <Input
              id="gen-car-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. THE DARK KNIGHT BATMOBILE"
              className="h-10 text-base"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="gen-model-no" className="text-sm text-muted-foreground">
              Product / casting number
            </Label>
            <Input
              id="gen-model-no"
              type="text"
              value={modelNumber}
              onChange={(e) => setModelNumber(e.target.value)}
              placeholder="e.g. JJL13-N7C5"
              className="h-10 text-base"
            />
          </div>

          {mode === "photos" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="gen-photos" className="text-sm text-muted-foreground">
                Car angles (JPG or PNG, up to 8 MB each)
              </Label>
              <Input
                id="gen-photos"
                type="file"
                multiple
                accept="image/jpeg,image/png"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                className="h-10 cursor-pointer"
              />
              {files.length > 0 ? (
                <span className="text-sm text-muted-foreground">{files.length} photo(s) attached</span>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label className="text-sm text-muted-foreground">Agent workflow</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={pipelineMode === "multi" ? "default" : "secondary"}
                className="h-auto justify-start py-2 text-left whitespace-normal"
                onClick={() => setPipelineMode("multi")}
              >
                Multi-agent team (Vision + Build + Critic)
              </Button>
              <Button
                type="button"
                variant={pipelineMode === "single" ? "default" : "secondary"}
                className="h-auto justify-start py-2 text-left whitespace-normal"
                onClick={() => setPipelineMode("single")}
              >
                Fast single model
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-sm text-muted-foreground">Casting &amp; livery mode</Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button
                type="button"
                variant={buildMode === "white_clay" ? "default" : "secondary"}
                className="h-auto justify-start py-2 text-left whitespace-normal"
                onClick={() => setBuildMode("white_clay")}
              >
                White plain 3D clay
              </Button>
              <Button
                type="button"
                variant={buildMode === "clean_base" ? "default" : "secondary"}
                className="h-auto justify-start py-2 text-left whitespace-normal"
                onClick={() => setBuildMode("clean_base")}
              >
                Clean base (mod in Garage)
              </Button>
              <Button
                type="button"
                variant={buildMode === "edition_livery" ? "default" : "secondary"}
                className="h-auto justify-start py-2 text-left whitespace-normal"
                onClick={() => setBuildMode("edition_livery")}
              >
                Edition decals
              </Button>
            </div>
          </div>

          <AiProviderSettingsPanel />

          <Button
            type="submit"
            size="lg"
            disabled={busy || (!name.trim() && !modelNumber.trim() && files.length === 0)}
            className="h-11 w-full text-base"
          >
            {busy
              ? "Working with agents..."
              : pipelineMode === "multi"
                ? "1. Generate orthographic panels"
                : "Generate 3D Model"}
          </Button>

          {pendingPlan?.plan.blueprint ? (
            <Card data-ui className="border-border bg-secondary/40">
              <CardHeader className="items-center">
                <CardTitle className="text-sm font-medium">
                  Orthographic CAD panels ({pendingPlan.plan.blueprint.name})
                </CardTitle>
                <CardAction>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setPendingPlan(null)}
                  >
                    Reset
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pendingPlan.svgUrl}
                  alt="Extracted 4-view orthographic blueprint panels"
                  className="w-full rounded bg-[#13171d]"
                />
                <div className="text-xs text-muted-foreground">
                  Dimensions: {pendingPlan.plan.blueprint.dimensionsMm.length} ×{" "}
                  {pendingPlan.plan.blueprint.dimensionsMm.width} ×{" "}
                  {pendingPlan.plan.blueprint.dimensionsMm.height} mm · Wheelbase:{" "}
                  {pendingPlan.plan.blueprint.wheelbaseMm} mm
                  {pendingPlan.plan.dimensionsHint ? ` · Web ref: ${pendingPlan.plan.dimensionsHint}` : ""}
                </div>
                {pendingPlan.plan.blueprint.keyFeatures.length > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Detected features: {pendingPlan.plan.blueprint.keyFeatures.slice(0, 6).join(", ")}
                  </p>
                ) : null}
                <Button
                  type="button"
                  size="lg"
                  disabled={busy}
                  onClick={handleConfirmBuild}
                  className="h-11 w-full"
                >
                  {busy ? "Building 3D model..." : "2. Confirm panels & build 3D model"}
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {status ? <p className="text-sm text-primary">{status}</p> : null}
          {trace.length > 0 ? (
            <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
              {trace.map((item, idx) => (
                <li key={`${item.step}-${idx}`}>
                  <strong className="font-medium text-foreground">{item.step}</strong> ({item.provider}: {item.model},{" "}
                  {item.latencyMs}ms) — {item.summary}
                </li>
              ))}
            </ul>
          ) : null}
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
