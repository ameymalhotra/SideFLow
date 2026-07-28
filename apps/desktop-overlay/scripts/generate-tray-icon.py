#!/usr/bin/env python3
"""
Generate the SideFlow menu-bar / system-tray icon.

Emits macOS template images — black pixels plus an alpha channel, which macOS
recolors automatically for light and dark menu bars:

    build/tray/trayTemplate.png     (16x16)
    build/tray/trayTemplate@2x.png  (32x32)

The full app icon is a filled dark-navy rounded square and looks wrong in a menu
bar, hence a dedicated glyph: the orb, plus the two signal arcs that read as
"listening to a conversation" in the collapsed overlay.

Deliberately dependency-free (no Pillow) so it can be re-run from a clean clone.
Anti-aliasing is by 4x supersampling.

Run: python3 scripts/generate-tray-icon.py
"""

import math
import os
import struct
import zlib

SS = 4  # supersampling factor


def coverage(size):
    """Render the glyph at size*SS and box-filter down to an alpha map."""
    n = size * SS
    hi = [[0.0] * n for _ in range(n)]

    c = n / 2.0
    orb_r = n * 0.26          # solid centre dot
    arc_rs = (n * 0.40, n * 0.50)   # two concentric arcs
    arc_w = max(n * 0.055, 1.0)
    # Arcs open toward the lower-left, mirroring the overlay's orb glyph.
    arc_from, arc_to = math.radians(-60), math.radians(150)

    for y in range(n):
        for x in range(n):
            dx, dy = x + 0.5 - c, y + 0.5 - c
            d = math.hypot(dx, dy)

            if d <= orb_r:
                hi[y][x] = 1.0
                continue

            ang = math.atan2(-dy, dx)
            if ang < arc_from:
                ang += 2 * math.pi
            if not (arc_from <= ang <= arc_to):
                continue

            for r in arc_rs:
                if abs(d - r) <= arc_w / 2:
                    hi[y][x] = 1.0
                    break

    out = [[0] * size for _ in range(size)]
    area = SS * SS
    for y in range(size):
        for x in range(size):
            total = 0.0
            for sy in range(SS):
                for sx in range(SS):
                    total += hi[y * SS + sy][x * SS + sx]
            out[y][x] = int(round(255 * total / area))
    return out


def write_png(path, alpha):
    """Write an 8-bit grayscale+alpha PNG whose colour channel is all black."""
    size = len(alpha)
    raw = bytearray()
    for row in alpha:
        raw.append(0)  # filter type: none
        for a in row:
            raw += bytes((0, a))  # gray=0 (black), alpha

    def chunk(tag, data):
        return (
            struct.pack('>I', len(data))
            + tag
            + data
            + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 4, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    png += chunk(b'IEND', b'')

    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(png)
    print(f'wrote {path} ({size}x{size}, {len(png)} bytes)')


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    out_dir = os.path.join(here, '..', 'build', 'tray')
    write_png(os.path.join(out_dir, 'trayTemplate.png'), coverage(16))
    write_png(os.path.join(out_dir, 'trayTemplate@2x.png'), coverage(32))
