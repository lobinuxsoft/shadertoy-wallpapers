#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks the screenshot SceneTest.qml took of the inputs fixture.

The fixture (app/src-tauri/tests/fixtures/inputs.json) draws four strips: Cube A looked up
along +X, +Y and -Z, the 4x4x4 volume voxel (1, 2, 3) read with texelFetch (top) and
texture (bottom), the keyboard at rest with its 256-wide resolution, and Buffer A, which
copies the magenta test video and adds the silent sound and the blank webcam.
"""

import sys

from PIL import Image

image = Image.open(sys.argv[1]).convert("RGB")
width, height = image.size


def pixel(fx, fy):
    """fy = 0 is the bottom, as in Shadertoy."""
    return image.getpixel((int(fx * width), int((1 - fy) * height)))


failures = []
for name, fx, fy, expected in [("Cube A +X", 1 / 24, 0.5, (255, 0, 0)),
                               ("Cube A +Y", 3 / 24, 0.5, (0, 255, 0)),
                               ("Cube A -Z", 5 / 24, 0.5, (0, 0, 255)),
                               ("volume texelFetch", 0.37, 0.8, (64, 128, 192)),
                               ("volume texture", 0.37, 0.2, (64, 128, 192)),
                               ("keyboard", 0.62, 0.5, (0, 255, 65)),
                               ("video through Buffer A", 0.87, 0.5, (255, 0, 255))]:
    actual = pixel(fx, fy)
    if not all(abs(a - e) <= 16 for a, e in zip(actual, expected)):
        failures.append(f"{name}: got {actual}, expected {expected}")

if failures:
    print("\n".join(failures))
    sys.exit(1)
print("ok: Cube A, volume, keyboard and video inputs in place")
