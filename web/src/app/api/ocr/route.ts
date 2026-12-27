import { NextResponse } from "next/server";
import { extractCarFromPhoto } from "@/lib/gemini";
import { ImageValidationError, validateUploadedImage } from "@/lib/imageValidation";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const form = await request.formData();
    const image = form.get("image");
    if (!(image instanceof File)) {
      return NextResponse.json({ error: "Missing 'image' file field." }, { status: 400 });
    }

    const { bytes, mimeType } = await validateUploadedImage(image);
    const result = await extractCarFromPhoto(bytes, mimeType, {
      provider: request.headers.get("x-ai-provider") || undefined,
      model: request.headers.get("x-ai-model") || undefined,
      apiKey: request.headers.get("x-ai-api-key") || undefined,
      baseUrl: request.headers.get("x-ai-base-url") || undefined,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof ImageValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "OCR processing failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
