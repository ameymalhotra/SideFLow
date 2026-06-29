#!/usr/bin/env python3
"""
Generate the SideFlow desktop app icon.

Draws a macOS-style rounded-square in the app's dark navy (#0b111c) with the
glowing blue "orb" and signal arcs that match the in-app CollapsedOrb, then
emits everything electron-builder needs:

    build/icon.png   (1024x1024 master)
    build/icon.icns  (macOS, via iconutil)
    build/icon.ico   (Windows, multi-size)
    build/icons/*.png (Linux set)

Run from anywhere; output lands in apps/desktop-overlay/build/.
Requires Pillow. .icns generation requires macOS `iconutil`.
"""
import math
import os
import subprocess
import sys

from PIL import Image, ImageDraw

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.path.dirname(SCRIPT_DIR)
BUILD_DIR = os.path.join(APP_DIR, "build")

S = 4          # supersampling factor for anti-aliasing
SIZE = 1024    # final master size
W = SIZE * S   # working canvas size

# Brand palette (from src/styles/global.css)
NAVY_BOTTOM = (8, 13, 23)
NAVY_TOP = (22, 33, 56)
ACCENT_A = (121, 182, 255)   # #79b6ff
ACCENT_C = (137, 224, 255)   # #89e0ff
CORE_HOT = (226, 242, 255)


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(len(a)))


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return mask


def vertical_gradient(size, top, bottom):
    grad = Image.new("RGB", (1, size))
    px = grad.load()
    for y in range(size):
        px[0, y] = lerp(top, bottom, y / max(1, size - 1))
    return grad.resize((size, size))


def radial_blob(size, cx, cy, radius, stops):
    """stops: list of (t in 0..1, (r,g,b), alpha 0..255), outer->inner draw."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    steps = max(64, int(radius))
    for i in range(steps, 0, -1):
        t = i / steps  # 1 at edge -> 0 at center
        r = radius * t
        # interpolate color/alpha across the provided stops by t
        col, alpha = sample_stops(stops, t)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col + (alpha,))
    return img


def sample_stops(stops, t):
    # stops sorted by position ascending (0=center,1=edge)
    for i in range(len(stops) - 1):
        p0, c0, a0 = stops[i]
        p1, c1, a1 = stops[i + 1]
        if p0 <= t <= p1:
            local = (t - p0) / max(1e-6, (p1 - p0))
            return lerp(c0, c1, local), int(round(a0 + (a1 - a0) * local))
    return stops[-1][1], stops[-1][2]


def build_master():
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))

    # --- rounded panel background ---
    margin = int(W * 0.085)
    radius = int(W * 0.225)
    panel_box = (margin, margin, W - margin, W - margin)
    panel_size = panel_box[2] - panel_box[0]

    grad = vertical_gradient(panel_size, NAVY_TOP, NAVY_BOTTOM).convert("RGBA")
    pmask = rounded_mask(panel_size, radius)
    panel = Image.new("RGBA", (panel_size, panel_size), (0, 0, 0, 0))
    panel.paste(grad, (0, 0), pmask)
    img.paste(panel, (panel_box[0], panel_box[1]), panel)

    # soft top-left brand glow inside the panel
    glow = radial_blob(
        W, int(W * 0.36), int(W * 0.32), int(W * 0.34),
        [(0.0, ACCENT_A, 70), (1.0, ACCENT_A, 0)],
    )
    glow_masked = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    full_mask = Image.new("L", (W, W), 0)
    ImageDraw.Draw(full_mask).rounded_rectangle(list(panel_box), radius=radius, fill=255)
    glow_masked.paste(glow, (0, 0), glow)
    img = Image.alpha_composite(img, mask_to_panel(glow_masked, full_mask))

    cx = cy = W // 2

    # --- orb glow halo ---
    halo = radial_blob(
        W, cx, cy, int(W * 0.40),
        [(0.0, ACCENT_C, 120), (0.45, ACCENT_A, 60), (1.0, ACCENT_A, 0)],
    )
    img = Image.alpha_composite(img, mask_to_panel(halo, full_mask))

    # --- orb core ---
    orb_r = int(W * 0.255)
    orb = radial_blob(
        W, cx, int(cy - orb_r * 0.08), orb_r,
        [
            (0.0, CORE_HOT, 255),
            (0.35, ACCENT_C, 255),
            (0.7, ACCENT_A, 235),
            (1.0, (60, 110, 200), 120),
        ],
    )
    img = Image.alpha_composite(img, orb)

    # --- signal arcs across the orb (echo the in-app orb) ---
    arcs = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    ad = ImageDraw.Draw(arcs)
    arc_specs = [
        (1.18, 205, 335, int(W * 0.012), 210),
        (1.42, 212, 328, int(W * 0.010), 150),
        (1.66, 220, 320, int(W * 0.009), 95),
    ]
    for rr, a0, a1, wdt, alpha in arc_specs:
        ar = orb_r * rr
        ad.arc(
            [cx - ar, cy - ar, cx + ar, cy + ar],
            start=a0, end=a1, fill=ACCENT_C + (alpha,), width=wdt,
        )
    img = Image.alpha_composite(img, mask_to_panel(arcs, full_mask))

    # --- glassy top-left reflection on the orb ---
    refl = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    rd = ImageDraw.Draw(refl)
    rx, ry = cx - int(orb_r * 0.34), cy - int(orb_r * 0.42)
    rd.ellipse(
        [rx - int(orb_r * 0.5), ry - int(orb_r * 0.34),
         rx + int(orb_r * 0.5), ry + int(orb_r * 0.34)],
        fill=(255, 255, 255, 70),
    )
    refl = refl.resize((W, W))
    img = Image.alpha_composite(img, clip(refl, orb))

    # subtle inner top highlight on the panel rim
    rim = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle(
        list(panel_box), radius=radius, outline=(255, 255, 255, 38), width=max(2, S)
    )
    img = Image.alpha_composite(img, rim)

    return img.resize((SIZE, SIZE), Image.LANCZOS)


def mask_to_panel(layer, panel_mask):
    out = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    out.paste(layer, (0, 0), panel_mask)
    return out


def clip(layer, by_rgba):
    """Keep `layer` only where `by_rgba` is opaque (clip reflection to orb)."""
    a = by_rgba.split()[3]
    out = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    out.paste(layer, (0, 0), a)
    return out


def write_icns(master):
    iconset = os.path.join(BUILD_DIR, "icon.iconset")
    os.makedirs(iconset, exist_ok=True)
    specs = [
        (16, "icon_16x16.png"), (32, "icon_16x16@2x.png"),
        (32, "icon_32x32.png"), (64, "icon_32x32@2x.png"),
        (128, "icon_128x128.png"), (256, "icon_128x128@2x.png"),
        (256, "icon_256x256.png"), (512, "icon_256x256@2x.png"),
        (512, "icon_512x512.png"), (1024, "icon_512x512@2x.png"),
    ]
    for px, name in specs:
        master.resize((px, px), Image.LANCZOS).save(os.path.join(iconset, name))
    try:
        subprocess.run(
            ["iconutil", "-c", "icns", iconset, "-o", os.path.join(BUILD_DIR, "icon.icns")],
            check=True,
        )
        print("  build/icon.icns")
    except (subprocess.CalledProcessError, FileNotFoundError) as e:
        print(f"  (skipped icon.icns: {e})", file=sys.stderr)


def write_ico(master):
    sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    master.save(os.path.join(BUILD_DIR, "icon.ico"), sizes=sizes)
    print("  build/icon.ico")


def write_linux(master):
    icons_dir = os.path.join(BUILD_DIR, "icons")
    os.makedirs(icons_dir, exist_ok=True)
    for px in (16, 32, 48, 64, 128, 256, 512, 1024):
        master.resize((px, px), Image.LANCZOS).save(
            os.path.join(icons_dir, f"{px}x{px}.png")
        )
    print("  build/icons/*.png")


def main():
    os.makedirs(BUILD_DIR, exist_ok=True)
    master = build_master()
    master.save(os.path.join(BUILD_DIR, "icon.png"))
    print("  build/icon.png")
    write_icns(master)
    write_ico(master)
    write_linux(master)
    print("Done.")


if __name__ == "__main__":
    main()
