"""Procedural 6-zone PBR texture atlas generator (Base Color, Metallic/Roughness, Ambient Occlusion)."""

import json
import math
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from pipeline.schema import DimensionsMm, LiverySpec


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


def _draw_side_flank(
    bd: ImageDraw.ImageDraw,
    md: ImageDraw.ImageDraw,
    ad: ImageDraw.ImageDraw,
    livery: LiverySpec,
    body_rgb: tuple[int, int, int],
    roof_rgb: tuple[int, int, int],
    accent_rgb: tuple[int, int, int],
    window_rgb: tuple[int, int, int],
    bumper_rgb: tuple[int, int, int] | None,
    x0: int,
    y0: int,
    zone_w: int,
    zone_h: int,
    front_on_right: bool,
    aspect_comp: float,
    s: float,
) -> None:
    """Paint one flank (+X with front on right, or -X with front on left)."""
    x1 = x0 + zone_w
    y1 = y0 + zone_h

    if livery.roofColorHex:
        roof_h = int(52 * s)
        bd.rectangle([x0, y0, x1, y0 + roof_h], fill=roof_rgb)
        ad.line([(x0, y0 + roof_h), (x1, y0 + roof_h)], fill=(145, 145, 145), width=max(2, int(4 * s)))

    def map_x(front_frac: float) -> int:
        # front_frac=0 is rear (+Z), 1 is front (-Z)
        u = front_frac if front_on_right else (1.0 - front_frac)
        return x0 + int(u * zone_w)

    # Side glass (cab front door window or full side window)
    if livery.sideWindowStyle == "cab":
        xa, xb = sorted((map_x(0.66), map_x(0.92)))
        win_box = [xa, y0 + int(56 * s), xb, y0 + int(146 * s)]
        bd.rounded_rectangle(win_box, radius=int(10 * s), fill=window_rgb, outline=(36, 40, 44), width=max(2, int(5 * s)))
        md.rounded_rectangle(win_box, radius=int(10 * s), fill=(0, 18, 42))
        ad.rounded_rectangle(win_box, radius=int(10 * s), outline=(120, 120, 120), width=max(2, int(5 * s)))
    elif livery.sideWindowStyle == "full":
        xa, xb = sorted((map_x(0.24), map_x(0.84)))
        win_box = [xa, y0 + int(56 * s), xb, y0 + int(140 * s)]
        bd.rounded_rectangle(win_box, radius=int(12 * s), fill=window_rgb, outline=(36, 40, 44), width=max(2, int(5 * s)))
        md.rounded_rectangle(win_box, radius=int(12 * s), fill=(0, 18, 42))
        ad.rounded_rectangle(win_box, radius=int(12 * s), outline=(120, 120, 120), width=max(2, int(5 * s)))

    if livery.stripeStyle == "side":
        bd.rectangle([x0, y0 + int(170 * s), x1, y0 + int(198 * s)], fill=accent_rgb)

    # Door cut line + chrome handle (skip passenger door chrome handle on matte stealth vehicles)
    if not (livery.paintFinish == "matte" and livery.sideWindowStyle == "slit"):
        door_x = map_x(0.62)
        seam_col = tuple(max(0, c - 45) for c in body_rgb)
        bd.line([(door_x, y0 + int(56 * s)), (door_x, y0 + int(288 * s))], fill=seam_col, width=max(1, int(3 * s)))
        ad.line([(door_x, y0 + int(56 * s)), (door_x, y0 + int(288 * s))], fill=(140, 140, 140), width=max(2, int(4 * s)))
        hx0, hx1 = sorted((map_x(0.66), map_x(0.73)))
        bd.rounded_rectangle([hx0, y0 + int(176 * s), hx1, y0 + int(186 * s)], radius=int(3 * s), fill=(224, 228, 232))
        md.rounded_rectangle([hx0, y0 + int(176 * s), hx1, y0 + int(186 * s)], radius=int(3 * s), fill=(0, 32, 240))
    else:
        seam_col = tuple(max(0, c - 14) for c in body_rgb)
        is_stealth = livery.sideWindowStyle == "slit" or livery.paintFinish in ("matte", "satin")
        seam_fill = tuple(min(255, c + 12) for c in body_rgb) if (is_stealth and max(body_rgb) < 55) else seam_col
        for fx in (0.35, 0.58, 0.78):
            sx_line = map_x(fx)
            bd.line([(sx_line, y0 + int(45 * s)), (sx_line, y0 + int(250 * s))], fill=seam_fill, width=max(1, int(2 * s)))
            ad.line([(sx_line, y0 + int(45 * s)), (sx_line, y0 + int(250 * s))], fill=(150, 150, 150), width=max(2, int(4 * s)))
            if is_stealth:
                rivet_col = tuple(min(255, c + 24) for c in body_rgb)
                for ry_off in (68, 124, 182, 232):
                    ry = y0 + int(ry_off * s)
                    rx_r = max(1, int(2 * s))
                    bd.ellipse([sx_line + int(5 * s) - rx_r, ry - rx_r, sx_line + int(5 * s) + rx_r, ry + rx_r], fill=rivet_col)
        if is_stealth:
            bd.line([(x0 + int(20 * s), y0 + int(152 * s)), (x1 - int(20 * s), y0 + int(152 * s))], fill=seam_fill, width=max(1, int(2 * s)))
            ad.line([(x0 + int(20 * s), y0 + int(152 * s)), (x1 - int(20 * s), y0 + int(152 * s))], fill=(155, 155, 155), width=max(1, int(3 * s)))

    # Cooling louvers on rear flank for split-windshield air-cooled vans
    if livery.windshieldStyle == "split":
        lx0, lx1 = sorted((map_x(0.08), map_x(0.20)))
        louver_dark = tuple(max(0, c - 46) for c in body_rgb)
        for idx_l in range(6):
            ly = y0 + int((162 + idx_l * 13) * s)
            bd.rounded_rectangle([lx0, ly, lx1, ly + max(2, int(5 * s))], radius=max(1, int(2 * s)), fill=louver_dark)
            ad.line([(lx0, ly), (lx1, ly)], fill=(120, 120, 120), width=max(2, int(4 * s)))

    # Side roundel / anniversary badge with aspect compensation so circles stay round on long flanks
    if livery.sideBadgeText.strip():
        tokens = livery.sideBadgeText.strip().split()
        main_txt = tokens[0][:4]
        sub_txt = " ".join(tokens[1:])[:10]
        cx = map_x(0.32 if front_on_right else 0.36)
        cy = y0 + int(158 * s)
        ry = max(14, int(58 * s))
        rx = max(14, int(ry * aspect_comp))

        if main_txt == "80" and sub_txt:
            # Render bold "8" beside a 24-tooth serrated MATTEL anniversary seal
            num_x = cx - int(rx * 0.68)
            font_big = _load_font(max(14, int(92 * s)))
            nb = bd.textbbox((0, 0), "8", font=font_big)
            nw, nh = nb[2] - nb[0], nb[3] - nb[1]
            bd.text((num_x - nw // 2 - nb[0], cy - nh // 2 - nb[1]), "8", fill=accent_rgb, font=font_big)

            ring_x = cx + int(rx * 0.72)
            r_outer_y = max(14, int(50 * s))
            r_outer_x = max(16, int(r_outer_y * aspect_comp * 1.22))
            r_inner_y = max(11, int(40 * s))
            r_inner_x = max(13, int(r_inner_y * aspect_comp * 1.22))
            star_pts: list[tuple[float, float]] = []
            teeth = 24
            for i in range(teeth * 2):
                ang = (math.pi * i) / teeth
                tx_r = r_outer_x if i % 2 == 0 else r_inner_x
                ty_r = r_outer_y if i % 2 == 0 else r_inner_y
                star_pts.append((ring_x + math.cos(ang) * tx_r, cy + math.sin(ang) * ty_r))
            bd.polygon(star_pts, fill=accent_rgb)

            hole_y = max(8, int(31 * s))
            hole_x = max(10, int(hole_y * aspect_comp * 1.22))
            bd.ellipse([ring_x - hole_x, cy - hole_y, ring_x + hole_x, cy + hole_y], fill=body_rgb)
            pill_h = max(8, int(13 * s))
            bd.rounded_rectangle(
                [ring_x - hole_x - int(2 * s), cy - pill_h, ring_x + hole_x + int(2 * s), cy + pill_h],
                radius=max(3, int(6 * s)),
                fill=accent_rgb,
            )
            font_small = _load_font(max(7, int(11 * s)))
            sb = bd.textbbox((0, 0), sub_txt, font=font_small)
            sw, sh = sb[2] - sb[0], sb[3] - sb[1]
            bd.text((ring_x - sw // 2 - sb[0], cy - sh // 2 - sb[1]), sub_txt, fill=body_rgb, font=font_small)
        elif livery.headlightStyle == "bar":
            # Clean motorsport stencil lettering directly on the flank (e.g. "FORD 150")
            font_big = _load_font(max(12, int(52 * s)))
            label = f"{main_txt} {sub_txt}".strip()[:11]
            tb = bd.textbbox((0, 0), label, font=font_big)
            tw, th = tb[2] - tb[0], tb[3] - tb[1]
            tx = map_x(0.40 if front_on_right else 0.42)
            bd.text((tx - tw // 2 - tb[0], cy - th // 2 - tb[1]), label, fill=accent_rgb, font=font_big)
        else:
            bd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=accent_rgb)
            irx, iry = max(8, rx - int(9 * aspect_comp * s)), max(8, ry - int(9 * s))
            bd.ellipse([cx - irx, cy - iry, cx + irx, cy + iry], fill=body_rgb)
            font_big = _load_font(max(12, int(46 * s)))
            tb = bd.textbbox((0, 0), main_txt, font=font_big)
            tw, th = tb[2] - tb[0], tb[3] - tb[1]
            bd.text((cx - tw // 2 - tb[0], cy - th // 2 - tb[1]), main_txt, fill=accent_rgb, font=font_big)

    # Wheel-well crevice AO & rocker metallic sill
    for wf in (0.24, 0.78):
        wx = map_x(wf)
        wy = y1 - int(18 * s)
        wry = int(58 * s)
        wrx = max(16, int(wry * aspect_comp))
        ad.ellipse([wx - wrx, wy - wry, wx + wrx, wy + wry], fill=(85, 85, 85))
    ad.rectangle([x0, y1 - int(32 * s), x1, y1], fill=(120, 120, 120))
    if bumper_rgb:
        bd.rectangle([x0, y1 - int(16 * s), x1, y1], fill=bumper_rgb)
        md.rectangle([x0, y1 - int(16 * s), x1, y1], fill=(0, 35, 240))


def generate_car_pbr_textures(
    livery: LiverySpec,
    out_dir: Path,
    size: int = 1024,
    dims: DimensionsMm | None = None,
) -> GeneratedPbrMaps:
    """Build 6-zone normal-projected car UV atlas on 1024x1024 (2 cols x 3 rows):
    - Row 0 Left  [0..half, 0..r1]:     Top / Roof / Sunroof / Watermarks
    - Row 0 Right [half..size, 0..r1]:  +X Right Flank (front on right)
    - Row 1 Left  [0..half, r1..r2]:    Front Fascia / Windshield / Badge / Headlights / Bumper
    - Row 1 Right [half..size, r1..r2]: -X Left Flank (front on left)
    - Row 2 Left  [0..half, r2..size]:  Rear Fascia / Engine Bay / Taillights
    - Row 2 Right [half..size, r2..size]: Bottom Diecast Baseplate (silver/gunmetal)
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    half = size // 2
    r1 = round(size / 3)
    r2 = round(size * 2 / 3)
    s = size / 1024.0

    length_mm = dims.length if dims else 64.0
    height_mm = dims.height if dims else 26.0
    # Compute pixel-aspect compensation so circles on side atlas project circularly in mm space
    zone_w = half - 20
    zone_h = r1 - 20
    aspect_comp = max(0.45, min(1.25, (height_mm / max(1.0, length_mm)) * (zone_w / max(1.0, zone_h))))

    raw_body_rgb = _hex_to_rgb(livery.bodyColorHex)
    # Lift crushed near-black matte stealth paints slightly so bevels, seams, and WebGL HDR reflections remain readable
    body_rgb = (
        (max(34, raw_body_rgb[0]), max(37, raw_body_rgb[1]), max(42, raw_body_rgb[2]))
        if livery.paintFinish in ("matte", "satin") and max(raw_body_rgb) < 34
        else raw_body_rgb
    )
    roof_rgb = _hex_to_rgb(livery.roofColorHex) if livery.roofColorHex else body_rgb
    accent_rgb = _hex_to_rgb(livery.accentColorHex)
    sunroof_rgb = _hex_to_rgb(livery.sunroofColorHex)
    window_rgb = _hex_to_rgb(livery.windowTintHex)
    bumper_rgb = _hex_to_rgb(livery.bumperColorHex) if livery.bumperColorHex else None

    finish_defaults = {
        "gloss": (0.20, 0.34),
        "metallic": (0.22, 0.78),
        "satin": (0.44, 0.40),
        "matte": (0.76, 0.14),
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

    # ROW 0 LEFT: TOP / ROOF [0..half, 0..r1]
    bd.rectangle([0, 0, half - 1, r1 - 1], fill=roof_rgb)
    if livery.roofColorHex:
        ad.rectangle([int(24 * s), int(20 * s), half - int(24 * s), r1 - int(20 * s)], outline=(165, 165, 165), width=max(2, int(7 * s)))
    if livery.roofColorHex and "80" in livery.sideBadgeText:
        wm_font = _load_font(max(8, int(20 * s)))
        wm_col = tuple(max(0, c - 16) for c in roof_rgb)
        for wx in (int(42 * s), int(86 * s), half - int(112 * s), half - int(64 * s)):
            for wy in (int(44 * s), int(124 * s), int(208 * s), int(272 * s)):
                bd.text((wx, wy), "80", fill=wm_col, font=wm_font)
    if livery.stripeStyle == "center":
        sw = int(42 * s)
        cx = half // 2
        bd.rectangle([cx - sw, 0, cx + sw, r1 - 1], fill=accent_rgb)
    if livery.hasSunroof:
        sr_l, sr_r = int(124 * s), int(388 * s)
        sr_t, sr_b = int(76 * s), int(248 * s)
        bd.rounded_rectangle([sr_l, sr_t, sr_r, sr_b], radius=int(14 * s), fill=sunroof_rgb)
        md.rounded_rectangle([sr_l, sr_t, sr_r, sr_b], radius=int(14 * s), fill=(0, 200, 20))
        ad.rounded_rectangle([sr_l, sr_t, sr_r, sr_b], radius=int(14 * s), outline=(105, 105, 105), width=max(2, int(8 * s)))
        for rib in range(sr_t + int(18 * s), sr_b - int(12 * s), max(8, int(26 * s))):
            bd.line([(sr_l + int(10 * s), rib), (sr_r - int(10 * s), rib)], fill=(45, 48, 54), width=max(2, int(6 * s)))
            ad.line([(sr_l + int(10 * s), rib), (sr_r - int(10 * s), rib)], fill=(120, 120, 120), width=max(2, int(8 * s)))

    # ROW 0 RIGHT (+X Right Side) & ROW 1 RIGHT (-X Left Side)
    _draw_side_flank(
        bd, md, ad, livery, body_rgb, roof_rgb, accent_rgb, window_rgb, bumper_rgb,
        x0=half, y0=0, zone_w=half, zone_h=r1, front_on_right=True, aspect_comp=aspect_comp, s=s,
    )
    _draw_side_flank(
        bd, md, ad, livery, body_rgb, roof_rgb, accent_rgb, window_rgb, bumper_rgb,
        x0=half, y0=r1, zone_w=half, zone_h=r2 - r1, front_on_right=False, aspect_comp=aspect_comp, s=s,
    )

    # ROW 1 LEFT: FRONT FASCIA [0..half, r1..r2]
    fx0, fy0 = 0, r1
    fh = r2 - r1
    if livery.roofColorHex:
        bd.rectangle([fx0, fy0, half - 1, fy0 + int(22 * s)], fill=roof_rgb)
    if livery.windshieldStyle == "split":
        for wx0, wx1 in ((fx0 + int(52 * s), fx0 + half // 2 - int(12 * s)), (fx0 + half // 2 + int(12 * s), fx0 + half - int(52 * s))):
            wbox = [wx0, fy0 + int(34 * s), wx1, fy0 + int(122 * s)]
            bd.rounded_rectangle(wbox, radius=int(8 * s), fill=window_rgb, outline=(36, 40, 44), width=max(2, int(5 * s)))
            md.rounded_rectangle(wbox, radius=int(8 * s), fill=(0, 18, 42))
            ad.rounded_rectangle(wbox, radius=int(8 * s), outline=(120, 120, 120), width=max(2, int(5 * s)))
    elif livery.windshieldStyle in ("panoramic", "canopy"):
        wbox = [fx0 + int(58 * s), fy0 + int(34 * s), fx0 + half - int(58 * s), fy0 + int(122 * s)]
        bd.rounded_rectangle(wbox, radius=int(10 * s), fill=window_rgb, outline=(36, 40, 44), width=max(2, int(5 * s)))
        md.rounded_rectangle(wbox, radius=int(10 * s), fill=(0, 18, 42))
        ad.rounded_rectangle(wbox, radius=int(10 * s), outline=(120, 120, 120), width=max(2, int(5 * s)))

    if livery.stripeStyle == "v_nose":
        # Sculpted curved VW V-nose crease meeting beneath the front emblem
        v_left = (fx0 + int(36 * s), fy0 + int(142 * s))
        v_right = (fx0 + half - int(36 * s), fy0 + int(142 * s))
        v_tip = (fx0 + half // 2, fy0 + int(290 * s))
        bd.line([v_left, v_tip, v_right], fill=accent_rgb, width=max(2, int(6 * s)))
        ad.line([v_left, v_tip, v_right], fill=(130, 130, 130), width=max(2, int(8 * s)))
    if livery.headlightStyle in ("round", "twin"):
        for hx in (fx0 + int(112 * s), fx0 + int(400 * s)):
            hy = fy0 + int(248 * s)
            hr = int(28 * s)
            bd.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=(235, 238, 242), outline=(140, 145, 152), width=max(1, int(3 * s)))
            md.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=(0, 28, 220))
            ad.ellipse([hx - hr - int(3 * s), hy - hr - int(3 * s), hx + hr + int(3 * s), hy + hr + int(3 * s)], outline=(140, 140, 140), width=max(1, int(3 * s)))
            tx, ty, tr = hx, fy0 + int(198 * s), int(12 * s)
            bd.ellipse([tx - tr, ty - tr, tx + tr, ty + tr], fill=(232, 122, 32), outline=accent_rgb, width=max(1, int(2 * s)))
    elif livery.headlightStyle == "bar":
        for hx in (fx0 + int(94 * s), fx0 + int(418 * s)):
            hx_w, hy_h = int(42 * s), int(38 * s)
            hy = fy0 + int(218 * s)
            bd.rounded_rectangle([hx - hx_w, hy - hy_h, hx + hx_w, hy + hy_h], radius=int(6 * s), fill=window_rgb, outline=(36, 40, 44), width=max(2, int(4 * s)))
            for slat in (-18, 0, 18):
                bd.line([(hx + int(slat * s), hy - hy_h + int(6 * s)), (hx + int(slat * s), hy + hy_h - int(6 * s))], fill=(26, 30, 36), width=max(2, int(4 * s)))
    if livery.frontBadgeText.strip():
        bx, by = fx0 + half // 2, fy0 + int(208 * s)
        br = int(34 * s)
        bd.ellipse([bx - br, by - br, bx + br, by + br], fill=(224, 228, 232), outline=(90, 95, 102), width=max(2, int(3 * s)))
        md.ellipse([bx - br, by - br, bx + br, by + br], fill=(0, 30, 240))
        font_em = _load_font(max(9, int(24 * s)))
        bd.text((bx - int(21 * s), by - int(14 * s)), livery.frontBadgeText.strip()[:4], fill=(40, 44, 48), font=font_em)
    if bumper_rgb:
        bd.rectangle([fx0, r2 - int(24 * s), half - 1, r2 - 1], fill=bumper_rgb)
        md.rectangle([fx0, r2 - int(24 * s), half - 1, r2 - 1], fill=(0, 32, 240))
    ad.rectangle([fx0, fy0 + fh - int(36 * s), half - 1, r2 - 1], fill=(130, 130, 130))

    # ROW 2 LEFT: REAR FASCIA [0..half, r2..size]
    rx0, ry0 = 0, r2
    if livery.roofColorHex:
        bd.rectangle([rx0, ry0, half - 1, ry0 + int(22 * s)], fill=roof_rgb)
    if livery.taillightStyle == "bar" and livery.windshieldStyle != "split":
        bd.rectangle([rx0 + int(96 * s), ry0 + int(170 * s), rx0 + half - int(96 * s), size - int(42 * s)], fill=(26, 28, 34))
        for gx in range(rx0 + int(124 * s), rx0 + half - int(118 * s), max(10, int(44 * s))):
            bd.line([(gx, ry0 + int(186 * s)), (gx, size - int(44 * s))], fill=(48, 52, 60), width=max(2, int(6 * s)))
        bd.rectangle([rx0 + int(52 * s), ry0 + int(134 * s), rx0 + half - int(52 * s), ry0 + int(156 * s)], fill=(195, 28, 34))
        for tx in (rx0 + int(76 * s), rx0 + int(436 * s)):
            bd.rectangle([tx - int(32 * s), ry0 + int(130 * s), tx + int(32 * s), ry0 + int(162 * s)], fill=(220, 32, 38))
    else:
        ex_l, ex_r = rx0 + int(90 * s), rx0 + int(422 * s)
        ex_t, ex_b = ry0 + int(112 * s), size - int(38 * s)
        bd.rectangle([ex_l, ex_t, ex_r, ex_b], fill=(32, 34, 38))
        md.rectangle([ex_l, ex_t, ex_r, ex_b], fill=(0, 145, 175))
        ad.rectangle([ex_l, ex_t, ex_r, ex_b], fill=(85, 85, 85))
        # Louvered engine cooling deck + flat-four pulley & valve covers
        for gx in range(ex_l + int(24 * s), ex_r - int(18 * s), max(8, int(24 * s))):
            bd.line([(gx, ex_t + int(14 * s)), (gx, ex_t + int(68 * s))], fill=(64, 68, 74), width=max(2, int(5 * s)))
        for vx0, vx1 in ((ex_l + int(18 * s), ex_l + int(96 * s)), (ex_r - int(96 * s), ex_r - int(18 * s))):
            bd.rounded_rectangle([vx0, ry0 + int(202 * s), vx1, ry0 + int(266 * s)], radius=int(6 * s), fill=(86, 92, 100), outline=(140, 146, 154), width=max(1, int(2 * s)))
            md.rounded_rectangle([vx0, ry0 + int(202 * s), vx1, ry0 + int(266 * s)], radius=int(6 * s), fill=(0, 80, 210))
        px, py = rx0 + half // 2, ry0 + int(236 * s)
        bd.ellipse([px - int(32 * s), py - int(32 * s), px + int(32 * s), py + int(32 * s)], fill=(142, 148, 156), outline=(55, 58, 64), width=max(2, int(4 * s)))
        bd.ellipse([px - int(14 * s), py - int(14 * s), px + int(14 * s), py + int(14 * s)], fill=(65, 70, 78))
        md.ellipse([px - int(32 * s), py - int(32 * s), px + int(32 * s), py + int(32 * s)], fill=(0, 50, 230))
        for tx in (rx0 + int(56 * s), rx0 + int(456 * s)):
            bd.rectangle([tx - int(16 * s), ry0 + int(225 * s), tx + int(16 * s), ry0 + int(275 * s)], fill=(210, 28, 28), outline=accent_rgb, width=max(1, int(3 * s)))
            md.rectangle([tx - int(16 * s), ry0 + int(225 * s), tx + int(16 * s), ry0 + int(275 * s)], fill=(0, 40, 40))

    # ROW 2 RIGHT: BOTTOM DIECAST BASEPLATE [half..size, r2..size]
    baseplate_col = bumper_rgb if bumper_rgb else (150, 156, 164)
    bd.rectangle([half, r2, size - 1, size - 1], fill=baseplate_col)
    md.rectangle([half, r2, size - 1, size - 1], fill=(0, 75, 225))
    ad.rectangle([half, r2, size - 1, size - 1], fill=(175, 175, 175))
    ad.ellipse([half + int(225 * s), r2 + int(140 * s), half + int(285 * s), r2 + int(200 * s)], fill=(100, 100, 100))

    ao_blur = ao_img.filter(ImageFilter.GaussianBlur(radius=max(2, int(8 * s))))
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
