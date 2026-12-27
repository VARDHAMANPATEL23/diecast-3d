import { GoogleGenAI, Type, type Part } from "@google/genai";
import { getGeminiApiKey, getGeminiModel } from "@/lib/env";
import type { ImageMimeType } from "@/lib/imageValidation";
import type { DiecastMeshSpec } from "@/lib/meshBuilder";

export interface OcrExtractionResult {
  candidateLines: string[];
  detectedName: string | null;
  detectedModelNumber: string | null;
}

export interface UploadedPhotoInput {
  bytes: Uint8Array;
  mimeType: ImageMimeType;
}

export interface ProviderOverride {
  provider?: string;
  model?: string;
  apiKey?: string;
}

const OCR_SYSTEM_PROMPT = `You read Hot Wheels / diecast car packaging cards and loose diecast cars.
Extract visible text lines, the casting/car name, and any product/model number (such as JJL13-N7C5, FYB42, HKG51).`;

const MESH_SYSTEM_PROMPT = `You are an expert 3D CAD / glTF mesh engineer building a faithful, recognizable multi-part 3D diecast car in millimetres.
Coordinate convention:
- +Y is UP (car rests on wheels at y >= 0)
- X is left/right width (centered around 0)
- Z is front-to-back length (-length/2 is front bumper, +length/2 is rear bumper)
Generate distinct named parts: 'body' (recolorable: true), 'glass' (recolorable: false), 'wheels' (recolorable: false), 'chassis' (recolorable: false), and 'trim' (recolorable: false).
Geometric accuracy rules:
- Use 10-14 'loft' stations on 'body' capturing real side & front contours (nose curve, raked windshield taper, beltline bulge halfWidthBelt > halfWidthTop, roof crown, and rear taper). Put body-colored spoilers/flares ('extrude' axis='x' with bevelSize 0.35-0.8) on 'body'.
- Use 'tube' (points3d, radius, mirrorX) for curved wrap-around bumpers, bent upturned exhausts, curved wheelie rails, and suspension arms; use 'lathe' (profile2d, axis, offset) for tapered jet turbine nozzles, velocity stacks, and round headlight bowls.
- Place 'glass' windshield/canopy slightly proud (+0.35 mm outside body loft) so it never hides inside opaque body geometry.
- For 'wheel_set': trackHalfWidth + max(frontWidth, rearWidth)/2 <= dimensionsMm.width/2 + 0.5 and keep body rocker yBottom near 2.5-4.0 mm.
- Sculpt exterior 'trim' hardware with >= 2 primitives (bumpers, spoilers/wings, exhausts with rotationDeg, wheelie bars, headlights, turbine/engine).
Every number must be finite and match 1:64 scale dimensions.`;

const MESH_SPEC_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    casting: { type: Type.STRING },
    modelNumber: { type: Type.STRING },
    dimensionsMm: {
      type: Type.OBJECT,
      properties: {
        length: { type: Type.NUMBER },
        width: { type: Type.NUMBER },
        height: { type: Type.NUMBER },
      },
      required: ["length", "width", "height"],
    },
    parts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          recolorable: { type: Type.BOOLEAN },
          material: {
            type: Type.OBJECT,
            properties: {
              baseColorHex: { type: Type.STRING },
              metallic: { type: Type.NUMBER },
              roughness: { type: Type.NUMBER },
              opacity: { type: Type.NUMBER },
            },
            required: ["baseColorHex"],
          },
          primitives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                kind: { type: Type.STRING },
                stations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      z: { type: Type.NUMBER },
                      halfWidthBottom: { type: Type.NUMBER },
                      halfWidthBelt: { type: Type.NUMBER },
                      halfWidthTop: { type: Type.NUMBER },
                      yBottom: { type: Type.NUMBER },
                      yBelt: { type: Type.NUMBER },
                      yTop: { type: Type.NUMBER },
                      crown: { type: Type.NUMBER },
                    },
                    required: ["z", "halfWidthBottom", "halfWidthTop", "yBottom", "yTop"],
                  },
                },
                frontZ: { type: Type.NUMBER },
                rearZ: { type: Type.NUMBER },
                trackHalfWidth: { type: Type.NUMBER },
                frontTrackHalfWidth: { type: Type.NUMBER },
                rearTrackHalfWidth: { type: Type.NUMBER },
                frontRadius: { type: Type.NUMBER },
                rearRadius: { type: Type.NUMBER },
                frontWidth: { type: Type.NUMBER },
                rearWidth: { type: Type.NUMBER },
                spokeCount: { type: Type.INTEGER },
                rimColorHex: { type: Type.STRING },
                rimLipColorHex: { type: Type.STRING },
                offsetX: { type: Type.NUMBER },
                creased: { type: Type.BOOLEAN },
                axis: { type: Type.STRING },
                points2d: {
                  type: Type.ARRAY,
                  items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                },
                points3d: {
                  type: Type.ARRAY,
                  items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                },
                profile2d: {
                  type: Type.ARRAY,
                  items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                },
                depth: { type: Type.NUMBER },
                bevelSize: { type: Type.NUMBER },
                tubularSegments: { type: Type.INTEGER },
                radialSegments: { type: Type.INTEGER },
                closed: { type: Type.BOOLEAN },
                size: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                offset: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                rotationDeg: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                mirrorX: { type: Type.BOOLEAN },
                radius: { type: Type.NUMBER },
                radiusTop: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
                sections: { type: Type.INTEGER },
              },
              required: ["kind"],
            },
          },
        },
        required: ["name", "recolorable", "material", "primitives"],
      },
    },
  },
  required: ["name", "casting", "modelNumber", "dimensionsMm", "parts"],
};

const FALLBACK_MODELS = ["gemini-2.5-flash", "gemini-3.5-flash", "gemini-3.8-flash"];

function createClient(overrideKey?: string): GoogleGenAI {
  const apiKey = overrideKey?.trim() || getGeminiApiKey();
  if (!apiKey) {
    throw new Error("API key is not configured for Gemini.");
  }
  return new GoogleGenAI({ apiKey, httpOptions: { timeout: 45_000 } });
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
}

async function callOpenAICompatible(opts: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userText: string;
  photos: UploadedPhotoInput[];
}): Promise<string> {
  const content: Array<Record<string, unknown>> = [
    { type: "text", text: opts.userText },
    ...opts.photos.map((p) => ({
      type: "image_url",
      image_url: { url: `data:${p.mimeType};base64,${Buffer.from(p.bytes).toString("base64")}` },
    })),
  ];
  const res = await fetch(`${opts.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.apiKey}`,
    },
    body: JSON.stringify({
      model: opts.model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `${opts.systemPrompt}\nRespond ONLY with valid JSON.` },
        { role: "user", content },
      ],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    throw new Error(`Provider HTTP ${res.status}`);
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Provider returned an empty response.");
  return stripJsonFences(text);
}

async function callAnthropic(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userText: string;
  photos: UploadedPhotoInput[];
}): Promise<string> {
  const content: Array<Record<string, unknown>> = [
    ...opts.photos.map((p) => ({
      type: "image",
      source: {
        type: "base64",
        media_type: p.mimeType,
        data: Buffer.from(p.bytes).toString("base64"),
      },
    })),
    { type: "text", text: `${opts.userText}\nRespond ONLY with valid JSON.` },
  ];
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": opts.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: 4096,
      system: opts.systemPrompt,
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    throw new Error(`Anthropic HTTP ${res.status}`);
  }
  const data = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
  const text = data.content?.find((b) => b.type === "text")?.text;
  if (!text) throw new Error("Anthropic returned an empty response.");
  return stripJsonFences(text);
}

async function generateWithFallback(
  ai: GoogleGenAI,
  contents: Array<string | Part>,
  config: Record<string, unknown>,
  preferredModel?: string,
): Promise<string> {
  const preferred = preferredModel?.trim() || getGeminiModel();
  const candidates = [preferred, ...FALLBACK_MODELS.filter((m) => m !== preferred)];
  let lastErr: unknown;
  for (const model of candidates) {
    try {
      const response = await ai.models.generateContent({ model, contents, config });
      if (response.text) return response.text;
      lastErr = new Error(`Gemini returned an empty response (${model}).`);
    } catch (err) {
      lastErr = err;
      const msg = String(err);
      if (/503|504|429|404|UNAVAILABLE|DEADLINE_EXCEEDED/i.test(msg)) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Gemini call failed across candidate models.");
}

function toInlinePart(photo: UploadedPhotoInput): Part {
  return {
    inlineData: {
      data: Buffer.from(photo.bytes).toString("base64"),
      mimeType: photo.mimeType,
    },
  };
}

export async function extractCarFromPhoto(
  bytes: Uint8Array,
  mimeType: ImageMimeType,
  override?: ProviderOverride,
): Promise<OcrExtractionResult> {
  if (process.env.NODE_ENV === "test" && process.env.GEMINI_STUB_MODE === "1") {
    return {
      candidateLines: ["THE DARK KNIGHT BATMOBILE", "JJL13-N7C5"],
      detectedName: "THE DARK KNIGHT BATMOBILE",
      detectedModelNumber: "JJL13-N7C5",
    };
  }

  const provider = (override?.provider || "gemini").toLowerCase();
  const prompt =
    "Read the diecast packaging or car photo and return JSON with candidateLines (string[]), detectedName (string|null), and detectedModelNumber (string|null).";

  let rawText: string;
  if (provider === "openai" || provider === "xai") {
    const apiKey = override?.apiKey?.trim();
    if (!apiKey) throw new Error(`API key required for provider '${provider}'.`);
    rawText = await callOpenAICompatible({
      baseUrl: provider === "xai" ? "https://api.x.ai/v1" : "https://api.openai.com/v1",
      apiKey,
      model: override?.model?.trim() || (provider === "xai" ? "grok-2-vision-1212" : "gpt-4.1"),
      systemPrompt: OCR_SYSTEM_PROMPT,
      userText: prompt,
      photos: [{ bytes, mimeType }],
    });
  } else if (provider === "anthropic") {
    const apiKey = override?.apiKey?.trim();
    if (!apiKey) throw new Error("API key required for provider 'anthropic'.");
    rawText = await callAnthropic({
      apiKey,
      model: override?.model?.trim() || "claude-sonnet-4-20250514",
      systemPrompt: OCR_SYSTEM_PROMPT,
      userText: prompt,
      photos: [{ bytes, mimeType }],
    });
  } else {
    const ai = createClient(override?.apiKey);
    rawText = await generateWithFallback(
      ai,
      [toInlinePart({ bytes, mimeType }), prompt],
      {
        systemInstruction: OCR_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: Type.OBJECT,
          properties: {
            candidateLines: { type: Type.ARRAY, items: { type: Type.STRING } },
            detectedName: { type: Type.STRING, nullable: true },
            detectedModelNumber: { type: Type.STRING, nullable: true },
          },
          required: ["candidateLines"],
        },
      },
      override?.model,
    );
  }

  const parsed = JSON.parse(rawText) as OcrExtractionResult;
  return {
    candidateLines: Array.isArray(parsed.candidateLines) ? parsed.candidateLines : [],
    detectedName: parsed.detectedName ?? null,
    detectedModelNumber: parsed.detectedModelNumber ?? null,
  };
}

export async function generateCarMeshSpec(
  input: {
    name?: string;
    modelNumber?: string;
    photos?: UploadedPhotoInput[];
  },
  override?: ProviderOverride,
): Promise<DiecastMeshSpec> {
  if (process.env.NODE_ENV === "test" && process.env.GEMINI_STUB_MODE === "1") {
    const label = input.name?.trim() || "Custom Diecast Car";
    return {
      name: label,
      casting: label,
      modelNumber: input.modelNumber?.trim() || "STUB-01",
      dimensionsMm: { length: 74, width: 32, height: 21 },
      parts: [
        {
          name: "body",
          recolorable: true,
          material: { baseColorHex: "#1d2228", metallic: 0.55, roughness: 0.42, opacity: 1 },
          primitives: [
            {
              kind: "loft",
              stations: [
                { z: -37, halfWidthBottom: 9, halfWidthTop: 5, yBottom: 3, yTop: 7, crown: 0.4 },
                { z: -15, halfWidthBottom: 14, halfWidthTop: 9, yBottom: 3, yTop: 13, crown: 0.9 },
                { z: 10, halfWidthBottom: 15, halfWidthTop: 10, yBottom: 3.5, yTop: 18, crown: 1.0 },
                { z: 36, halfWidthBottom: 13, halfWidthTop: 8, yBottom: 4.5, yTop: 15, crown: 0.4 },
              ],
            },
          ],
        },
        {
          name: "glass",
          recolorable: false,
          material: { baseColorHex: "#253442", metallic: 0.2, roughness: 0.15, opacity: 0.85 },
          primitives: [
            {
              kind: "loft",
              stations: [
                { z: -14, halfWidthBottom: 6.5, halfWidthTop: 4.5, yBottom: 12.5, yTop: 15, crown: 0.5 },
                { z: 0, halfWidthBottom: 8, halfWidthTop: 5.5, yBottom: 13.5, yTop: 19, crown: 0.8 },
                { z: 12, halfWidthBottom: 7, halfWidthTop: 4.5, yBottom: 14, yTop: 17.5, crown: 0.5 },
              ],
            },
          ],
        },
        {
          name: "wheels",
          recolorable: false,
          material: { baseColorHex: "#141619", metallic: 0.15, roughness: 0.82, opacity: 1 },
          primitives: [
            {
              kind: "wheel_set",
              frontZ: -22,
              rearZ: 22,
              trackHalfWidth: 12.5,
              frontRadius: 5.5,
              rearRadius: 6.5,
              frontWidth: 4.4,
              rearWidth: 6.0,
              spokeCount: 5,
            },
          ],
        },
      ],
    };
  }

  const photos = input.photos ?? [];
  const promptText = `Generate a detailed multi-part DiecastMeshSpec JSON for this diecast car.
Name: ${input.name || "Identify from photos"}
Model/Product Number: ${input.modelNumber || "Unknown"}
Photos attached: ${photos.length}
Return valid JSON matching: name, casting, modelNumber, dimensionsMm {length,width,height}, parts [{name,recolorable,material:{baseColorHex,metallic,roughness,opacity},primitives:[...]}].`;

  const provider = (override?.provider || "gemini").toLowerCase();
  if (provider === "openai" || provider === "xai") {
    const apiKey = override?.apiKey?.trim();
    if (!apiKey) throw new Error(`API key required for provider '${provider}'.`);
    const text = await callOpenAICompatible({
      baseUrl: provider === "xai" ? "https://api.x.ai/v1" : "https://api.openai.com/v1",
      apiKey,
      model: override?.model?.trim() || (provider === "xai" ? "grok-2-vision-1212" : "gpt-4.1"),
      systemPrompt: MESH_SYSTEM_PROMPT,
      userText: promptText,
      photos,
    });
    return JSON.parse(text) as DiecastMeshSpec;
  }
  if (provider === "anthropic") {
    const apiKey = override?.apiKey?.trim();
    if (!apiKey) throw new Error("API key required for provider 'anthropic'.");
    const text = await callAnthropic({
      apiKey,
      model: override?.model?.trim() || "claude-sonnet-4-20250514",
      systemPrompt: MESH_SYSTEM_PROMPT,
      userText: promptText,
      photos,
    });
    return JSON.parse(text) as DiecastMeshSpec;
  }

  const ai = createClient(override?.apiKey);
  const contents: Array<string | Part> = [...photos.map(toInlinePart), promptText];
  const text = await generateWithFallback(
    ai,
    contents,
    {
      systemInstruction: MESH_SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseJsonSchema: MESH_SPEC_RESPONSE_SCHEMA,
    },
    override?.model,
  );
  return JSON.parse(text) as DiecastMeshSpec;
}
