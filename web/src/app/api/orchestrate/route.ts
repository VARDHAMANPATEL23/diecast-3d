import { NextResponse } from "next/server";
import { ImageValidationError, validateUploadedImage } from "@/lib/imageValidation";
import { isValidSlug, slugify } from "@/lib/library";
import {
  buildCodeUserPrompt,
  buildCritiqueUserPrompt,
  buildPlanUserPrompt,
  ORCHESTRATOR_CODE_SYSTEM_PROMPT,
  parseOrchestratedCode,
  parseRenderCritique,
  parseVisionBlueprint,
  RENDER_CRITIC_SYSTEM_PROMPT,
  VISION_BLUEPRINT_SYSTEM_PROMPT,
  type OrchestratorStep,
  type VisionBlueprint,
} from "@/lib/orchestratorPrompts";
import {
  runMultimodalJsonPrompt,
  THREE_CODEGEN_SYSTEM_PROMPT,
  type LabeledPhotoInput,
} from "@/lib/threeCodeGen";
import { fetchWikiReferencePhotos, lookupVehicleDimensionsHint } from "@/lib/wiki";

export const maxDuration = 60;

function decodeDataUrlImage(dataUrl: string): LabeledPhotoInput | null {
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1].toLowerCase() as "image/png" | "image/jpeg";
  const bytes = new Uint8Array(Buffer.from(match[2], "base64"));
  if (bytes.byteLength === 0 || bytes.byteLength > 4 * 1024 * 1024) return null;
  return { bytes, mimeType, isOnlineRef: true };
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ error: "Expected multipart/form-data request." }, { status: 400 });
    }

    const form = await request.formData();
    const rawStep = String(form.get("step") || "build").trim().toLowerCase();
    const step: OrchestratorStep =
      rawStep === "plan" || rawStep === "critique" || rawStep === "patch" ? rawStep : "build";
    const name = String(form.get("name") || "").trim();
    const modelNumber = String(form.get("modelNumber") || "").trim();
    const rawSlug = String(form.get("slug") || "").trim();
    const rawMode = String(form.get("buildMode") || "");
    const buildMode: "edition_livery" | "clean_base" | "white_clay" =
      rawMode === "clean_base" || rawMode === "white_clay" ? rawMode : "edition_livery";
    const angleFocus = String(form.get("angleFocus") || "").trim();
    const priorError = String(form.get("priorError") || "").trim();
    const priorCode = String(form.get("priorCode") || "").trim();
    const rawBlueprint = String(form.get("blueprint") || "").trim();
    const rawFixes = String(form.get("fixes") || "").trim();
    const rawPreviews = String(form.get("previews") || "").trim();

    let blueprint: VisionBlueprint | null = null;
    if (rawBlueprint) {
      try {
        blueprint = JSON.parse(rawBlueprint) as VisionBlueprint;
      } catch {
        blueprint = null;
      }
    }

    let fixes: string[] = [];
    if (rawFixes) {
      try {
        const parsed = JSON.parse(rawFixes);
        if (Array.isArray(parsed)) fixes = parsed.map(String);
      } catch {
        fixes = [];
      }
    }

    const photos: LabeledPhotoInput[] = [];
    let userPhotoCount = 0;
    for (const entry of form.getAll("photos")) {
      if (entry instanceof File && entry.size > 0) {
        const validated = await validateUploadedImage(entry);
        photos.push({ ...validated, isOnlineRef: false });
        userPhotoCount += 1;
      }
    }

    if (!name && !modelNumber && userPhotoCount === 0 && !blueprint && !priorCode) {
      return NextResponse.json(
        { error: "Provide a car name, model number, or photo." },
        { status: 400 },
      );
    }

    const slug = rawSlug || slugify(name || modelNumber || blueprint?.name || "diecast-car");
    if (!isValidSlug(slug)) {
      return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
    }

    const override = {
      provider: request.headers.get("x-ai-provider") || undefined,
      model: request.headers.get("x-ai-model") || undefined,
      apiKey: request.headers.get("x-ai-api-key") || undefined,
      baseUrl: request.headers.get("x-ai-base-url") || undefined,
    };

    const queryText = [name, modelNumber].filter(Boolean).join(" ").trim();
    let dimensionsHint: string | null = null;

    if (step === "plan") {
      const [refs, hint] =
        queryText.length >= 2
          ? await Promise.all([
              userPhotoCount >= 3 ? Promise.resolve([]) : fetchWikiReferencePhotos(queryText, 2),
              lookupVehicleDimensionsHint(name || queryText),
            ])
          : [[], null];
      dimensionsHint = hint;
      for (const ref of refs) {
        photos.push({ ...ref, isOnlineRef: true });
      }
      const { rawText, modelUsed, provider } = await runMultimodalJsonPrompt({
        systemPrompt: VISION_BLUEPRINT_SYSTEM_PROMPT,
        userPrompt: buildPlanUserPrompt({
          name: name || undefined,
          modelNumber: modelNumber || undefined,
          dimensionsHint: dimensionsHint || undefined,
          angleFocus: angleFocus || undefined,
        }),
        photos,
        thinkingBudget: 2048,
        override,
      });
      const parsedBlueprint = parseVisionBlueprint(
        rawText,
        name || "Custom Diecast",
        modelNumber,
      );
      return NextResponse.json(
        {
          step,
          slug,
          sourcePhotoCount: userPhotoCount,
          dimensionsHint,
          blueprint: parsedBlueprint,
          modelUsed,
          provider,
        },
        { status: 200 },
      );
    }

    if (step === "critique") {
      let previewCount = 0;
      const previewLabels: string[] = [];
      const refCount = Math.max(userPhotoCount, 0);
      if (rawPreviews) {
        try {
          const list = JSON.parse(rawPreviews) as Array<{ label?: string; dataUrl?: string }>;
          if (Array.isArray(list)) {
            const trimmedPhotos = photos.slice(0, 2);
            photos.length = 0;
            photos.push(...trimmedPhotos);
            const maxImages = override.provider === "gemini" ? 8 : 4;
            for (const item of list.slice(0, Math.max(1, maxImages - photos.length))) {
              const decoded = item?.dataUrl ? decodeDataUrlImage(item.dataUrl) : null;
              if (decoded) {
                photos.push(decoded);
                if (item?.label) previewLabels.push(String(item.label));
                previewCount += 1;
              }
            }
          }
        } catch {
          // Ignore malformed previews JSON
        }
      }
      const { rawText, modelUsed, provider } = await runMultimodalJsonPrompt({
        systemPrompt: RENDER_CRITIC_SYSTEM_PROMPT,
        userPrompt: buildCritiqueUserPrompt({
          name: name || undefined,
          modelNumber: modelNumber || undefined,
          blueprint,
          previewCount,
          refCount,
          previewLabels,
          buildMode,
        }),
        photos,
        thinkingBudget: 2048,
        override,
      });
      const critique = parseRenderCritique(rawText);
      return NextResponse.json(
        { step, slug, critique, modelUsed, provider },
        { status: 200 },
      );
    }

    // "build" or "patch": when a structured blueprint exists, pure-code workers (e.g. NIM text/code)
    // can operate directly from the blueprint if upstream image safety screening is unavailable or unsupported.
    if (photos.length === 0 && !blueprint && queryText.length >= 2) {
      const refs = await fetchWikiReferencePhotos(queryText, 2);
      for (const ref of refs) photos.push({ ...ref, isOnlineRef: true });
    }
    const buildPromptInput = {
      systemPrompt:
        step === "build" && !blueprint
          ? THREE_CODEGEN_SYSTEM_PROMPT
          : `${ORCHESTRATOR_CODE_SYSTEM_PROMPT}\n${THREE_CODEGEN_SYSTEM_PROMPT}`,
      userPrompt: buildCodeUserPrompt({
        name: name || undefined,
        modelNumber: modelNumber || undefined,
        buildMode,
        dimensionsHint: dimensionsHint || undefined,
        blueprint,
        priorError: priorError || undefined,
        priorCode: priorCode || undefined,
        fixes,
      }),
      thinkingBudget: 6144,
      override,
    };

    // For NVIDIA NIM & text-only coding specialists, prefer clean blueprint-only prompt when blueprint is already extracted
    const preferBlueprintOnly =
      Boolean(blueprint) &&
      (override.provider === "nvidia" || /laguna|codestral|glm-5\.3:free|ultra-550b/i.test(override.model || ""));
    let buildOut;
    try {
      buildOut = await runMultimodalJsonPrompt({
        ...buildPromptInput,
        photos: preferBlueprintOnly ? [] : photos,
      });
    } catch (err) {
      if (blueprint && !preferBlueprintOnly && photos.length > 0 && /503|screening|image|multimodal/i.test(String(err))) {
        buildOut = await runMultimodalJsonPrompt({
          ...buildPromptInput,
          photos: [],
        });
      } else {
        throw err;
      }
    }
    const { rawText, modelUsed, provider } = buildOut;
    const parsed = parseOrchestratedCode(rawText);
    return NextResponse.json(
      {
        step,
        slug,
        sourcePhotoCount: userPhotoCount,
        metadata: parsed.metadata,
        builderCode: parsed.builderCode,
        modelUsed,
        provider,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof ImageValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Orchestrator step failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
