import { NextResponse } from "next/server";
import { ImageValidationError, validateUploadedImage } from "@/lib/imageValidation";
import { isValidSlug, slugify } from "@/lib/library";
import {
  generateThreeCarBuilder,
  type LabeledPhotoInput,
} from "@/lib/threeCodeGen";
import { fetchWikiReferencePhotos, lookupVehicleDimensionsHint } from "@/lib/wiki";

export const maxDuration = 60;

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const contentType = request.headers.get("content-type") || "";
    let name = "";
    let modelNumber = "";
    let rawSlug = "";
    let buildMode: "edition_livery" | "clean_base" | "white_clay" = "edition_livery";
    let priorError = "";
    let priorCode = "";
    const photos: LabeledPhotoInput[] = [];
    let userPhotoCount = 0;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      name = String(form.get("name") || "").trim();
      modelNumber = String(form.get("modelNumber") || "").trim();
      rawSlug = String(form.get("slug") || "").trim();
      const rawMode = String(form.get("buildMode") || "");
      buildMode =
        rawMode === "clean_base" || rawMode === "white_clay" ? rawMode : "edition_livery";
      priorError = String(form.get("priorError") || "").trim();
      priorCode = String(form.get("priorCode") || "").trim();
      for (const entry of form.getAll("photos")) {
        if (entry instanceof File && entry.size > 0) {
          const validated = await validateUploadedImage(entry);
          photos.push({ ...validated, isOnlineRef: false });
          userPhotoCount += 1;
        }
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      name = typeof body.name === "string" ? body.name.trim() : "";
      modelNumber = typeof body.modelNumber === "string" ? body.modelNumber.trim() : "";
      rawSlug = typeof body.slug === "string" ? body.slug.trim() : "";
      buildMode =
        body.buildMode === "clean_base" || body.buildMode === "white_clay"
          ? body.buildMode
          : "edition_livery";
      priorError = typeof body.priorError === "string" ? body.priorError.trim() : "";
      priorCode = typeof body.priorCode === "string" ? body.priorCode.trim() : "";
    }

    if (!name && !modelNumber && userPhotoCount === 0) {
      return NextResponse.json(
        { error: "Provide a car name, model number, or at least one photo." },
        { status: 400 },
      );
    }

    const slug = rawSlug || slugify(name || modelNumber);
    if (!isValidSlug(slug)) {
      return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
    }

    const queryText = [name, modelNumber].filter(Boolean).join(" ").trim();
    const [refs, dimensionsHint] = queryText.length >= 2
      ? await Promise.all([
          fetchWikiReferencePhotos(queryText, 3),
          lookupVehicleDimensionsHint(name || queryText),
        ])
      : [[], null];
    for (const ref of refs) {
      photos.push({ ...ref, isOnlineRef: true });
    }

    const result = await generateThreeCarBuilder(
      {
        name: name || undefined,
        modelNumber: modelNumber || undefined,
        photos,
        buildMode,
        dimensionsHint: dimensionsHint || undefined,
        priorError: priorError || undefined,
        priorCode: priorCode || undefined,
      },
      {
        provider: request.headers.get("x-ai-provider") || undefined,
        model: request.headers.get("x-ai-model") || undefined,
        apiKey: request.headers.get("x-ai-api-key") || undefined,
        baseUrl: request.headers.get("x-ai-base-url") || undefined,
      },
    );

    return NextResponse.json(
      {
        slug,
        sourcePhotoCount: userPhotoCount,
        metadata: result.metadata,
        builderCode: result.builderCode,
        modelUsed: result.modelUsed,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof ImageValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Three.js 3D code-gen failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
