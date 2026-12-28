import { extractJsonPayload } from "@/lib/providerClient";
import { sanitizeBuilderCodeSafety, type ThreeCarMetadata } from "@/lib/threeFramework";

export type OrchestratorStep = "plan" | "build" | "critique" | "patch";

export interface SpatialViewsSpec {
  front: string;
  rear: string;
  top: string;
  bottom: string;
  sides: string;
  angled: string;
}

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
  spatialViews?: SpatialViewsSpec;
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
  "loftStationsHint": string,
  "spatialViews": {
    "front": string,
    "rear": string,
    "top": string,
    "bottom": string,
    "sides": string,
    "angled": string
  }
}`;

export const RENDER_CRITIC_SYSTEM_PROMPT = `You are an unforgiving automotive 3D visual QA reviewer comparing rendered Three.js previews (front-3/4, side-profile, rear-3/4) against real diecast photos and blueprint specs.
COORDINATE CONVENTION (MUST OBEY IN EVERY SUGGESTED FIX):
- -Z is ALWAYS FRONT (grille, headlights, front bumper, chin splitter, hood).
- +Z is ALWAYS REAR (taillights, rear bumper, roof spoiler, hatch, exhaust).
- +Y is UP (tires touch y = 0). X = 0 is centerline.
Note: Generated code only has THREE and H helpers (use H.makeColorTexture, H.applyBoxUVs, H.sculptLoft, H.extrudeZY, H.extrudeXY, H.tubeCurve, H.addWheel — NEVER suggest THREE.TextureLoader or external URLs).
Check strictly:
1. Front (-Z) vs Rear (+Z) orientation: verify nose/splitter/headlights are at -Z and wing/diffuser/taillights are at +Z.
2. Sculpted multi-station 3D silhouette (tapered nose, pronounced wheel-arch flares, pinched waist cutouts for exposed engines/fenders, sloped windshield/canopy, rear haunches, recessed grille cavity) instead of a bloated rectangle or primitive flat boxes.
3. Proportions, ride height, wheel clearance & tire touch at y = 0, plus visible spoke count & rim profile.
4. Mechanical & aero detail fidelity: tall multi-part exposed engine blowers + side pipes, swept wing with thin struts & angled endplates, front canards/splitter, rear diffuser fins, and proper glass windows.
Scoring calibration: score <= 5 if silhouettes or exposed engines/wings are crude rectangular boxes; NEVER score >= 8 unless tapered nose, sculpted fenders, canopy, wing struts, and engine details all read cleanly in 3D.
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
- STEPPED & PINCHED AUTOMOTIVE PROFILE: Never build a bloated uniform-width rectangle! Use 10-14 sculptLoft stations with realistic planform taper at nose (-Z) and tail (+Z), inward waist pinches or wheel-arch cutouts where exposed engines/open wheels sit, and sloped canopy profiles. Apply H.applyBoxUVs(geom) + H.makeColorTexture(1024, ...) when decals/grilles are requested.
- MULTI-PART MECHANICAL DETAILING: Build exposed engines from layered cylinders/lathe/beveled blocks + intake scoops + H.tubeCurve side exhaust pipes; build rear wings from H.extrudeZY curved wing blade + separate left/right vertical pylons + outer H.extrudeZY endplates; build splitters & rear diffusers from H.extrudeXY / beveled fins cleanly attached to chassis.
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
  angleFocus?: string;
}): string {
  return [
    "Inspect the attached diecast car images and synthesize a strict geometric & visual blueprint for 3D Three.js reconstruction.",
    input.angleFocus ? `Assigned camera angles for this spatial worker: ${input.angleFocus}. Detail every feature visible from these views cleanly inside spatialViews.` : "",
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
  buildMode: "edition_livery" | "clean_base" | "white_clay";
  dimensionsHint?: string;
  blueprint?: VisionBlueprint | null;
  priorError?: string;
  priorCode?: string;
  fixes?: string[];
}): string {
  const effectiveBlueprint =
    input.blueprint && input.buildMode === "white_clay"
      ? {
          ...input.blueprint,
          primaryBodyHex: "#f3f5f8",
          secondaryTrimHex: "#cfd5de",
          glassHex: "#b8c2cf",
        }
      : input.blueprint;

  const modeNote =
    input.buildMode === "white_clay"
      ? "CRITICAL OVERRIDE — WHITE PLAIN 3D CLAY TOPOLOGY MODE: Ignore all green/blue/red/painted colors from the photos! Paint EVERY body surface in satin white clay (#f3f5f8, roughness 0.48, metalness 0.06, NO decals/stickers), 'glass' in translucent cool pale grey (#b8c2cf, opacity 0.78), 'chassis' in light grey (#d0d6df), 'trim'/'engine' in crisp light-to-mid primer greys (#dce1e8 and #9aa3af), and 'wheels' in silver spokes + charcoal tires so every vertex, louver, blower, pipe, splitter, diffuser fin, and strut reads cleanly as a white clay master buck!"
      : input.buildMode === "clean_base"
        ? "CLEAN BASE MODE: Paint 'body' in ONE solid base color with clean panel lines; skip noisy sponsor decals so the user can mod liveries in Garage Mod Studio."
        : "EDITION LIVERY MODE: Paint full edition badges, headlights, grilles, and side tampos on Canvas PBR textures & trim meshes.";

  const fixLines =
    input.fixes && input.fixes.length > 0
      ? `\nVisual Critic requested these exact geometry/material improvements:\n- ${input.fixes.join("\n- ")}`
      : "";

  return [
    "Build or refine the Three.js buildCar(THREE, H) function matching the photos & 6-view spatial blueprint.",
    `Car Name: ${input.name || effectiveBlueprint?.name || "Custom Diecast"}`,
    `Model Number: ${input.modelNumber || effectiveBlueprint?.modelNumber || ""}`,
    input.dimensionsHint ? `External Dimension Reference: ${input.dimensionsHint}` : "",
    effectiveBlueprint ? `\n6-View Spatial Blueprint JSON:\n${JSON.stringify(effectiveBlueprint, null, 2)}` : "",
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
  previewLabels?: string[];
  buildMode?: "edition_livery" | "clean_base" | "white_clay";
}): string {
  const viewList = input.previewLabels?.length
    ? input.previewLabels.join(", ")
    : "angled, side, front, rear, top, bottom";
  const clayNote =
    input.buildMode === "white_clay"
      ? "NOTE: Target output is intentionally WHITE PLAIN CLAY (focus 100% on 3D geometry, vertex contours, wheel arches, exposed engine bays, splitter, diffuser, rear wing, and proportions — do NOT deduct points for missing color paint or livery stickers)."
      : "";
  return [
    `Compare the ${input.previewCount} rendered Three.js 3D preview images (${viewList}) against the ${input.refCount} real diecast reference photo(s) and 6-view spatial blueprint.`,
    `Car: ${input.name || input.blueprint?.name || "Diecast"} (${input.modelNumber || input.blueprint?.modelNumber || "n/a"})`,
    clayNote,
    input.blueprint ? `Blueprint summary:\n${JSON.stringify(input.blueprint)}` : "",
    "Score geometric & detail accuracy 1-10 and list concrete H-helper code fixes (exact Z/Y coordinates, missing splitters, diffusers, exposed engines, exhausts, louvers, canopy profile, wing struts, wheel fitment).",
  ]
    .filter(Boolean)
    .join("\n");
}

export function mergeVisionBlueprints(a: VisionBlueprint, b: VisionBlueprint): VisionBlueprint {
  const pickLongest = (s1?: string, s2?: string) => {
    const t1 = (s1 || "").trim();
    const t2 = (s2 || "").trim();
    if (!t1) return t2;
    if (!t2) return t1;
    return t1 === t2 ? t1 : t1.length >= t2.length ? `${t1}; ${t2}`.slice(0, 320) : `${t2}; ${t1}`.slice(0, 320);
  };
  const features = Array.from(new Set([...a.keyFeatures, ...b.keyFeatures])).slice(0, 16);
  return {
    name: a.name || b.name,
    casting: a.casting || b.casting,
    modelNumber: a.modelNumber || b.modelNumber,
    dimensionsMm: {
      length: Math.round(((a.dimensionsMm.length + b.dimensionsMm.length) / 2) * 10) / 10,
      width: Math.round(((a.dimensionsMm.width + b.dimensionsMm.width) / 2) * 10) / 10,
      height: Math.round(((a.dimensionsMm.height + b.dimensionsMm.height) / 2) * 10) / 10,
    },
    wheelbaseMm: Math.round(((a.wheelbaseMm + b.wheelbaseMm) / 2) * 10) / 10,
    silhouetteStyle: a.silhouetteStyle.length >= b.silhouetteStyle.length ? a.silhouetteStyle : b.silhouetteStyle,
    primaryBodyHex: a.primaryBodyHex,
    secondaryTrimHex: a.secondaryTrimHex,
    glassHex: a.glassHex,
    wheelSpec: a.wheelSpec.length >= b.wheelSpec.length ? a.wheelSpec : b.wheelSpec,
    keyFeatures: features,
    loftStationsHint: pickLongest(a.loftStationsHint, b.loftStationsHint),
    spatialViews: {
      front: pickLongest(a.spatialViews?.front, b.spatialViews?.front),
      rear: pickLongest(a.spatialViews?.rear, b.spatialViews?.rear),
      top: pickLongest(a.spatialViews?.top, b.spatialViews?.top),
      bottom: pickLongest(a.spatialViews?.bottom, b.spatialViews?.bottom),
      sides: pickLongest(a.spatialViews?.sides, b.spatialViews?.sides),
      angled: pickLongest(a.spatialViews?.angled, b.spatialViews?.angled),
    },
  };
}

export function parseVisionBlueprint(raw: string, fallbackName = "Diecast Car", fallbackModel = ""): VisionBlueprint {
  const parsed = JSON.parse(extractJsonPayload(raw)) as Partial<VisionBlueprint>;
  const dims = parsed.dimensionsMm;
  const sv = parsed.spatialViews;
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
    spatialViews: sv
      ? {
          front: String(sv.front || ""),
          rear: String(sv.rear || ""),
          top: String(sv.top || ""),
          bottom: String(sv.bottom || ""),
          sides: String(sv.sides || ""),
          angled: String(sv.angled || ""),
        }
      : undefined,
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
