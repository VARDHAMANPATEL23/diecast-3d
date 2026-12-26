// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ocr/route";
import * as geminiMod from "@/lib/gemini";

function makeFormRequest(fileName: string, bytes: Uint8Array, mime = "image/png"): Request {
  const form = new FormData();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  form.append("image", new Blob([copy.buffer], { type: mime }), fileName);
  return new Request("http://localhost/api/ocr", {
    method: "POST",
    body: form,
  });
}

describe("POST /api/ocr", () => {
  it("rejects fake image signature with 400", async () => {
    const req = makeFormRequest("fake.jpg", new TextEncoder().encode("NOT_A_JPEG"), "image/jpeg");
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/signature|JPG|PNG/i);
  });

  it("rejects images over 8 MB with 413", async () => {
    const big = new Uint8Array(8 * 1024 * 1024 + 100);
    big.set([0xff, 0xd8, 0xff, 0xe0]);
    const req = makeFormRequest("huge.jpg", big, "image/jpeg");
    const res = await POST(req);
    expect(res.status).toBe(413);
  });

  it("calls Gemini vision OCR on valid PNG and returns candidate lines", async () => {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const spy = vi.spyOn(geminiMod, "extractCarFromPhoto").mockResolvedValue({
      candidateLines: ["THE DARK KNIGHT BATMOBILE", "JJL13-N7C5"],
      detectedName: "THE DARK KNIGHT BATMOBILE",
      detectedModelNumber: "JJL13-N7C5",
    });

    const req = makeFormRequest("card.png", pngHeader, "image/png");
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.detectedName).toBe("THE DARK KNIGHT BATMOBILE");
    expect(body.detectedModelNumber).toBe("JJL13-N7C5");
    expect(body.candidateLines).toContain("JJL13-N7C5");
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
