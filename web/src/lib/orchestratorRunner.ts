"use client";

import {
  apiUrl,
  buildRoleHeaders,
  PROVIDER_CATALOG,
  type AgentVaultSettings,
  type AiProviderId,
  type OrchestratorRole,
  type RoleAssignment,
} from "@/lib/aiSettings";
import { dataUrlToVisionPhoto, runDirectBrowserPrompt } from "@/lib/directBrowserClient";
import {
  buildCodeUserPrompt,
  buildCritiqueUserPrompt,
  buildPlanUserPrompt,
  mergeVisionBlueprints,
  ORCHESTRATOR_CODE_SYSTEM_PROMPT,
  parseOrchestratedCode,
  parseRenderCritique,
  parseVisionBlueprint,
  RENDER_CRITIC_SYSTEM_PROMPT,
  VISION_BLUEPRINT_SYSTEM_PROMPT,
  type RenderCritiqueResult,
  type VisionBlueprint,
} from "@/lib/orchestratorPrompts";
import type { ThreeCarMetadata } from "@/lib/threeFramework";
import { compileThreeBuilderToGlb, type CompiledThreeCar } from "@/lib/threeSandbox";

export interface AgentTraceEntry {
  role: OrchestratorRole;
  step: "plan" | "build" | "critique" | "patch";
  provider: string;
  model: string;
  latencyMs: number;
  summary: string;
}

export interface OrchestratedBuildOutput {
  slug: string;
  metadata: ThreeCarMetadata;
  builderCode: string;
  compiled: CompiledThreeCar;
  blueprint: VisionBlueprint | null;
  critique: RenderCritiqueResult | null;
  trace: AgentTraceEntry[];
  sourcePhotoCount: number;
}

function buildFallbackCandidates(
  primary: RoleAssignment,
  vault: AgentVaultSettings,
): RoleAssignment[] {
  const candidates: RoleAssignment[] = [primary];
  const orderedProviders: AiProviderId[] = ["gemini", "nvidia", "openrouter", "groq", "mistral", "openai", "anthropic", "xai", "custom"];
  for (const id of orderedProviders) {
    if (id === primary.provider) continue;
    if (vault.executionMode === "direct") {
      if (!PROVIDER_CATALOG[id].directCorsSupported) continue;
      if (!vault.keys[id]?.trim() && id !== "custom") continue;
    } else if (!vault.keys[id]?.trim() && id !== "gemini" && id !== "nvidia" && id !== "openrouter") {
      // In hosted mode, keep providers likely configured either in vault or server .env, plus any with user keys
      continue;
    }
    candidates.push({ provider: id, model: PROVIDER_CATALOG[id].defaultModel });
  }
  return candidates;
}

async function runHostedStep(opts: {
  vault: AgentVaultSettings;
  assignment: RoleAssignment;
  step: "plan" | "build" | "critique" | "patch";
  name: string;
  modelNumber: string;
  slug: string;
  buildMode: "edition_livery" | "clean_base" | "white_clay";
  files: File[];
  angleFocus?: string;
  blueprint?: VisionBlueprint | null;
  priorCode?: string;
  priorError?: string;
  fixes?: string[];
  previews?: Array<{ label: string; dataUrl: string }>;
}): Promise<Record<string, unknown>> {
  const form = new FormData();
  form.append("step", opts.step);
  if (opts.name.trim()) form.append("name", opts.name.trim());
  if (opts.modelNumber.trim()) form.append("modelNumber", opts.modelNumber.trim());
  if (opts.slug.trim()) form.append("slug", opts.slug.trim());
  form.append("buildMode", opts.buildMode);
  if (opts.angleFocus) form.append("angleFocus", opts.angleFocus);
  if (opts.blueprint) form.append("blueprint", JSON.stringify(opts.blueprint));
  if (opts.priorCode) form.append("priorCode", opts.priorCode);
  if (opts.priorError) form.append("priorError", opts.priorError);
  if (opts.fixes?.length) form.append("fixes", JSON.stringify(opts.fixes));
  if (opts.previews?.length) form.append("previews", JSON.stringify(opts.previews));
  for (const f of opts.files) form.append("photos", f);

  const res = await fetch(apiUrl("/api/orchestrate"), {
    method: "POST",
    headers: buildRoleHeaders(opts.vault, opts.assignment),
    body: form,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(data.error || `Orchestrator step '${opts.step}' failed.`));
  }
  return data;
}

async function executeWithRoleFallback<T>(
  role: OrchestratorRole,
  vault: AgentVaultSettings,
  runCandidate: (assignment: RoleAssignment) => Promise<T>,
): Promise<{ result: T; used: RoleAssignment }> {
  const list = buildFallbackCandidates(vault.roles[role], vault);
  let lastErr: unknown;
  for (const candidate of list) {
    try {
      const result = await runCandidate(candidate);
      return { result, used: candidate };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`All configured models failed for ${role} role.`);
}

export interface OrthographicPlanOutput {
  slug: string;
  blueprint: VisionBlueprint | null;
  dimensionsHint: string | null;
  trace: AgentTraceEntry[];
}

export async function prepareOrthographicPlan(opts: {
  vault: AgentVaultSettings;
  name: string;
  modelNumber: string;
  slug: string;
  buildMode: "edition_livery" | "clean_base" | "white_clay";
  files: File[];
  onProgress?: (msg: string, trace: AgentTraceEntry[]) => void;
}): Promise<OrthographicPlanOutput> {
  const trace: AgentTraceEntry[] = [];
  const notify = (msg: string) => opts.onProgress?.(msg, [...trace]);

  const runSinglePlanBatch = async (
    role: OrchestratorRole,
    batchFiles: File[],
    angleFocus?: string,
  ) =>
    executeWithRoleFallback(role, opts.vault, async (assignment) => {
      if (opts.vault.executionMode === "direct") {
        const res = await runDirectBrowserPrompt({
          vault: opts.vault,
          assignment,
          systemPrompt: VISION_BLUEPRINT_SYSTEM_PROMPT,
          userPrompt: buildPlanUserPrompt({
            name: opts.name || undefined,
            modelNumber: opts.modelNumber || undefined,
            angleFocus,
          }),
          files: batchFiles,
        });
        return {
          slug: opts.slug.trim() || "diecast-car",
          blueprint: parseVisionBlueprint(res.rawText, opts.name || "Diecast Car", opts.modelNumber),
          dimensionsHint: null,
          modelUsed: res.modelUsed,
          provider: res.provider,
        };
      }
      const data = await runHostedStep({
        vault: opts.vault,
        assignment,
        step: "plan",
        name: opts.name,
        modelNumber: opts.modelNumber,
        slug: opts.slug,
        buildMode: opts.buildMode,
        angleFocus,
        files: batchFiles,
      });
      return {
        slug: String(data.slug || opts.slug.trim() || "diecast-car"),
        blueprint: (data.blueprint as VisionBlueprint) || null,
        dimensionsHint: typeof data.dimensionsHint === "string" ? data.dimensionsHint : null,
        modelUsed: String(data.modelUsed || assignment.model),
        provider: String(data.provider || assignment.provider),
      };
    });

  notify(
    opts.files.length >= 4
      ? `Spatial Vision Workers inspecting ${opts.files.length} views & web specs in parallel...`
      : `Vision Analyst (${opts.vault.roles.vision.model}) extracting orthographic panels...`,
  );
  let blueprint: VisionBlueprint | null = null;
  let dimensionsHint: string | null = null;
  let resolvedSlug = opts.slug.trim() || "diecast-car";
  const tPlan = Date.now();
  try {
    if (opts.files.length >= 4) {
      const mid = Math.ceil(opts.files.length / 2);
      const [resA, resB] = await Promise.allSettled([
        runSinglePlanBatch(
          "vision",
          opts.files.slice(0, mid),
          "Primary orthogonal/profile views (bottom/top/side geometry, wheelbases, hood vents, cutouts)",
        ),
        runSinglePlanBatch(
          "critic",
          opts.files.slice(mid),
          "Detail & end views (front splitter, rear wing/diffuser, grille, 3/4 cabin canopy curvature)",
        ),
      ]);
      const bpA = resA.status === "fulfilled" ? resA.value.result.blueprint : null;
      const bpB = resB.status === "fulfilled" ? resB.value.result.blueprint : null;
      blueprint = bpA && bpB ? mergeVisionBlueprints(bpA, bpB) : bpA || bpB;
      if (resA.status === "fulfilled") {
        resolvedSlug = resA.value.result.slug;
        dimensionsHint = resA.value.result.dimensionsHint;
        trace.push({
          role: "vision",
          step: "plan",
          provider: resA.value.result.provider,
          model: resA.value.result.modelUsed,
          latencyMs: Date.now() - tPlan,
          summary: `Spatial batch A (${mid} views) mapped`,
        });
      }
      if (resB.status === "fulfilled") {
        resolvedSlug = resB.value.result.slug;
        dimensionsHint = dimensionsHint || resB.value.result.dimensionsHint;
        trace.push({
          role: "critic",
          step: "plan",
          provider: resB.value.result.provider,
          model: resB.value.result.modelUsed,
          latencyMs: Date.now() - tPlan,
          summary: `Spatial batch B (${opts.files.length - mid} views) mapped -> merged 6-view contract`,
        });
      }
    } else {
      const planOut = await runSinglePlanBatch("vision", opts.files);
      blueprint = planOut.result.blueprint;
      resolvedSlug = planOut.result.slug;
      dimensionsHint = planOut.result.dimensionsHint;
      trace.push({
        role: "vision",
        step: "plan",
        provider: planOut.result.provider,
        model: planOut.result.modelUsed,
        latencyMs: Date.now() - tPlan,
        summary: blueprint
          ? `${blueprint.dimensionsMm.length}x${blueprint.dimensionsMm.width}x${blueprint.dimensionsMm.height}mm — ${blueprint.keyFeatures.slice(0, 3).join(", ")}`
          : "Orthographic panels synthesized",
      });
    }
  } catch (planErr) {
    trace.push({
      role: "vision",
      step: "plan",
      provider: opts.vault.roles.vision.provider,
      model: opts.vault.roles.vision.model,
      latencyMs: Date.now() - tPlan,
      summary: `Skipped blueprint fallback: ${planErr instanceof Error ? planErr.message : "error"}`,
    });
  }

  return { slug: resolvedSlug, blueprint, dimensionsHint, trace };
}

export async function buildFromOrthographicPlan(opts: {
  vault: AgentVaultSettings;
  name: string;
  modelNumber: string;
  slug: string;
  buildMode: "edition_livery" | "clean_base" | "white_clay";
  files: File[];
  plan: OrthographicPlanOutput;
  onProgress?: (msg: string, trace: AgentTraceEntry[]) => void;
}): Promise<OrchestratedBuildOutput> {
  const trace: AgentTraceEntry[] = [...opts.plan.trace];
  const notify = (msg: string) => opts.onProgress?.(msg, [...trace]);
  const blueprint = opts.plan.blueprint;
  let resolvedSlug = opts.plan.slug || opts.slug.trim() || "diecast-car";

  // 2. 3D Code Architect Agent (+ automatic compile repair if needed)
  notify(`3D Architect (${opts.vault.roles.coder.model}) building Three.js CAD script...`);
  const tBuild = Date.now();
  const buildOut = await executeWithRoleFallback("coder", opts.vault, async (assignment) => {
    if (opts.vault.executionMode === "direct") {
      const res = await runDirectBrowserPrompt({
        vault: opts.vault,
        assignment,
        systemPrompt: ORCHESTRATOR_CODE_SYSTEM_PROMPT,
        userPrompt: buildCodeUserPrompt({
          name: opts.name || undefined,
          modelNumber: opts.modelNumber || undefined,
          buildMode: opts.buildMode,
          blueprint,
        }),
        files: opts.files,
      });
      const parsed = parseOrchestratedCode(res.rawText);
      return {
        slug: resolvedSlug,
        metadata: parsed.metadata,
        builderCode: parsed.builderCode,
        modelUsed: res.modelUsed,
        provider: res.provider,
      };
    }
    const data = await runHostedStep({
      vault: opts.vault,
      assignment,
      step: "build",
      name: opts.name,
      modelNumber: opts.modelNumber,
      slug: resolvedSlug,
      buildMode: opts.buildMode,
      files: opts.files,
      blueprint,
    });
    return {
      slug: String(data.slug || resolvedSlug),
      metadata: data.metadata as ThreeCarMetadata,
      builderCode: String(data.builderCode || ""),
      modelUsed: String(data.modelUsed || assignment.model),
      provider: String(data.provider || assignment.provider),
    };
  });

  resolvedSlug = buildOut.result.slug;
  let bestMetadata = buildOut.result.metadata;
  let bestCode = buildOut.result.builderCode;
  let bestCompiled: CompiledThreeCar;

  try {
    bestCompiled = await compileThreeBuilderToGlb(bestCode, {
      capturePreviews: true,
      whiteClay: opts.buildMode === "white_clay",
    });
  } catch (compileErr) {
    notify("Repairing Three.js compilation issue...");
    const repairErr = compileErr instanceof Error ? compileErr.message : String(compileErr);
    const patched = await executeWithRoleFallback("coder", opts.vault, async (assignment) => {
      if (opts.vault.executionMode === "direct") {
        const res = await runDirectBrowserPrompt({
          vault: opts.vault,
          assignment,
          systemPrompt: ORCHESTRATOR_CODE_SYSTEM_PROMPT,
          userPrompt: buildCodeUserPrompt({
            name: opts.name || undefined,
            modelNumber: opts.modelNumber || undefined,
            buildMode: opts.buildMode,
            blueprint,
            priorError: repairErr,
            priorCode: bestCode,
          }),
          files: opts.files,
        });
        const parsed = parseOrchestratedCode(res.rawText);
        return { metadata: parsed.metadata, builderCode: parsed.builderCode };
      }
      const data = await runHostedStep({
        vault: opts.vault,
        assignment,
        step: "patch",
        name: opts.name,
        modelNumber: opts.modelNumber,
        slug: resolvedSlug,
        buildMode: opts.buildMode,
        files: opts.files,
        blueprint,
        priorCode: bestCode,
        priorError: repairErr,
      });
      return {
        metadata: data.metadata as ThreeCarMetadata,
        builderCode: String(data.builderCode || ""),
      };
    });
    bestMetadata = patched.result.metadata || bestMetadata;
    bestCode = patched.result.builderCode;
    bestCompiled = await compileThreeBuilderToGlb(bestCode, {
      capturePreviews: true,
      whiteClay: opts.buildMode === "white_clay",
    });
  }

  trace.push({
    role: "coder",
    step: "build",
    provider: buildOut.result.provider,
    model: buildOut.result.modelUsed,
    latencyMs: Date.now() - tBuild,
    summary: `Compiled ${bestCompiled.validation.triangleCount} triangles`,
  });

  // 3. Multi-Angle Visual Render Critic + Auto-Improve Loop
  let critique: RenderCritiqueResult | null = null;
  const previews = bestCompiled.previewDataUrls || [];
  if (previews.length > 0 || opts.files.length > 0) {
    notify(`Render Critic (${opts.vault.roles.critic.model}) inspecting ${previews.length || 1} 3D angle(s)...`);
    const tCritique = Date.now();
    const runCritiqueBatch = async (
      previewSubset: Array<{ label: string; dataUrl: string }>,
      fileSubset: File[],
    ) =>
      executeWithRoleFallback("critic", opts.vault, async (assignment) => {
        if (opts.vault.executionMode === "direct") {
          const extraPhotos = previewSubset
            .map((p) => dataUrlToVisionPhoto(p.dataUrl))
            .filter((x): x is NonNullable<typeof x> => Boolean(x));
          const res = await runDirectBrowserPrompt({
            vault: opts.vault,
            assignment,
            systemPrompt: RENDER_CRITIC_SYSTEM_PROMPT,
            userPrompt: buildCritiqueUserPrompt({
              name: opts.name || undefined,
              modelNumber: opts.modelNumber || undefined,
              blueprint,
              previewCount: extraPhotos.length,
              refCount: fileSubset.length,
              previewLabels: previewSubset.map((p) => p.label),
              buildMode: opts.buildMode,
            }),
            files: fileSubset,
            extraPhotos,
          });
          return {
            critique: parseRenderCritique(res.rawText),
            modelUsed: res.modelUsed,
            provider: res.provider,
          };
        }
        const data = await runHostedStep({
          vault: opts.vault,
          assignment,
          step: "critique",
          name: opts.name,
          modelNumber: opts.modelNumber,
          slug: resolvedSlug,
          buildMode: opts.buildMode,
          files: fileSubset,
          blueprint,
          previews: previewSubset,
        });
        return {
          critique: (data.critique as RenderCritiqueResult) || null,
          modelUsed: String(data.modelUsed || assignment.model),
          provider: String(data.provider || assignment.provider),
        };
      });

    try {
      if (previews.length >= 4) {
        const previewA = previews.slice(0, 3); // angled, side, front
        const previewB = previews.slice(3, 6); // rear, top, bottom
        const filesA = opts.files.slice(0, 3);
        const filesB = opts.files.slice(3, 6).length > 0 ? opts.files.slice(3, 6) : filesA;
        const [cA, cB] = await Promise.allSettled([
          runCritiqueBatch(previewA, filesA),
          runCritiqueBatch(previewB, filesB),
        ]);
        const crA = cA.status === "fulfilled" ? cA.value.result.critique : null;
        const crB = cB.status === "fulfilled" ? cB.value.result.critique : null;
        if (crA && crB) {
          critique = {
            score: Math.round((crA.score + crB.score) / 2),
            verdict: `${crA.verdict} | ${crB.verdict}`.slice(0, 260),
            fixes: Array.from(new Set([...crA.fixes, ...crB.fixes])).slice(0, 10),
          };
        } else {
          critique = crA || crB;
        }
        const rep = cA.status === "fulfilled" ? cA.value.result : cB.status === "fulfilled" ? cB.value.result : null;
        trace.push({
          role: "critic",
          step: "critique",
          provider: rep?.provider || opts.vault.roles.critic.provider,
          model: rep?.modelUsed || opts.vault.roles.critic.model,
          latencyMs: Date.now() - tCritique,
          summary: critique
            ? `6-angle score ${critique.score}/10 — ${critique.verdict}`
            : "6-angle visual check completed",
        });
      } else {
        const critOut = await runCritiqueBatch(previews, opts.files);
        critique = critOut.result.critique;
        trace.push({
          role: "critic",
          step: "critique",
          provider: critOut.result.provider,
          model: critOut.result.modelUsed,
          latencyMs: Date.now() - tCritique,
          summary: critique
            ? `Score ${critique.score}/10 — ${critique.verdict}`
            : "Visual check completed",
        });
      }

      if (critique && critique.score < 9 && critique.fixes.length > 0) {
        notify(`Refining 3D mesh from critic feedback (score ${critique.score}/10)...`);
        const tPatch = Date.now();
        try {
          const patchOut = await executeWithRoleFallback("coder", opts.vault, async (assignment) => {
            if (opts.vault.executionMode === "direct") {
              const res = await runDirectBrowserPrompt({
                vault: opts.vault,
                assignment,
                systemPrompt: ORCHESTRATOR_CODE_SYSTEM_PROMPT,
                userPrompt: buildCodeUserPrompt({
                  name: opts.name || undefined,
                  modelNumber: opts.modelNumber || undefined,
                  buildMode: opts.buildMode,
                  blueprint,
                  priorCode: bestCode,
                  fixes: critique!.fixes,
                }),
                files: opts.files,
              });
              const parsed = parseOrchestratedCode(res.rawText);
              return {
                metadata: parsed.metadata,
                builderCode: parsed.builderCode,
                modelUsed: res.modelUsed,
                provider: res.provider,
              };
            }
            const data = await runHostedStep({
              vault: opts.vault,
              assignment,
              step: "patch",
              name: opts.name,
              modelNumber: opts.modelNumber,
              slug: resolvedSlug,
              buildMode: opts.buildMode,
              files: opts.files,
              blueprint,
              priorCode: bestCode,
              fixes: critique!.fixes,
            });
            return {
              metadata: data.metadata as ThreeCarMetadata,
              builderCode: String(data.builderCode || ""),
              modelUsed: String(data.modelUsed || assignment.model),
              provider: String(data.provider || assignment.provider),
            };
          });
          const refined = await compileThreeBuilderToGlb(patchOut.result.builderCode, {
            capturePreviews: false,
            whiteClay: opts.buildMode === "white_clay",
          });
          bestCompiled = refined;
          bestCode = patchOut.result.builderCode;
          bestMetadata = patchOut.result.metadata || bestMetadata;
          trace.push({
            role: "coder",
            step: "patch",
            provider: patchOut.result.provider,
            model: patchOut.result.modelUsed,
            latencyMs: Date.now() - tPatch,
            summary: `Refined to ${refined.validation.triangleCount} triangles`,
          });
        } catch {
          // Keep first compiled build if auto-patch failed
        }
      }
    } catch (critErr) {
      trace.push({
        role: "critic",
        step: "critique",
        provider: opts.vault.roles.critic.provider,
        model: opts.vault.roles.critic.model,
        latencyMs: Date.now() - tCritique,
        summary: `Critique skipped: ${critErr instanceof Error ? critErr.message : "error"}`,
      });
    }
  }

  return {
    slug: resolvedSlug,
    metadata: bestMetadata,
    builderCode: bestCode,
    compiled: bestCompiled,
    blueprint,
    critique,
    trace,
    sourcePhotoCount: opts.files.length,
  };
}

export async function runOrchestratedBuild(opts: {
  vault: AgentVaultSettings;
  name: string;
  modelNumber: string;
  slug: string;
  buildMode: "edition_livery" | "clean_base" | "white_clay";
  files: File[];
  onProgress?: (msg: string, trace: AgentTraceEntry[]) => void;
}): Promise<OrchestratedBuildOutput> {
  const plan = await prepareOrthographicPlan(opts);
  return buildFromOrthographicPlan({ ...opts, plan });
}
