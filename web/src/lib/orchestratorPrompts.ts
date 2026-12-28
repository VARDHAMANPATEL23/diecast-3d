import { extractJsonPayload } from "@/lib/providerClient";
import { sanitizeBuilderCodeSafety, type ThreeCarMetadata } from "@/lib/threeFramework";

export type OrchestratorStep = "plan" | "build" | "critique" | "patch";

export interface VisionBlueprint {
  name: string;
  casting: string;
  modelNumber: string;
  dimensionsMm: { length: number; width: number; height: number };
  wheelbaseMm: number;
  silhouetteStyle: string;
  primaryBodyHex: string;
  secondaryTrimHex: string;
  glassHex: string;
  wheelSpec: string;
  keyFeatures: string[];
  loftStationsHint: string;
}

export interface RenderCritiqueResult {
  score: number;
  verdict: string;
  fixes: string[];
}

export const VISION_BLUEPRINT_SYSTEM_PROMPT = `You are a diecast industrial design analyst extracting precise 1:64 geometric specifications from reference photos.
COORDINATE CONVENTION: -Z is ALWAYS the FRONT of the car (hood, grille, headlights, front splitter), +Z is ALWAYS the REAR (tail, hatch, rear spoiler, exhausts), +Y is UP (wheels sit on y = 0), X = 0 is the centerline.
Ignore backgrounds. Prioritize user-uploaded photos over online reference images for exact colors, badges, window tint, and wheel finishes.
Respond ONLY with valid JSON matching:
{
  "name": string,
  "casting": string,
  "modelNumber": string,
  "dimensionsMm": { "length": number, "width": number, "height": number },
  "wheelbaseMm": number,
  "silhouetteStyle": string,
  "primaryBodyHex": string,
  "secondaryTrimHex": string,
  "glassHex": string,
  "wheelSpec": string,
  "keyFeatures": string[],
  "loftStationsHint": string
}`;

export const RENDER_CRITIC_SYSTEM_PROMPT = `You are an unforgiving automotive 3D visual QA reviewer comparing rendered Three.js previews (front-3/4, side-profile, rear-3/4) against real diecast photos and blueprint specs.
COORDINATE CONVENTION (MUST OBEY IN EVERY SUGGESTED FIX):
- -Z is ALWAYS FRONT (grille, headlights, front bumper, chin splitter, hood).
- +Z is ALWAYS REAR (taillights, rear bumper, roof spoiler, hatch, exhaust).
- +Y is UP (tires touch y = 0). X = 0 is centerline.
Note: Generated code only has THREE and H helpers (use H.makeColorTexture, H.applyBoxUVs, H.sculptLoft, H.extrudeZY, H.extrudeXY, H.tubeCurve, H.addWheel — NEVER suggest THREE.TextureLoader or external URLs).
Check specifically:
1. Front (-Z) vs Rear (+Z) orientation: verify bumper/headlights/hood are at -Z and spoiler/taillights are at +Z.
2. Stepped 3-box / station-wagon silhouette (low flat hood -> sloped windshield -> high cab roof -> steep rear hatch/trunk) instead of an unstepped loaf or bulky side box.
3. Proportions, ride height, wheel clearance & tire touch at y = 0, plus visible spoke count & fender mirrors.
4. Visible glass windows, Canvas livery decals/stripes, headlights, and material contrast.
Respond ONLY with valid JSON matching:
{
  "score": number, // integer 1..10
  "verdict": string,
  "fixes": string[] // concrete Three.js H-helper geometry/texture fixes using exact -Z front / +Z rear coordinates
}`;

export const ORCHESTRATOR_CODE_SYSTEM_PROMPT = `You are a master automotive 3D industrial designer & Three.js CAD engineer writing ONE complete JavaScript function buildCar(THREE, H) for a 1:64 diecast car in millimetres (+Y up, -Z front, +Z rear, X centered at 0, tires resting at y = 0).

AVAILABLE H HELPERS (no external imports, no DOM/fetch):
1. H.sculptLoft(stations, { subdivisions: 48, radialSegments: 18, creased: false, wheelArches: [{ z, radius, yCenter }] })
   Each station: { z, halfWidthBottom, halfWidthBelt, halfWidthTop, yBottom, yBelt, yTop, crown }
2. H.applyBoxUVs(geom) — optional 6-zone UV projection onto 1024x1024 Canvas PBR atlas
3. H.extrudeZY(pointsZY, widthX, { bevelSize: 0.35 }) — side-view [z,y] extruded across X [-widthX/2..+widthX/2]
4. H.extrudeXY(pointsXY, depthZ, { bevelSize: 0.35 }) — front-view [x,y] extruded across Z [-depthZ/2..+depthZ/2]
5. H.tubeCurve(points3d, radius, { tubularSegments: 24, radialSegments: 10, closed: false })
6. H.latheAxis(profile2d, { axis: 'x'|'y'|'z', sections: 28 })
7. H.addWheel(wheelsGroup, { x, y, z, radius, width, spokeCount, rimColor, rimMetalness, rimRoughness, rimLipColor })
8. H.makeColorTexture(1024, (ctx, w, h) => { ... })
9. H.finalizeCar({ body, glass, wheels, chassis, trim /* optional: engine, sunroof */ })

IMPORTANT RULES:
- COORDINATE ORIENTATION: -Z is FRONT (hood, grille, headlights, front bumper, chin splitter); +Z is REAR (rear hatch/trunk, taillights, rear roof spoiler, exhaust). NEVER put the front bumper at +Z or rear spoiler at -Z!
- STEPPED AUTOMOTIVE PROFILE: Build sedans, drift wagons, and pickups with a clear lower hood section (yTop ~ 12-13mm) stepping up along a raked windshield into the higher roof/greenhouse (yTop ~ 21-22mm), NOT a flat brick! Apply H.applyBoxUVs(geom) + H.makeColorTexture(1024, ...) so Canvas 2D paints crisp headlights, grille slats, and side stripes/tampos directly on the shell.
- group.add(mesh) returns group, NOT mesh. Create mesh first, position it, then add to group.
- Mount 'glass' as clean thin panels flush/sloped with the cabin pillars (NEVER oversize blocky boxes protruding outside the lower doors).
- Always sculpt visible front headlights + grille ('trim') at -Z and rear taillights + exhaust/wing ('trim'/'body') at +Z, plus crisp Canvas 2D sponsor stripes/logos on +X/-X door flanks inside H.makeColorTexture(1024, ...).
- Match the blueprint dimensions & features faithfully. Keep body recolorable: true.
Return ONLY valid JSON:
{
  "name": string,
  "casting": string,
  "modelNumber": string,
  "dimensionsMm": { "length": number, "width": number, "height": number },
  "parts": [{ "name": "body"|"glass"|"wheels"|"chassis"|"trim"|"engine"|"sunroof", "recolorable": boolean }],
  "builderCode": "function buildCar(THREE, H) { ... return H.finalizeCar({ body, glass, wheels, chassis, trim }); }"
}`;

export function buildPlanUserPrompt(input: {
  name?: string;
  modelNumber?: string;
  dimensionsHint?: string;
}): string {
  return [
    "Inspect the attached diecast car images and synthesize a strict geometric & visual blueprint for 3D Three.js reconstruction.",
    `Car Name: ${input.name || "Detect from photos"}`,
    `Model / Product Number: ${input.modelNumber || "Unknown"}`,
    input.dimensionsHint ? `External Dimension Reference: ${input.dimensionsHint}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildCodeUserPrompt(input: {
  name?: string;
  modelNumber?: string;
  buildMode: "edition_livery" | "clean_base";
  dimensionsHint?: string;
  blueprint?: VisionBlueprint | null;
  priorError?: string;
  priorCode?: string;
  fixes?: string[];
}): string {
  const modeNote =
    input.buildMode === "clean_base"
      ? "CLEAN BASE MODE: Paint 'body' in ONE solid base color with clean panel lines; skip noisy sponsor decals so the user can mod liveries in Garage Mod Studio."
      : "EDITION LIVERY MODE: Paint full edition badges, headlights, grilles, and side tampos on Canvas PBR textures & trim meshes.";

  const fixLines =
    input.fixes && input.fixes.length > 0
      ? `\nVisual Critic requested these exact geometry/material improvements:\n- ${input.fixes.join("\n- ")}`
      : "";

  return [
    "Build or refine the Three.js buildCar(THREE, H) function matching the photos & blueprint.",
    `Car Name: ${input.name || input.blueprint?.name || "Custom Diecast"}`,
    `Model Number: ${input.modelNumber || input.blueprint?.modelNumber || ""}`,
    input.dimensionsHint ? `External Dimension Reference: ${input.dimensionsHint}` : "",
    input.blueprint ? `\nBlueprint JSON:\n${JSON.stringify(input.blueprint, null, 2)}` : "",
    modeNote,
    fixLines,
    input.priorError ? `\nPrevious compile/runtime error to fix:\n${input.priorError}` : "",
    input.priorCode ? `\nPrevious builderCode to refine:\n${input.priorCode}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildCritiqueUserPrompt(input: {
  name?: string;
  modelNumber?: string;
  blueprint?: VisionBlueprint | null;
  previewCount: number;
  refCount: number;
}): string {
  return [
    `Compare the ${input.previewCount} rendered Three.js 3D preview images (labeled front-3-4, side-profile, rear-3-4) against the ${input.refCount} real diecast reference photo(s) and blueprint.`,
    `Car: ${input.name || input.blueprint?.name || "Diecast"} (${input.modelNumber || input.blueprint?.modelNumber || "n/a"})`,
    input.blueprint ? `Blueprint summary:\n${JSON.stringify(input.blueprint)}` : "",
    "Score similarity 1-10 and list concrete code fixes (dimensions, Z/Y coordinates, missing spoiler/splitter/exhausts, glass visibility, wheel fitment).",
  ]
    .filter(Boolean)
    .join("\n");
}

export function parseVisionBlueprint(raw: string, fallbackName = "Diecast Car", fallbackModel = ""): VisionBlueprint {
  const parsed = JSON.parse(extractJsonPayload(raw)) as Partial<VisionBlueprint>;
  const dims = parsed.dimensionsMm;
  return {
    name: String(parsed.name || fallbackName),
    casting: String(parsed.casting || parsed.name || fallbackName),
    modelNumber: String(parsed.modelNumber || fallbackModel),
    dimensionsMm: {
      length: Number(dims?.length) || 72,
      width: Number(dims?.width) || 30,
      height: Number(dims?.height) || 22,
    },
    wheelbaseMm: Number(parsed.wheelbaseMm) || 42,
    silhouetteStyle: String(parsed.silhouetteStyle || "custom diecast casting"),
    primaryBodyHex: String(parsed.primaryBodyHex || "#b8332a"),
    secondaryTrimHex: String(parsed.secondaryTrimHex || "#20232a"),
    glassHex: String(parsed.glassHex || "#1d2733"),
    wheelSpec: String(parsed.wheelSpec || "5-spoke alloy diecast wheels"),
    keyFeatures: Array.isArray(parsed.keyFeatures)
      ? parsed.keyFeatures.map(String).slice(0, 12)
      : [],
    loftStationsHint: String(parsed.loftStationsHint || ""),
  };
}

export function parseRenderCritique(raw: string): RenderCritiqueResult {
  const parsed = JSON.parse(extractJsonPayload(raw)) as {
    score?: number;
    verdict?: string;
    fixes?: unknown[];
  };
  const score = Math.max(1, Math.min(10, Math.round(Number(parsed.score) || 6)));
  return {
    score,
    verdict: String(parsed.verdict || "Visual check completed."),
    fixes: Array.isArray(parsed.fixes)
      ? parsed.fixes.map((x) => String(x).trim()).filter(Boolean).slice(0, 8)
      : [],
  };
}

export function parseOrchestratedCode(raw: string): { metadata: ThreeCarMetadata; builderCode: string } {
  const parsed = JSON.parse(extractJsonPayload(raw)) as {
    name?: string;
    casting?: string;
    modelNumber?: string;
    dimensionsMm?: { length?: number; width?: number; height?: number };
    parts?: Array<{ name?: string; recolorable?: boolean }>;
    builderCode?: string;
  };
  let code = String(parsed.builderCode || "").trim();
  if (code.startsWith("```")) {
    const lines = code.split(/\r?\n/);
    if (lines[0]?.startsWith("```")) lines.shift();
    if (lines[lines.length - 1]?.trim() === "```") lines.pop();
    code = lines.join("\n").trim();
  }
  if (!code || !/function\s+buildCar\b|buildCar\s*=/.test(code)) {
    throw new Error("Agent response did not contain a valid buildCar(THREE, H) function.");
  }
  sanitizeBuilderCodeSafety(code);

  const parts =
    Array.isArray(parsed.parts) && parsed.parts.length > 0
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
        length: Number(parsed.dimensionsMm?.length) || 72,
        width: Number(parsed.dimensionsMm?.width) || 30,
        height: Number(parsed.dimensionsMm?.height) || 22,
      },
      parts,
    },
    builderCode: code,
  };
}
