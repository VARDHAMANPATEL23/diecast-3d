import { NextResponse } from "next/server";
import { isValidSlug, readLibraryGlb } from "@/lib/library";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { slug } = await context.params;
  if (!isValidSlug(slug)) {
    return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
  }
  const glb = readLibraryGlb(slug);
  if (!glb) {
    return NextResponse.json({ error: "GLB model not found." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(glb), {
    status: 200,
    headers: {
      "Content-Type": "model/gltf-binary",
      "Content-Length": String(glb.byteLength),
      "Cache-Control": "no-store",
    },
  });
}
