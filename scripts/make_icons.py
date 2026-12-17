"""Generate VNN Browser raster icons from the same geometry as assets/icon.svg.

Requires Pillow + numpy (already available in the DSH bundled Python).
Run from the repository root:  python scripts/make_icons.py
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"


def mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def rounded_mask(size, box, radius):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    return mask


def build_icon(final_size=512, supersample=3):
    s = final_size * supersample
    scale = s / 512.0
    c1, c2, c3 = (255, 79, 120), (229, 75, 155), (120, 92, 255)

    yy, xx = np.mgrid[0:s, 0:s].astype(np.float32)
    t = np.clip((xx + yy) / (2.0 * (s - 1)), 0, 1)
    arr = np.zeros((s, s, 4), dtype=np.uint8)
    first = t <= 0.52
    t1 = t / 0.52
    t2 = (t - 0.52) / 0.48
    for channel in range(3):
        arr[..., channel] = np.where(
            first,
            c1[channel] + (c2[channel] - c1[channel]) * t1,
            c2[channel] + (c3[channel] - c2[channel]) * t2,
        ).astype(np.uint8)
    arr[..., 3] = 255
    base = Image.fromarray(arr, "RGBA")

    # Soft light bloom near the top-left, matching the highlight in the SVG.
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    gx, gy = int(140 * scale), int(70 * scale)
    gr = int(185 * scale)
    glow_draw.ellipse((gx - gr, gy - gr // 2, gx + gr, gy + gr // 2), fill=(255, 255, 255, 76))
    glow = glow.filter(ImageFilter.GaussianBlur(int(70 * scale)))
    base = Image.alpha_composite(base, glow)

    # Rounded-square mask.
    margin, radius = round(24 * scale), round(118 * scale)
    mask = rounded_mask(s, (margin, margin, s - margin, s - margin), radius)
    icon = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    icon.paste(base, (0, 0), mask)

    # Subtle inset rim.
    rim = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    rim_draw = ImageDraw.Draw(rim)
    r_margin, r_radius = round(31 * scale), round(111 * scale)
    rim_draw.rounded_rectangle(
        (r_margin, r_margin, s - r_margin, s - r_margin),
        radius=r_radius,
        outline=(255, 255, 255, 56),
        width=max(1, round(3 * scale)),
    )
    icon = Image.alpha_composite(icon, rim)

    # V-shaped ribbon with soft shadow.
    points = [(round(142 * scale), round(159 * scale)),
              (round(256 * scale), round(365 * scale)),
              (round(370 * scale), round(159 * scale))]
    width = round(74 * scale)
    radius = width // 2
    shadow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    shifted = [(x, y + round(18 * scale)) for x, y in points]
    sd.line(shifted, fill=(58, 14, 58, 118), width=width, joint="curve")
    for x, y in shifted:
        sd.ellipse((x - radius, y - radius, x + radius, y + radius), fill=(58, 14, 58, 118))
    shadow = shadow.filter(ImageFilter.GaussianBlur(round(16 * scale)))
    icon = Image.alpha_composite(icon, shadow)

    ink = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(ink)
    d.line(points, fill=(255, 255, 255, 255), width=width, joint="curve")
    for x, y in points:
        d.ellipse((x - radius, y - radius, x + radius, y + radius), fill=(255, 255, 255, 255))
    icon = Image.alpha_composite(icon, ink)

    # Subtle highlight stroke along the top of the left arm.
    highlight = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    hd = ImageDraw.Draw(highlight)
    hd.line([(round(149 * scale), round(136 * scale)), (round(256 * scale), round(186 * scale))],
            fill=(255, 255, 255, 46), width=max(1, round(18 * scale)))
    highlight.putalpha(Image.composite(highlight.getchannel("A"), Image.new("L", (s, s), 0), mask))
    icon = Image.alpha_composite(icon, highlight)

    # Four-point sparkle.
    sparkle = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    spd = ImageDraw.Draw(sparkle)
    cx, cy, inner, outer = 391 * scale, 118 * scale, 11 * scale, 31 * scale
    spd.polygon(
        [(cx, cy - outer), (cx + inner * 0.8, cy - inner * 0.8), (cx + outer, cy),
         (cx + inner * 0.8, cy + inner * 0.8), (cx, cy + outer), (cx - inner * 0.8, cy + inner * 0.8),
         (cx - outer, cy), (cx - inner * 0.8, cy - inner * 0.8)],
        fill=(255, 229, 154, 255),
    )
    icon = Image.alpha_composite(icon, sparkle)

    decor = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    dd = ImageDraw.Draw(decor)
    for cx, cy, rr, alpha in [(113, 381, 15, 72), (401, 331, 9, 56)]:
        dd.ellipse(((cx - rr) * scale, (cy - rr) * scale, (cx + rr) * scale, (cy + rr) * scale),
                   fill=(255, 255, 255, alpha))
    icon = Image.alpha_composite(icon, decor)

    # Re-apply the rounded mask to guarantee a clean transparent edge.
    final = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    final.paste(icon, (0, 0), mask)
    return final.resize((final_size, final_size), Image.Resampling.LANCZOS)


def main():
    ASSETS.mkdir(parents=True, exist_ok=True)
    icon = build_icon()
    icon.save(ASSETS / "icon.png", optimize=True)
    icon.save(
        ASSETS / "icon.ico",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
        optimize=True,
    )
    print(f"Wrote {ASSETS / 'icon.png'} and {ASSETS / 'icon.ico'}")


if __name__ == "__main__":
    main()
