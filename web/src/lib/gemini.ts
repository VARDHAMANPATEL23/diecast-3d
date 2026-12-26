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

const OCR_SYSTEM_PROMPT = `You read Hot Wheels / diecast car packaging cards and loose diecast cars.
Extract visible text lines, the casting/car name, and any product/model number (such as JJL13-N7C5, FYB42, HKG51).`;

const MESH_SYSTEM_PROMPT = `You are an expert 3D CAD / glTF mesh engineer building a detailed multi-part 3D diecast car in millimetres.
Coordinate convention:
- +Y is UP (car rests on wheels at y >= 0)
- X is left/right width (centered around 0)
- Z is front-to-back length (-length/2 is front bumper, +length/2 is rear bumper)
Generate distinct named parts: 'body' (recolorable: true), 'glass' (recolorable: false), 'wheels' (recolorable: false), and optional 'chassis' or 'trim'.
Geometric accuracy rules:
- Use multi-station 'loft' primitives (6-10 stations) for 'body' (with ground clearance yBottom >= 2.5 mm) and for 'glass' (windshield/canopy sitting ~0.3-0.5 mm proud of body roof).
- For 'wheel_set': trackHalfWidth + max(frontWidth, rearWidth)/2 MUST be <= dimensionsMm.width/2 + 1.0 so wheels sit cleanly in the fenders.
- Use 'extrude' (with mirrorX: true when symmetric), 'box', or 'cylinder' for spoilers, splitters, aero fins, headlights, intakes, and exhaust/turbines.
Every number must be finite and match typical 1:64 scale dimensions (length 65-85mm, width 26-38mm, height 17-28mm).`;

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
                      halfWidthTop: { type: Type.NUMBER },
                      yBottom: { type: Type.NUMBER },
                      yTop: { type: Type.NUMBER },
                      crown: { type: Type.NUMBER },
                    },
                    required: ["z", "halfWidthBottom", "halfWidthTop", "yBottom", "yTop"],
                  },
                },
                frontZ: { type: Type.NUMBER },
                rearZ: { type: Type.NUMBER },
                trackHalfWidth: { type: Type.NUMBER },
                frontRadius: { type: Type.NUMBER },
                rearRadius: { type: Type.NUMBER },
                frontWidth: { type: Type.NUMBER },
                rearWidth: { type: Type.NUMBER },
                spokeCount: { type: Type.INTEGER },
                axis: { type: Type.STRING },
                points2d: {
                  type: Type.ARRAY,
                  items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                },
                depth: { type: Type.NUMBER },
                size: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                offset: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                rotationDeg: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                mirrorX: { type: Type.BOOLEAN },
                radius: { type: Type.NUMBER },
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

function createClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY (or GEMINI_API) is not configured on the server.");
  }
  return new GoogleGenAI({ apiKey });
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
): Promise<OcrExtractionResult> {
  if (process.env.NODE_ENV === "test" && process.env.GEMINI_STUB_MODE === "1") {
    return {
      candidateLines: ["THE DARK KNIGHT BATMOBILE", "JJL13-N7C5"],
      detectedName: "THE DARK KNIGHT BATMOBILE",
      detectedModelNumber: "JJL13-N7C5",
    };
  }

  const ai = createClient();
  const response = await ai.models.generateContent({
    model: getGeminiModel(),
    contents: [
      toInlinePart({ bytes, mimeType }),
      "Read the diecast packaging or car photo and return candidate text lines, detectedName, and detectedModelNumber.",
    ],
    config: {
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
  });

  if (!response.text) {
    throw new Error("Gemini returned an empty OCR response.");
  }
  const parsed = JSON.parse(response.text) as OcrExtractionResult;
  return {
    candidateLines: Array.isArray(parsed.candidateLines) ? parsed.candidateLines : [],
    detectedName: parsed.detectedName ?? null,
    detectedModelNumber: parsed.detectedModelNumber ?? null,
  };
}

export async function generateCarMeshSpec(input: {
  name?: string;
  modelNumber?: string;
  photos?: UploadedPhotoInput[];
}): Promise<DiecastMeshSpec> {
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

  const ai = createClient();
  const photos = input.photos ?? [];
  const contents: Array<string | Part> = [
    ...photos.map(toInlinePart),
    `Generate a detailed multi-part DiecastMeshSpec JSON for this diecast car.
Name: ${input.name || "Identify from photos"}
Model/Product Number: ${input.modelNumber || "Unknown"}
Photos attached: ${photos.length}`,
  ];

  const response = await ai.models.generateContent({
    model: getGeminiModel(),
    contents,
    config: {
      systemInstruction: MESH_SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseJsonSchema: MESH_SPEC_RESPONSE_SCHEMA,
    },
  });

  if (!response.text) {
    throw new Error("Gemini returned an empty 3D mesh specification.");
  }
  return JSON.parse(response.text) as DiecastMeshSpec;
}
