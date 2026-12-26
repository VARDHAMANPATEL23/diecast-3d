"""Procedural PBR texture atlas generator (Base Color, Metallic/Roughness, Ambient Occlusion)."""

import json
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from pipeline.schema import LiverySpec


@dataclass(frozen=True)
class GeneratedPbrMaps:
    """Generated PBR texture maps and file paths."""

    base_color_path: Path
    metallic_roughness_path: Path
    occlusion_path: Path
    livery_path: Path
    base_color_img: Image.Image
    metallic_roughness_img: Image.Image
    occlusion_img: Image.Image


def _hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    clean = hex_color.lstrip("#")
    return (int(clean[0:2], 16), int(clean[2:4], 16), int(clean[4:6], 16))


def _clamp_byte(val: float) -> int:
    return max(0, min(255, round(val)))


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size=size)
    return ImageFont.load_default()


def generate_car_pbr_textures(
    livery: LiverySpec,
    out_dir: Path,
    size: int = 1024,
) -> GeneratedPbrMaps:
    """Build 4-quadrant normal-projected car UV atlas:
    - Top-Left  [0..0.5, 0..0.5]: Top / Roof / Sunroof / Stripes
    - Top-Right [0.5..1, 0..0.5]: Side Panels / Badges / Door Lines / Wheel-Arch AO
    - Bot-Left  [0..0.5, 0.5..1]: Front Fascia / Badge / Headlights / Grille
    - Bot-Right [0.5..1, 0.5..1]: Rear Fascia / Engine Bay / Taillights
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    half = size // 2
    s = size / 1024.0

    body_rgb = _hex_to_rgb(livery.bodyColorHex)
    roof_rgb = _hex_to_rgb(livery.roofColorHex) if livery.roofColorHex else body_rgb
    accent_rgb = _hex_to_rgb(livery.accentColorHex)
    sunroof_rgb = _hex_to_rgb(livery.sunroofColorHex)

    # Paint finish base roughness & metallic values (glTF MR texture: G=roughness, B=metallic)
    finish_defaults = {
        "gloss": (0.20, 0.32),
        "metallic": (0.24, 0.80),
        "satin": (0.44, 0.40),
        "matte": (0.76, 0.15),
    }
    base_rough, base_metal = finish_defaults[livery.paintFinish]
    base_rough = max(0.08, base_rough * (1.15 - 0.35 * livery.clearcoat))
    r_byte = _clamp_byte(base_rough * 255)
    m_byte = _clamp_byte(base_metal * 255)

    base_img = Image.new("RGB", (size, size), body_rgb)
    mr_img = Image.new("RGB", (size, size), (0, r_byte, m_byte))
    ao_img = Image.new("RGB", (size, size), (255, 255, 255))

    bd = ImageDraw.Draw(base_img)
    md = ImageDraw.Draw(mr_img)
    ad = ImageDraw.Draw(ao_img)

    # 1. TOP QUADRANT [0..half, 0..half]
    bd.rectangle([0, 0, half - 1, half - 1], fill=roof_rgb)
    if livery.roofColorHex:
        # Crisp painted roof border & drip-rail AO
        pad = int(28 * s)
        ad.rectangle([pad, pad, half - pad, half - pad], outline=(165, 165, 165), width=max(2, int(8 * s)))
    if livery.stripeStyle == "center":
        sw = int(42 * s)
        cx = half // 2
        bd.rectangle([cx - sw, 0, cx + sw, half - 1], fill=accent_rgb)
    if livery.hasSunroof:
        sr_l, sr_r = int(128 * s), int(384 * s)
        sr_t, sr_b = int(130 * s), int(360 * s)
        bd.rounded_rectangle([sr_l, sr_t, sr_r, sr_b], radius=int(18 * s), fill=sunroof_rgb)
        # Matte fabric/ribbed ragtop roughness + AO ridges
        md.rounded_rectangle([sr_l, sr_t, sr_r, sr_b], radius=int(18 * s), fill=(0, 198, 20))
        ad.rounded_rectangle([sr_l, sr_t, sr_r, sr_b], radius=int(18 * s), outline=(110, 110, 110), width=max(2, int(10 * s)))
        for rib in range(sr_t + int(24 * s), sr_b - int(18 * s), max(8, int(34 * s))):
            bd.line([(sr_l + int(12 * s), rib), (sr_r - int(12 * s), rib)], fill=(45, 48, 54), width=max(2, int(8 * s)))
            ad.line([(sr_l + int(12 * s), rib), (sr_r - int(12 * s), rib)], fill=(125, 125, 125), width=max(2, int(10 * s)))

    # 2. SIDE QUADRANT [half..size, 0..half]
    sx0, sy0 = half, 0
    if livery.roofColorHex:
        roof_band_h = int(105 * s)
        bd.rectangle([sx0, sy0, size - 1, sy0 + roof_band_h], fill=roof_rgb)
    if livery.stripeStyle == "side":
        bd.rectangle([sx0, int(250 * s), size - 1, int(295 * s)], fill=accent_rgb)

    # Door seam + handle
    door_x = sx0 + int(295 * s)
    seam_col = tuple(max(0, c - 45) for c in body_rgb)
    bd.line([(door_x, int(120 * s)), (door_x, int(440 * s))], fill=seam_col, width=max(1, int(3 * s)))
    ad.line([(door_x, int(120 * s)), (door_x, int(440 * s))], fill=(140, 140, 140), width=max(2, int(5 * s)))
    bd.rounded_rectangle(
        [door_x - int(36 * s), int(295 * s), door_x - int(10 * s), int(308 * s)],
        radius=int(3 * s),
        fill=(218, 222, 226),
    )
    md.rounded_rectangle(
        [door_x - int(36 * s), int(295 * s), door_x - int(10 * s), int(308 * s)],
        radius=int(3 * s),
        fill=(0, 35, 240),
    )

    # Side roundel / badge decal (e.g., "80 MATTEL")
    if livery.sideBadgeText.strip():
        tokens = livery.sideBadgeText.strip().split()
        main_txt = tokens[0][:4]
        sub_txt = " ".join(tokens[1:])[:10]
        cx, cy = sx0 + int(195 * s), int(255 * s)
        rad = int(95 * s)
        bd.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=accent_rgb)
        bd.ellipse([cx - rad + int(12 * s), cy - rad + int(12 * s), cx + rad - int(12 * s), cy + rad - int(12 * s)], fill=body_rgb)
        font_big = _load_font(max(12, int(84 * s)))
        bd.text((cx - int(58 * s), cy - int(48 * s)), main_txt, fill=accent_rgb, font=font_big)
        if sub_txt:
            rx, ry = cx + int(68 * s), cy + int(4 * s)
            r2 = int(52 * s)
            bd.ellipse([rx - r2, ry - r2, rx + r2, ry + r2], fill=accent_rgb)
            font_small = _load_font(max(8, int(20 * s)))
            bd.text((rx - int(38 * s), ry - int(10 * s)), sub_txt, fill=body_rgb, font=font_small)

    # Lower rocker & wheel-well occlusion shadows on side panels
    for wx in (sx0 + int(145 * s), sx0 + int(375 * s)):
        wy = int(465 * s)
        wr = int(78 * s)
        ad.ellipse([wx - wr, wy - wr, wx + wr, wy + wr], fill=(95, 95, 95))
    ad.rectangle([sx0, int(450 * s), size - 1, half - 1], fill=(120, 120, 120))

    # 3. FRONT FASCIA QUADRANT [0..half, half..size]
    fx0, fy0 = 0, half
    if livery.roofColorHex:
        bd.rectangle([fx0, fy0, half - 1, fy0 + int(100 * s)], fill=roof_rgb)
    # V-nose contour highlight
    if livery.stripeStyle == "v_nose":
        bd.polygon(
            [(fx0 + int(40 * s), fy0 + int(190 * s)), (fx0 + half // 2, fy0 + int(420 * s)), (fx0 + half - int(40 * s), fy0 + int(190 * s))],
            outline=accent_rgb,
            width=max(2, int(8 * s)),
        )
    # Headlights
    if livery.headlightStyle in ("round", "twin"):
        for hx in (fx0 + int(120 * s), fx0 + int(392 * s)):
            hy = fy0 + int(350 * s)
            hr = int(34 * s)
            bd.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=(235, 238, 242), outline=(140, 145, 152), width=max(1, int(3 * s)))
            md.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=(0, 28, 220))
            ad.ellipse([hx - hr - int(4 * s), hy - hr - int(4 * s), hx + hr + int(4 * s), hy + hr + int(4 * s)], outline=(140, 140, 140), width=max(1, int(4 * s)))
            # Amber upper turn signal
            tx, ty, tr = hx, fy0 + int(275 * s), int(14 * s)
            bd.ellipse([tx - tr, ty - tr, tx + tr, ty + tr], fill=(232, 122, 32), outline=accent_rgb, width=max(1, int(2 * s)))
    # Front grille / emblem
    if livery.frontBadgeText.strip():
        bx, by = fx0 + half // 2, fy0 + int(275 * s)
        br = int(40 * s)
        bd.ellipse([bx - br, by - br, bx + br, by + br], fill=(224, 228, 232), outline=(90, 95, 102), width=max(2, int(4 * s)))
        md.ellipse([bx - br, by - br, bx + br, by + br], fill=(0, 30, 240))
        font_em = _load_font(max(10, int(30 * s)))
        bd.text((bx - int(26 * s), by - int(17 * s)), livery.frontBadgeText.strip()[:4], fill=(40, 44, 48), font=font_em)
    ad.rectangle([fx0, size - int(55 * s), half - 1, size - 1], fill=(130, 130, 130))

    # 4. REAR FASCIA QUADRANT [half..size, half..size]
    rx0, ry0 = half, half
    # Rear dark engine bay / vents
    ex_l, ex_r = rx0 + int(105 * s), rx0 + int(407 * s)
    ex_t, ex_b = ry0 + int(190 * s), ry0 + int(445 * s)
    bd.rectangle([ex_l, ex_t, ex_r, ex_b], fill=(38, 40, 44))
    md.rectangle([ex_l, ex_t, ex_r, ex_b], fill=(0, 140, 165))
    ad.rectangle([ex_l, ex_t, ex_r, ex_b], fill=(95, 95, 95))
    # Engine pulley & blower highlight
    px, py = rx0 + half // 2, ry0 + int(345 * s)
    bd.ellipse([px - int(36 * s), py - int(36 * s), px + int(36 * s), py + int(36 * s)], fill=(120, 126, 134), outline=(55, 58, 64), width=max(2, int(4 * s)))
    # Taillights
    for tx in (rx0 + int(60 * s), rx0 + int(452 * s)):
        bd.rectangle([tx - int(18 * s), ry0 + int(350 * s), tx + int(18 * s), ry0 + int(410 * s)], fill=(210, 28, 28), outline=accent_rgb, width=max(1, int(4 * s)))
        md.rectangle([tx - int(18 * s), ry0 + int(350 * s), tx + int(18 * s), ry0 + int(410 * s)], fill=(0, 40, 40))

    # Apply AO blur & strength scaling
    ao_blur = ao_img.filter(ImageFilter.GaussianBlur(radius=max(2, int(10 * s))))
    if livery.aoStrength < 1.0:
        white = Image.new("RGB", (size, size), (255, 255, 255))
        ao_blur = Image.blend(white, ao_blur, livery.aoStrength)

    base_path = out_dir / "base_color.png"
    mr_path = out_dir / "metallic_roughness.png"
    ao_path = out_dir / "occlusion.png"
    livery_path = out_dir / "livery.json"

    base_img.save(base_path, format="PNG")
    mr_img.save(mr_path, format="PNG")
    ao_blur.save(ao_path, format="PNG")
    livery_path.write_text(json.dumps(livery.model_dump(), indent=2), encoding="utf-8")

    return GeneratedPbrMaps(
        base_color_path=base_path,
        metallic_roughness_path=mr_path,
        occlusion_path=ao_path,
        livery_path=livery_path,
        base_color_img=base_img,
        metallic_roughness_img=mr_img,
        occlusion_img=ao_blur,
    )
