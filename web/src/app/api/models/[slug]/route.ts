import { NextResponse } from "next/server";
import { isValidSlug, readLibraryManifest } from "@/lib/library";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { slug } = await context.params;
  if (!isValidSlug(slug)) {
    return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
  }
  const manifest = readLibraryManifest(slug);
  if (!manifest) {
    return NextResponse.json({ error: "Model not found." }, { status: 404 });
  }
  return NextResponse.json({ manifest }, { status: 200 });
}
