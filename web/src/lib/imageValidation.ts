export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export type ImageMimeType = "image/jpeg" | "image/png";

export class ImageValidationError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ImageValidationError";
    this.status = status;
  }
}

export function detectImageMimeType(bytes: Uint8Array): ImageMimeType | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

export async function validateUploadedImage(file: File): Promise<{
  bytes: Uint8Array;
  mimeType: ImageMimeType;
}> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new ImageValidationError("Image exceeds 8 MB maximum upload limit.", 413);
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.byteLength > MAX_UPLOAD_BYTES) {
    throw new ImageValidationError("Image exceeds 8 MB maximum upload limit.", 413);
  }
  const mimeType = detectImageMimeType(buf);
  if (!mimeType) {
    throw new ImageValidationError(
      "Invalid image file signature; expected a real JPG or PNG image.",
      400,
    );
  }
  return { bytes: buf, mimeType };
}
