#!/usr/bin/env python3
"""Generate the launcher PNGs with the stdlib only (no Pillow needed).

The adaptive icon (API 26+) uses the vector foreground; these PNGs cover
older Android versions. Run: python3 tools/make_icons.py
"""

from __future__ import annotations

import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(
    ROOT, "android", "app", "src", "main", "res"
)

DENSITIES = {
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}

BOLT = [
    (0.60, 0.14),
    (0.29, 0.56),
    (0.49, 0.56),
    (0.41, 0.88),
    (0.73, 0.43),
    (0.53, 0.43),
]


def in_polygon(x: float, y: float, points: list[tuple[float, float]]) -> bool:
    inside = False
    j = len(points) - 1
    for i, (xi, yi) in enumerate(points):
        xj, yj = points[j]
        if (yi > y) != (yj > y):
            x_cross = (xj - xi) * (y - yi) / (yj - yi) + xi
            if x < x_cross:
                inside = not inside
        j = i
    return inside


def pixel(x: float, y: float, round_icon: bool) -> tuple[int, int, int, int]:
    # Rounded squircle / circle mask.
    if round_icon:
        dx = x - 0.5
        dy = y - 0.5
        if dx * dx + dy * dy > 0.25:
            return (0, 0, 0, 0)
    else:
        radius = 0.20
        cx = min(max(x, radius), 1 - radius)
        cy = min(max(y, radius), 1 - radius)
        if (x - cx) ** 2 + (y - cy) ** 2 > radius * radius:
            return (0, 0, 0, 0)

    if in_polygon(x, y, BOLT):
        return (201, 255, 61, 255)
    return (7, 9, 7, 255)


def render(size: int, round_icon: bool, ss: int = 4) -> bytes:
    rows = bytearray()
    inv = 1.0 / size
    for py in range(size):
        rows.append(0)  # PNG filter: none
        for px in range(size):
            r = g = b = a = 0
            for sy in range(ss):
                for sx in range(ss):
                    x = (px + (sx + 0.5) / ss) * inv
                    y = (py + (sy + 0.5) / ss) * inv
                    pr, pg, pb, pa = pixel(x, y, round_icon)
                    r += pr
                    g += pg
                    b += pb
                    a += pa
            n = ss * ss
            rows += bytes((r // n, g // n, b // n, a // n))
    return bytes(rows)


def chunk(kind: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + kind
        + data
        + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    )


def write_png(path: str, size: int, round_icon: bool) -> None:
    raw = render(size, round_icon)
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as handle:
        handle.write(png)


def main() -> None:
    for density, size in DENSITIES.items():
        folder = os.path.join(RES, f"mipmap-{density}")
        write_png(os.path.join(folder, "ic_launcher.png"), size, False)
        write_png(os.path.join(folder, "ic_launcher_round.png"), size, True)
        print(f"mipmap-{density}: {size}x{size}")


if __name__ == "__main__":
    main()
