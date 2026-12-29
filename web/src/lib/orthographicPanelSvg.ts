import type { VisionBlueprint } from "@/lib/orchestratorPrompts";

function esc(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Render a clean 4-view orthographic CAD sheet (`Side`, `Top`, `Front`, `Rear`)
 * from an extracted `VisionBlueprint` so the user can verify proportions & orientation
 * before launching Stage 2 3D geometry generation.
 */
export function renderOrthographicPanelSvg(bp: VisionBlueprint): string {
  const L = Math.max(40, Math.min(95, bp.dimensionsMm.length || 72));
  const W = Math.max(20, Math.min(55, bp.dimensionsMm.width || 30));
  const H = Math.max(12, Math.min(40, bp.dimensionsMm.height || 21));
  const wb = Math.max(22, Math.min(L * 0.78, bp.wheelbaseMm || L * 0.58));
  const rW = Math.max(3.5, Math.min(11, H * 0.27));

  // Side view scale & placement inside left half (x 40..420, y 40..175)
  const sScale = 340 / L;
  const sideY0 = 152;
  const sx = (z: number) => 55 + (z + L / 2) * sScale;
  const sy = (y: number) => sideY0 - y * sScale;
  const zFrontAxle = -wb / 2;
  const zRearAxle = wb / 2;

  const sideSilhouette = [
    [sx(-L * 0.5), sy(H * 0.12)],
    [sx(-L * 0.48), sy(H * 0.36)],
    [sx(-L * 0.36), sy(H * 0.54)],
    [sx(-L * 0.17), sy(H * 0.62)],
    [sx(-L * 0.04), sy(H * 0.96)],
    [sx(L * 0.14), sy(H * 0.98)],
    [sx(L * 0.36), sy(H * 0.72)],
    [sx(L * 0.49), sy(H * 0.62)],
    [sx(L * 0.5), sy(H * 0.22)],
  ]
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");

  // Top view inside lower-left (x 55..395, cy=255)
  const tyMid = 255;
  const topPoly = [
    [sx(-L * 0.5), tyMid - W * 0.32 * sScale],
    [sx(-L * 0.35), tyMid - W * 0.49 * sScale],
    [sx(0), tyMid - W * 0.47 * sScale],
    [sx(L * 0.35), tyMid - W * 0.5 * sScale],
    [sx(L * 0.5), tyMid - W * 0.36 * sScale],
    [sx(L * 0.5), tyMid + W * 0.36 * sScale],
    [sx(L * 0.35), tyMid + W * 0.5 * sScale],
    [sx(0), tyMid + W * 0.47 * sScale],
    [sx(-L * 0.35), tyMid + W * 0.49 * sScale],
    [sx(-L * 0.5), tyMid + W * 0.32 * sScale],
  ]
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");

  // Front & Rear views on right side (cx=565, front y=152, rear y=285)
  const cx = 565;
  const fY0 = 152;
  const rY0 = 288;
  const frontPoly = [
    [cx - (W * 0.48) * sScale, fY0 - H * 0.1 * sScale],
    [cx - (W * 0.49) * sScale, fY0 - H * 0.52 * sScale],
    [cx - (W * 0.34) * sScale, fY0 - H * 0.94 * sScale],
    [cx + (W * 0.34) * sScale, fY0 - H * 0.94 * sScale],
    [cx + (W * 0.49) * sScale, fY0 - H * 0.52 * sScale],
    [cx + (W * 0.48) * sScale, fY0 - H * 0.1 * sScale],
  ]
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");

  const rearPoly = [
    [cx - (W * 0.48) * sScale, rY0 - H * 0.14 * sScale],
    [cx - (W * 0.5) * sScale, rY0 - H * 0.58 * sScale],
    [cx - (W * 0.34) * sScale, rY0 - H * 0.95 * sScale],
    [cx + (W * 0.34) * sScale, rY0 - H * 0.95 * sScale],
    [cx + (W * 0.5) * sScale, rY0 - H * 0.58 * sScale],
    [cx + (W * 0.48) * sScale, rY0 - H * 0.14 * sScale],
  ]
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 340" width="700" height="340">
  <rect width="700" height="340" fill="#13171d" rx="8"/>
  <g stroke="#29323d" stroke-width="1">
    <line x1="20" y1="185" x2="435" y2="185"/>
    <line x1="450" y1="20" x2="450" y2="320"/>
    <line x1="465" y1="185" x2="680" y2="185"/>
  </g>
  <g fill="#f3f5f8" fill-opacity="0.08" stroke="#9fc7b8" stroke-width="1.8" stroke-linejoin="round">
    <polygon points="${sideSilhouette}"/>
    <polygon points="${topPoly}"/>
    <polygon points="${frontPoly}"/>
    <polygon points="${rearPoly}"/>
  </g>
  <g fill="#13171d" stroke="#d8dde5" stroke-width="2">
    <circle cx="${sx(zFrontAxle).toFixed(1)}" cy="${sy(rW).toFixed(1)}" r="${(rW * sScale).toFixed(1)}"/>
    <circle cx="${sx(zRearAxle).toFixed(1)}" cy="${sy(rW).toFixed(1)}" r="${(rW * sScale).toFixed(1)}"/>
  </g>
  <g fill="#d8dde5" font-family="system-ui, sans-serif" font-size="11">
    <text x="28" y="34">${esc(bp.name)} · Side elevation (L ${L.toFixed(1)}mm · WB ${wb.toFixed(1)}mm)</text>
    <text x="28" y="204">Top plan (W ${W.toFixed(1)}mm)</text>
    <text x="468" y="34">Front (-Z)</text>
    <text x="468" y="204">Rear (+Z)</text>
  </g>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
