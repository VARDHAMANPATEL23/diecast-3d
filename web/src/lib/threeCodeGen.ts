import { GoogleGenAI, Type, type Part } from "@google/genai";
import { normalizeProviderId } from "@/lib/aiSettings";
import { getCustomAiBaseUrl, getGeminiApiKey, getGeminiModel, getProviderApiKey } from "@/lib/env";
import type { UploadedPhotoInput, ProviderOverride } from "@/lib/gemini";
import {
  callOpenAICompatibleChat,
  extractJsonPayload,
  resolveOpenAICompatEndpoint,
} from "@/lib/providerClient";
import { sanitizeBuilderCodeSafety, type ThreeCarMetadata } from "@/lib/threeFramework";

export type { ThreeCarMetadata };
export { sanitizeBuilderCodeSafety };

export interface ThreeCarGenerationResult {
  metadata: ThreeCarMetadata;
  builderCode: string;
  modelUsed: string;
}

export const THREE_CODEGEN_SYSTEM_PROMPT = `You are a master automotive 3D industrial designer & Three.js CAD engineer recreating Hot Wheels / 1:64 diecast cars from photographs at museum-grade accuracy.

Instead of emitting tiny JSON primitives, write a COMPLETE procedural Three.js builder script in JavaScript defining:
  function buildCar(THREE, H) {
    // builds named THREE.Group sub-assemblies in MILLIMETRES (+Y up, -Z front, +Z rear, X centered at 0)
    // wheels touch y = 0 cleanly
    return H.finalizeCar({ body, glass, wheels, chassis, trim /* optional: engine, sunroof */ });
  }

CRITICAL RULES FOR USER COLORWAY PRIORITY:
- User-uploaded photos (labeled first) ALWAYS define the EXACT edition colors, decals, window tint, and wheel finishes. Online reference photos are ONLY for multi-angle 3D silhouette/sub-assembly structure—NEVER let an alternate online colorway override user photos!

AVAILABLE THREE & HELPER FRAMEWORK APIs (no external imports, no fetch, no DOM other than H canvas builders):
1. H.sculptLoft(stations, { subdivisions: 48, radialSegments: 18, creased: false, wheelArches: [{ z, radius, yCenter }], offsetX: 0 })
   - Each station: { z, halfWidthBottom, halfWidthBelt, halfWidthTop, yBottom, yBelt, yTop, crown }
   - Use creased=false for curved vans/rounded bodywork; creased=true for sharp stealth armor / trucks / aero wedges.
   - Use H.applyBoxUVs(geom) AFTER H.sculptLoft(...) if painting a 6-zone 1024x1024 livery atlas onto the loft!
2. H.extrudeZY(pointsZY, widthX, { bevelSize: 0.35 }) & H.extrudeXY(pointsXY, depthZ, { bevelSize: 0.35 })
   - PREFER THESE UNAMBIGUOUS HELPERS OVER raw beveledExtrude:
     * H.extrudeZY([[z, y], ...], widthX): Side-view profile in [z, y] spanning X [-widthX/2..+widthX/2]. Use for rear wings, side plates, side windows, cab silhouettes, and rear wing endplates! (e.g. a 24mm-wide wing blade = H.extrudeZY([[22, 23], [29, 25], [28, 26], [21, 24]], 24))
     * H.extrudeXY([[x, y], ...], depthZ): Front-view profile in [x, y] spanning Z [-depthZ/2..+depthZ/2]. Use for front splitters, front grilles, split front windshields! (e.g. left split windshield = H.extrudeXY([[-9, 13], [-1, 13], [-1, 18], [-9, 18]], 0.8) placed at z = -25)
   - CRITICAL THREE.JS TRAP: group.add(mesh) returns the GROUP (this), NOT the mesh! NEVER write group.add(new THREE.Mesh(...)).position.set(...), which shifts the whole group! Always write:
       const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); group.add(m);
   - Use shared coordinate constants (e.g. const WING_Z = 28; const BED_Y = 13.5;) so endplates, struts, wing blades, and splitters connect flush with ZERO floating gaps!
3. H.tubeCurve(points3d, radius, { tubularSegments: 24, radialSegments: 10, closed: false })
   - Smooth 3D Catmull-Rom tubular curves for wrap-around chrome bumpers, upturned twin exhausts, rollcages, wheelie bars, and A-arm suspension struts.
4. H.latheAxis(profile2d, { axis: 'x'|'y'|'z', sections: 28 })
   - Revolved axisymmetric profiles for jet turbine nozzles, velocity stacks, chrome headlight bowls, and domed caps.
5. H.addWheel(wheelsGroup, { x, y, z, radius, width, spokeCount, rimColor, rimMetalness, rimRoughness, rimLipColor })
   - Builds profiled rubber tire + alloy rim lip + spokes + inner brake drum + optional red/accent outer rim stripe.
6. H.makeColorTexture(1024, (ctx, w, h) => { ... }) & H.makeDataTexture(1024, (ctx, w, h) => { ... })
   - If you apply H.applyBoxUVs(geom), 1024x1024 pixel zones are EXACTLY (Y=0 top):
     * Top / Roof / Hood:      x [20..490],   y [20..328]   (front = bottom edge y=328, rear = top edge y=20)
     * +X Right Flank:         x [532..1004], y [20..328]   (front = right edge x=1004, rear = left edge x=532, roof = top edge y=20)
     * Front Fascia / Grille:  x [20..490],   y [358..665]  (top = y=358, bottom = y=665)
     * -X Left Flank:          x [532..1004], y [358..665]  (front = left edge x=532, rear = right edge x=1004, roof = top edge y=358)
     * Rear Fascia / Tail:     x [20..490],   y [696..1004] (top = y=696, bottom = y=1004)
     * Bottom Chassis:         x [532..1004], y [696..1004]
   - Or draw dedicated 2D decal planes/panels with custom materials (` + "`" + `map` + "`" + `) so every badge, vent, grille, louver, red aero lip, and window frame has razor-sharp color separation!

MULTI-SUBASSEMBLY ARCHITECTURE & VISUAL FIDELITY TARGETS:
- AVOID the "single soft loaf" trap! Do NOT wrap the entire car in a 4-5 station smooth loaf that buries the windshield or erases the truck bed / stealth fenders:
  * Pickups / Time-Attack Trucks (e.g. F-150 SuperTruck): Build a crisp STEPPED 3-zone silhouette (10-12 stations or beveled 'x'-axis extrudes): (1) boxy horizontal hood (yTop ~ 13-14mm to grille), (2) steep raked cab (yTop climbing sharply to 22-24mm), (3) abrupt vertical drop behind cab down to flat enclosed pickup bed (yTop ~ 13mm)! Place windshield & cab side 'glass' +0.6mm proud on the sloped cab face (color: 0x6cb8cc ice-blue or dark tint) so it is clearly visible, add a thin wide black splitter + vertical vanes + red chin valance ('trim'), ice-blue quad corner grille slats & hood vents, and thin high white rear wing on vertical black/white endplates above the bed!
  * Split-Nose Vans (e.g. VW Kool Kombi): Curve the nose smoothly over 10+ loft stations (halfWidth rounding smoothly at front & rear corners); mount flush dark split front windshields (+0.5mm proud of cab front rake!) + cab side door glass (+0.4mm proud); paint BOTH flanks with crisp "80 MATTEL" lockup (bold "8" beside a serrated starburst circle); mount raised 5-rib matte-black 'sunroof' on the white roof crown; leave an open dark rear engine bay ('engine' pulley + louver deck + twin upturned tubeCurve exhausts) under an angled cantilevered red rear wing, plus tubeCurve front wrap-around chrome bumper + twin slim wheelie bars & horizontal roller!
  * Stealth Open-Wheel Armor (e.g. Dark Knight Batmobile Tumbler): Keep the central nose fuselage NARROW (halfWidth <= 5.5mm at nose, halfWidth <= 11mm mid) with dark charcoal matte (color: 0x22252a, roughness: 0.68, metalness: 0.14)—NEVER a wide metallic grey soap bar! Build separate compact front wheel fender pods positioned over the open front tires (x = +/- 14mm) connected by tubeCurve A-arm struts, mount proud faceted crimson 'glass' (0xc91e2e, opacity: 0.88) cleanly ABOVE the narrow nose/cockpit spine so every crimson windshield facet is clearly visible, add 4 angled beveled rear tail fins (beveledExtrude), and extend a dark gunmetal latheAxis jet turbine nozzle straight out the rear!
- Give every distinct visual surface its OWN mesh & MeshPhysicalMaterial / MeshStandardMaterial inside the right group:
  * 'body' (recolorable: true): painted main shell + painted fenders + painted rear wing/endplates + painted mirror caps.
  * 'glass' (recolorable: false): ALWAYS protrude +0.4..0.6mm proud of surrounding cab pillars/nose so it NEVER hides inside 'body'.
  * 'wheels' (recolorable: false): 4 H.addWheel(...) calls matching exact front/rear stagger, spoke count, and rimLipColor.
  * 'chassis' (recolorable: false): stepped diecast underbody pan cleanly tucked above y >= 1.2mm.
  * 'trim' / 'engine' / 'sunroof' (recolorable: false): splitters, vents, chrome bumpers, exhausts, turbine nozzles, pulleys, sunroof ribs. Never set metalness > 0.25 on dark matte armor, plastic splitters, or cast-iron engine blocks!

OUTPUT CONTRACT:
Return ONLY valid JSON matching:
{
  "name": string,
  "casting": string,
  "modelNumber": string,
  "dimensionsMm": { "length": number, "width": number, "height": number },
  "parts": [{ "name": "body"|"glass"|"wheels"|"chassis"|"trim"|"engine"|"sunroof", "recolorable": boolean }],
  "builderCode": "function buildCar(THREE, H) { ... return H.finalizeCar({ body, glass, wheels, chassis, trim }); }"
}`;

const THREE_CODEGEN_RESPONSE_SCHEMA = {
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
        },
        required: ["name", "recolorable"],
      },
    },
    builderCode: { type: Type.STRING },
  },
  required: ["name", "casting", "modelNumber", "dimensionsMm", "parts", "builderCode"],
};

export function stripJsFences(code: string): string {
  const trimmed = code.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  const lines = trimmed.split(/\r?\n/);
  if (lines[0]?.startsWith("```")) lines.shift();
  if (lines[lines.length - 1]?.trim() === "```") lines.pop();
  return lines.join("\n").trim();
}

export function parseGenerationJson(raw: string): { metadata: ThreeCarMetadata; builderCode: string } {
  const parsed = JSON.parse(extractJsonPayload(raw)) as {
    name?: string;
    casting?: string;
    modelNumber?: string;
    dimensionsMm?: { length?: number; width?: number; height?: number };
    parts?: Array<{ name?: string; recolorable?: boolean }>;
    builderCode?: string;
  };
  const code = stripJsFences(String(parsed.builderCode || ""));
  if (!code || !/function\s+buildCar\b|buildCar\s*=/.test(code)) {
    throw new Error("AI response did not include a valid buildCar(THREE, H) function.");
  }
  const parts = Array.isArray(parsed.parts) && parsed.parts.length > 0
    ? parsed.parts
        .filter((p) => typeof p?.name === "string" && p.name.trim())
        .map((p) => ({ name: p.name!.trim(), recolorable: Boolean(p.recolorable) }))
    : [
        { name: "body", recolorable: true },
        { name: "glass", recolorable: false },
        { name: "wheels", recolorable: false },
        { name: "chassis", recolorable: false },
        { name: "trim", recolorable: false },
      ];
  return {
    metadata: {
      name: String(parsed.name || "Custom Diecast"),
      casting: String(parsed.casting || parsed.name || "Custom Diecast"),
      modelNumber: String(parsed.modelNumber || ""),
      dimensionsMm: {
        length: Number(parsed.dimensionsMm?.length) || 70,
        width: Number(parsed.dimensionsMm?.width) || 30,
        height: Number(parsed.dimensionsMm?.height) || 22,
      },
      parts,
    },
    builderCode: code,
  };
}

export interface LabeledPhotoInput extends UploadedPhotoInput {
  isOnlineRef?: boolean;
}

const GEMINI_REASONING_CANDIDATES = ["gemini-2.5-flash"];

async function callGeminiWithThinking(
  apiKey: string,
  preferredModel: string | undefined,
  systemInstruction: string,
  promptText: string,
  photos: LabeledPhotoInput[],
  responseSchema?: Record<string, unknown>,
  thinkingBudget = 6144,
): Promise<{ text: string; modelUsed: string }> {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 120_000 } });
  const preferred = preferredModel?.trim() || getGeminiModel();
  const candidates = [preferred, ...GEMINI_REASONING_CANDIDATES.filter((m) => m !== preferred)];
  const contents: Array<string | Part> = [];
  for (const photo of photos) {
    contents.push(
      photo.isOnlineRef
        ? "Online casting reference (for 3D multi-angle silhouette & mechanical parts only — do NOT override user photo colors):"
        : "User-uploaded photo (AUTHORITATIVE exact edition paint colors, decals, badges, and glass tint):",
    );
    contents.push({
      inlineData: {
        data: Buffer.from(photo.bytes).toString("base64"),
        mimeType: photo.mimeType,
      },
    });
  }
  contents.push(promptText);

  let lastErr: unknown;
  for (const model of candidates) {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const config: Record<string, unknown> = {
          systemInstruction,
          responseMimeType: "application/json",
        };
        if (responseSchema) {
          config.responseJsonSchema = responseSchema;
        }
        if (thinkingBudget >= 0) {
          config.thinkingConfig = { thinkingBudget };
        }
        const response = await ai.models.generateContent({
          model,
          contents,
          config,
        });
        if (response.text) {
          return { text: response.text, modelUsed: model };
        }
        lastErr = new Error(`Gemini returned empty response (${model}).`);
      } catch (err) {
        lastErr = err;
        const msg = String(err);
        if (/503|429|UNAVAILABLE|AbortError|timed out/i.test(msg) && attempt < 3) {
          await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
          continue;
        }
        if (/503|504|429|404|UNAVAILABLE|DEADLINE_EXCEEDED/i.test(msg)) {
          break;
        }
        throw err;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Gemini Three.js code-gen failed across candidate models.");
}

async function callAnthropicCode(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  promptText: string;
  photos: LabeledPhotoInput[];
}): Promise<string> {
  const content: Array<Record<string, unknown>> = [];
  for (const p of opts.photos) {
    content.push({
      type: "text",
      text: p.isOnlineRef ? "Online casting ref (shape/angles only):" : "User photo (authoritative colors & badges):",
    });
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: p.mimeType,
        data: Buffer.from(p.bytes).toString("base64"),
      },
    });
  }
  content.push({ type: "text", text: `${opts.promptText}\nRespond ONLY with valid JSON.` });

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": opts.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: 12000,
      system: opts.systemPrompt,
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
  const data = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
  const text = data.content?.find((b) => b.type === "text")?.text;
  if (!text) throw new Error("Anthropic returned empty response.");
  return text;
}

export async function runMultimodalJsonPrompt(opts: {
  systemPrompt: string;
  userPrompt: string;
  photos: LabeledPhotoInput[];
  geminiSchema?: Record<string, unknown>;
  thinkingBudget?: number;
  override?: ProviderOverride;
}): Promise<{ rawText: string; modelUsed: string; provider: string }> {
  const provider = normalizeProviderId(opts.override?.provider);
  let rawText: string;
  let modelUsed = opts.override?.model?.trim() || "";

  if (provider === "anthropic") {
    const apiKey = opts.override?.apiKey?.trim() || getProviderApiKey("anthropic") || "";
    if (!apiKey) throw new Error("API key required for provider 'anthropic'.");
    modelUsed = modelUsed || "claude-sonnet-4-20250514";
    rawText = await callAnthropicCode({
      apiKey,
      model: modelUsed,
      systemPrompt: opts.systemPrompt,
      promptText: opts.userPrompt,
      photos: opts.photos,
    });
  } else if (provider === "gemini") {
    const apiKey = opts.override?.apiKey?.trim() || getGeminiApiKey();
    if (!apiKey) throw new Error("API key is not configured for Gemini.");
    const res = await callGeminiWithThinking(
      apiKey,
      opts.override?.model,
      opts.systemPrompt,
      opts.userPrompt,
      opts.photos,
      opts.geminiSchema,
      opts.thinkingBudget,
    );
    rawText = res.text;
    modelUsed = res.modelUsed;
  } else {
    const customBase =
      opts.override?.baseUrl?.trim() ||
      (provider === "custom" ? getCustomAiBaseUrl() || undefined : undefined);
    const endpoint = resolveOpenAICompatEndpoint(provider, customBase);
    const apiKey = opts.override?.apiKey?.trim() || getProviderApiKey(provider) || "";
    if (!apiKey && provider !== "custom") {
      throw new Error(`API key required for provider '${provider}'.`);
    }
    modelUsed = modelUsed || endpoint.defaultModel;
    rawText = await callOpenAICompatibleChat({
      baseUrl: endpoint.baseUrl,
      apiKey,
      model: modelUsed,
      systemPrompt: `${opts.systemPrompt}\nRespond ONLY with valid JSON.`,
      userText: opts.userPrompt,
      photos: opts.photos,
      preferJsonObject: provider === "openai" || provider === "xai",
    });
  }

  return { rawText, modelUsed, provider };
}

export type ThreeBuildMode = "edition_livery" | "clean_base" | "white_clay";

export function buildThreeCarPrompt(input: {
  name?: string;
  modelNumber?: string;
  userPhotoCount: number;
  onlineRefCount: number;
  buildMode?: ThreeBuildMode;
  dimensionsHint?: string;
  blueprintSummary?: string;
  priorError?: string;
  priorCode?: string;
}): string {
  const modeInstructions =
    input.buildMode === "white_clay"
      ? `\nWHITE PLAIN CLAY / CAD TOPOLOGY MODE ACTIVE:
- Build the ENTIRE car in clean white clay / primer tones so EVERY vertex, chamfer, wheel-arch lip, hood scoop, louver vent, exposed engine blower, splitter canard, diffuser fin, and wing strut reads clearly without paint or stickers masking topology!
- 'body': crisp matte satin white clay (0xf3f5f8, roughness: 0.48, metalness: 0.06, NO stickers/text decals).
- 'glass': subtle pale ice-grey tinted acrylic (0xbcc6d4, roughness: 0.18, opacity: 0.78).
- 'trim' & 'engine': crisp light/mid grey CAD primer contrast (0xd8dde5 & 0x9aa3af) so blowers, side pipes, louvers, splitters, diffusers, and wing struts read cleanly against the white hull.
- 'chassis': pale slate-grey underbody pan (0xcad1dc) with detailed diffuser channels & rivet bosses.
- 'wheels': clean white/silver spokes with charcoal-grey rubber tires (0x3a3f46) touching y = 0.`
      : input.buildMode === "clean_base"
        ? `\nCLEAN BASE CASTING MODE ACTIVE:
- Focus 100% on authentic 3D body casting geometry, stepped cab/wagon/hatch greenhouse, wheel-arch flares, open hood cutouts + exposed inline/flat/V engine bay details, front grille slats, quad headlights, chrome wide bumpers, fender mirrors, rear roof spoiler, and exact spoke wheels!
- Keep the 'body' painted in ONE clean solid base color (NO messy text/sponsor stickers or noisy Canvas text decals!) so the user can apply their own liveries, racing stripes, and custom stickers inside the Garage Modding Studio afterward!`
        : `\nInspect every visible grille, splitter, wing strut, headlight/taillight, sunroof rib, engine bay pulley/exhaust, wheel spoke count, rim stripe, and tampo decal in the photos and sculpt them as real multi-material 3D sub-assemblies + 1024x1024 Canvas textures.`;

  return [
    `Design & write a richly detailed, edition-accurate Three.js buildCar(THREE, H) function for this diecast car.`,
    `Car Name: ${input.name || "Identify from photos"}`,
    `Model / Product Number: ${input.modelNumber || "Unknown"}`,
    input.dimensionsHint ? `External Dimension Reference: ${input.dimensionsHint}` : "",
    input.blueprintSummary ? `\nVERIFIED VISION BLUEPRINT:\n${input.blueprintSummary}` : "",
    `User photos attached: ${input.userPhotoCount}, Online reference photos: ${input.onlineRefCount}`,
    input.priorError
      ? `\nThe previous builderCode failed or scored poorly for these reasons:\n${input.priorError}\n\nPatch & improve this prior code cleanly and return the updated full builderCode:\n${input.priorCode || ""}`
      : modeInstructions,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function generateThreeCarBuilder(
  input: {
    name?: string;
    modelNumber?: string;
    photos: LabeledPhotoInput[];
    buildMode?: ThreeBuildMode;
    dimensionsHint?: string;
    thinkingBudget?: number;
    priorError?: string;
    priorCode?: string;
  },
  override?: ProviderOverride,
): Promise<ThreeCarGenerationResult> {
  const basePrompt = buildThreeCarPrompt({
    name: input.name,
    modelNumber: input.modelNumber,
    userPhotoCount: input.photos.filter((p) => !p.isOnlineRef).length,
    onlineRefCount: input.photos.filter((p) => p.isOnlineRef).length,
    buildMode: input.buildMode,
    dimensionsHint: input.dimensionsHint,
    priorError: input.priorError,
    priorCode: input.priorCode,
  });

  const { rawText, modelUsed } = await runMultimodalJsonPrompt({
    systemPrompt: THREE_CODEGEN_SYSTEM_PROMPT,
    userPrompt: basePrompt,
    photos: input.photos,
    geminiSchema: THREE_CODEGEN_RESPONSE_SCHEMA,
    thinkingBudget: input.thinkingBudget,
    override,
  });

  const parsed = parseGenerationJson(rawText);
  try {
    sanitizeBuilderCodeSafety(parsed.builderCode);
    if (/beveledExtrude\([\s\S]{0,220}axis\s*:\s*['"]x['"][\s\S]{0,120}\.rotateY/.test(parsed.builderCode)) {
      throw new Error(
        "Do NOT call .rotateY() on H.beveledExtrude(..., { axis: 'x' }) because beveledExtrude already aligns axis='x' along X!",
      );
    }
  } catch (guardErr) {
    if (!input.priorError && !/Unsafe token/.test(String(guardErr))) {
      return generateThreeCarBuilder(
        {
          ...input,
          priorError: guardErr instanceof Error ? guardErr.message : String(guardErr),
          priorCode: parsed.builderCode,
        },
        override,
      );
    }
    throw guardErr;
  }
  return {
    metadata: parsed.metadata,
    builderCode: parsed.builderCode,
    modelUsed,
  };
}
