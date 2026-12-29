import * as THREE from "three";

export type LiveryPresetId =
  | "original"
  | "clean"
  | "kn_drift"
  | "jimports_blue"
  | "twin_racing"
  | "anniversary_80"
  | "custom_upload";

export type SurfaceDisplayMode = "diecast" | "white_clay";

export interface GarageModState {
  surfaceMode: SurfaceDisplayMode;
  liveryPreset: LiveryPresetId;
  customDecalText: string;
  customStickerDataUrl: string | null;
  rimColorHex: string;
  rideHeightMm: number;
  wheelTrackScale: number;
}

export const DEFAULT_GARAGE_MODS: GarageModState = {
  surfaceMode: "diecast",
  liveryPreset: "original",
  customDecalText: "",
  customStickerDataUrl: null,
  rimColorHex: "",
  rideHeightMm: 0,
  wheelTrackScale: 1.0,
};

export const LIVERY_PRESETS: ReadonlyArray<{ id: LiveryPresetId; label: string }> = [
  { id: "original", label: "Original" },
  { id: "clean", label: "Clean OEM" },
  { id: "kn_drift", label: "K&N Drift" },
  { id: "jimports_blue", label: "J-Imports Blue" },
  { id: "twin_racing", label: "Twin Stripes" },
  { id: "anniversary_80", label: "80th Starburst" },
  { id: "custom_upload", label: "Custom Sticker" },
];

export const RIM_SWATCHES: ReadonlyArray<{ name: string; hex: string }> = [
  { name: "Original", hex: "" },
  { name: "Bronze JDM", hex: "#9e7748" },
  { name: "Chrome Alloy", hex: "#e4e8ed" },
  { name: "Gold Mesh", hex: "#d4af37" },
  { name: "Stealth Matte", hex: "#1c1f24" },
];

function drawStarburstSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  text: string,
  fg: string,
  bg: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fg;
  ctx.beginPath();
  const teeth = 24;
  for (let i = 0; i < teeth * 2; i++) {
    const a = (Math.PI * i) / teeth;
    const r = i % 2 === 0 ? outerR : outerR * 0.8;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, outerR * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.fillStyle = fg;
  ctx.fillRect(-outerR * 0.7, -outerR * 0.24, outerR * 1.4, outerR * 0.48);

  ctx.fillStyle = bg;
  ctx.font = `bold ${Math.round(outerR * 0.34)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

/**
 * Paint a 1024x1024 6-zone Garage livery CanvasTexture matching `H.applyBoxUVs` zones
 * so any custom preset, number, or user-uploaded sticker renders sharply across both flanks + roof.
 */
export function buildGarageLiveryTexture(
  mods: GarageModState,
  baseHex: string,
  loadedSticker?: HTMLImageElement | null,
): THREE.CanvasTexture | null {
  if (mods.liveryPreset === "original" || mods.liveryPreset === "clean") {
    return null;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const paintBg =
    mods.liveryPreset === "jimports_blue" &&
    (baseHex.toLowerCase() === "#ffffff" || baseHex.toLowerCase() === "#f3f5f8")
      ? "#1b8fd8"
      : baseHex;

  ctx.fillStyle = paintBg;
  ctx.fillRect(0, 0, 1024, 1024);

  const hexNorm = paintBg.replace("#", "");
  const r = parseInt(hexNorm.slice(0, 2) || "ee", 16) || 238;
  const g = parseInt(hexNorm.slice(2, 4) || "ee", 16) || 238;
  const b = parseInt(hexNorm.slice(4, 6) || "ee", 16) || 238;
  const isLightPaint = (r * 0.299 + g * 0.587 + b * 0.114) > 165;
  const contrastInk = isLightPaint ? "#1f2630" : "#f2f3f0";
  const accentStripe = isLightPaint ? "#c92a35" : "#d92b2b";

  const label = mods.customDecalText.trim().slice(0, 14);
  const paintFlank = (x0: number, y0: number, w: number, h: number, frontOnRight: boolean) => {
    ctx.save();
    ctx.translate(x0, y0);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();

    if (mods.liveryPreset === "kn_drift") {
      // K&N orange/red/white drift livery stripes
      ctx.fillStyle = "#e85d22";
      ctx.fillRect(0, h * 0.56, w, h * 0.14);
      ctx.fillStyle = "#d92b2b";
      ctx.fillRect(0, h * 0.70, w, h * 0.11);
      ctx.fillStyle = "#f2f2ee";
      for (let i = 0; i < 6; i++) {
        const sx = frontOnRight ? w * 0.36 + i * 24 : w * 0.30 + i * 24;
        ctx.fillRect(sx, h * 0.52, 10, h * 0.32);
      }
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 46px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label || "K&N", frontOnRight ? w * 0.72 : w * 0.28, h * 0.64);
    } else if (mods.liveryPreset === "jimports_blue") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, h * 0.54, w, h * 0.18);
      ctx.fillStyle = "#d92b2b";
      ctx.fillRect(0, h * 0.58, w, h * 0.10);
      ctx.fillStyle = "#111317";
      ctx.font = "bold 36px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label || "NISSAN", w * 0.5, h * 0.64);
    } else if (mods.liveryPreset === "anniversary_80") {
      const emblemColor = isLightPaint ? accentStripe : "#ffffff";
      ctx.fillStyle = emblemColor;
      ctx.font = "bold 92px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("80", w * 0.38, h * 0.62);
      drawStarburstSeal(ctx, w * 0.62, h * 0.62, 52, label || "MATTEL", emblemColor, paintBg);
    } else if (mods.liveryPreset === "twin_racing") {
      ctx.fillStyle = contrastInk;
      ctx.fillRect(0, h * 0.66, w, h * 0.08);
      ctx.fillStyle = accentStripe;
      ctx.fillRect(0, h * 0.74, w, h * 0.03);
      if (label) {
        ctx.fillStyle = contrastInk;
        ctx.font = "bold 50px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, w * 0.5, h * 0.56);
      }
    }

    if (mods.liveryPreset === "custom_upload") {
      if (loadedSticker) {
        const aspect = loadedSticker.width / Math.max(1, loadedSticker.height);
        const drawH = h * 0.54;
        const drawW = Math.min(w * 0.72, drawH * aspect);
        ctx.drawImage(loadedSticker, (w - drawW) / 2, h * 0.40, drawW, drawH);
      }
      if (label) {
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#111317";
        ctx.lineWidth = 4;
        ctx.font = "bold 48px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeText(label, w * 0.5, h * 0.66);
        ctx.fillText(label, w * 0.5, h * 0.66);
      }
    }
    ctx.restore();
  };

  // Roof / Hood twin stripes zone [20..490, 20..328]
  if (mods.liveryPreset === "twin_racing") {
    ctx.fillStyle = contrastInk;
    ctx.fillRect(190, 20, 44, 308);
    ctx.fillRect(270, 20, 44, 308);
    ctx.fillStyle = accentStripe;
    ctx.fillRect(240, 20, 24, 308);
  } else if (mods.liveryPreset === "kn_drift") {
    ctx.fillStyle = "#e85d22";
    ctx.fillRect(218, 20, 68, 308);
  }

  // +X Right Flank & -X Left Flank
  paintFlank(532, 20, 472, 308, true);
  paintFlank(532, 358, 472, 307, false);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Project 6-zone automotive box UVs onto any body BufferGeometry so Garage decals & stickers
 * map consistently across hood, roof, and left/right flanks while preserving original UVs for reset.
 */
export function ensureCarBoxUVs(geom: THREE.BufferGeometry, targetBox?: THREE.Box3): void {
  if (geom.userData.hasBoxUvs) return;
  const existingUv = geom.getAttribute("uv");
  if (existingUv && !geom.userData.originalUv) {
    geom.userData.originalUv = existingUv.clone();
  }
  let bb = targetBox ?? null;
  if (!bb) {
    geom.computeBoundingBox();
    bb = geom.boundingBox;
  }
  if (!bb) return;
  const spanX = Math.max(1e-5, bb.max.x - bb.min.x);
  const spanY = Math.max(1e-5, bb.max.y - bb.min.y);
  const spanZ = Math.max(1e-5, bb.max.z - bb.min.z);
  const pos = geom.attributes.position;
  if (!pos) return;
  if (!geom.attributes.normal) geom.computeVertexNormals();
  const norm = geom.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i)), ny = norm.getY(i), nz = norm.getZ(i);
    const ux = (x - bb.min.x) / spanX;
    const uy = (y - bb.min.y) / spanY;
    const uz = (z - bb.min.z) / spanZ;
    let u = 0, v = 0;
    if (Math.abs(ny) > 0.52) {
      u = 0.02 + ux * 0.46;
      v = ny > 0 ? 0.68 + (1 - uz) * 0.30 : 0.02 + uz * 0.30;
    } else if (nx >= Math.abs(nz)) {
      u = norm.getX(i) > 0 ? 0.52 + (1 - uz) * 0.46 : 0.52 + uz * 0.46;
      v = norm.getX(i) > 0 ? 0.68 + uy * 0.30 : 0.35 + uy * 0.30;
    } else {
      u = nz <= 0 ? 0.02 + ux * 0.46 : 0.02 + (1 - ux) * 0.46;
      v = nz <= 0 ? 0.35 + uy * 0.30 : 0.02 + uy * 0.30;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geom.userData.hasBoxUvs = true;
}

/** Restore the mesh's pre-garage UVs when returning to Original factory paint. */
export function restoreOriginalUVs(geom: THREE.BufferGeometry): void {
  if (!geom.userData.hasBoxUvs) return;
  if (geom.userData.originalUv) {
    geom.setAttribute("uv", geom.userData.originalUv as THREE.BufferAttribute);
  }
  geom.userData.hasBoxUvs = false;
}
