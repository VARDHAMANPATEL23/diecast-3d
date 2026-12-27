import { NextResponse } from "next/server";
import {
  isValidSlug,
  listLibraryModels,
  parseManifest,
  writeLibraryModelAtomic,
} from "@/lib/library";

export async function GET(): Promise<NextResponse> {
  const models = listLibraryModels();
  return NextResponse.json({ models }, { status: 200 });
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const form = await request.formData();
    const rawSlug = String(form.get("slug") || "").trim();
    if (!isValidSlug(rawSlug)) {
      return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
    }
    const manifestStr = String(form.get("manifest") || "");
    if (!manifestStr) {
      return NextResponse.json({ error: "Missing manifest JSON." }, { status: 400 });
    }
    const manifest = parseManifest(JSON.parse(manifestStr));
    if (manifest.slug !== rawSlug) {
      return NextResponse.json({ error: "Slug mismatch between form and manifest." }, { status: 400 });
    }
    const glbEntry = form.get("glb") as Blob | null;
    if (!glbEntry || typeof glbEntry.arrayBuffer !== "function" || glbEntry.size < 16) {
      return NextResponse.json({ error: "Missing or empty GLB binary." }, { status: 400 });
    }
    const glbBytes = new Uint8Array(await glbEntry.arrayBuffer());
    if (
      glbBytes[0] !== 0x67 ||
      glbBytes[1] !== 0x6c ||
      glbBytes[2] !== 0x54 ||
      glbBytes[3] !== 0x46
    ) {
      return NextResponse.json({ error: "Invalid GLB magic header." }, { status: 400 });
    }
    const builderCode = typeof form.get("builderCode") === "string"
      ? (form.get("builderCode") as string)
      : undefined;

    writeLibraryModelAtomic(rawSlug, manifest, glbBytes, undefined, builderCode);
    return NextResponse.json(
      { manifest, glbUrl: `/api/models/${rawSlug}/glb` },
      { status: 200 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save compiled 3D model.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
