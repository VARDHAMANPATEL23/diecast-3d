import { NextResponse } from "next/server";
import { generateCarMeshSpec, type UploadedPhotoInput } from "@/lib/gemini";
import { ImageValidationError, validateUploadedImage } from "@/lib/imageValidation";
import { isValidSlug, slugify, writeLibraryModelAtomic } from "@/lib/library";
import { buildGlbFromMeshSpec } from "@/lib/meshBuilder";
import { fetchWikiReferencePhotos } from "@/lib/wiki";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const contentType = request.headers.get("content-type") || "";
    let name = "";
    let modelNumber = "";
    let rawSlug = "";
    const photos: UploadedPhotoInput[] = [];

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      name = String(form.get("name") || "").trim();
      modelNumber = String(form.get("modelNumber") || "").trim();
      rawSlug = String(form.get("slug") || "").trim();
      for (const entry of form.getAll("photos")) {
        if (entry instanceof File && entry.size > 0) {
          photos.push(await validateUploadedImage(entry));
        }
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      name = typeof body.name === "string" ? body.name.trim() : "";
      modelNumber = typeof body.modelNumber === "string" ? body.modelNumber.trim() : "";
      rawSlug = typeof body.slug === "string" ? body.slug.trim() : "";
    }

    if (!name && !modelNumber && photos.length === 0) {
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
    if (queryText.length >= 2) {
      const refs = await fetchWikiReferencePhotos(queryText, 3);
      photos.push(...refs);
    }

    const spec = await generateCarMeshSpec(
      {
        name: name || undefined,
        modelNumber: modelNumber || undefined,
        photos,
      },
      {
        provider: request.headers.get("x-ai-provider") || undefined,
        model: request.headers.get("x-ai-model") || undefined,
        apiKey: request.headers.get("x-ai-api-key") || undefined,
        baseUrl: request.headers.get("x-ai-base-url") || undefined,
      },
    );
    const { glb, manifest } = buildGlbFromMeshSpec(spec, slug, photos.length);
    writeLibraryModelAtomic(slug, manifest, glb);

    return NextResponse.json(
      {
        manifest,
        glbUrl: `/api/models/${slug}/glb`,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof ImageValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "3D generation failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
