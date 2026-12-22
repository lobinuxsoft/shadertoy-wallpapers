#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks the screenshot SceneTest.qml took of the Volume A fixture.

The fixture (app/src-tauri/tests/fixtures/volume.json) has Volume A store each voxel's own
position, (fragCoord / iResolution), and draws three strips: voxel (8, 16, 32) read with
texelFetch, the point (0.25, 0.5, 0.75) read with texture, and iChannelResolution[0] / 255.
With 64 voxels a side those are (8.5, 16.5, 32.5) / 64, (0.25, 0.5, 0.75) and 64.
"""

import sys

from PIL import Image

image = Image.open(sys.argv[1]).convert("RGB")
width, height = image.size

failures = []
for name, fx, expected in [("Volume A texelFetch", 1 / 6, (34, 66, 129)),
                           ("Volume A texture", 3 / 6, (64, 128, 191)),
                           ("Volume A resolution", 5 / 6, (64, 64, 64))]:
    for fy in (0.25, 0.75):
        actual = image.getpixel((int(fx * width), int(fy * height)))
        if not all(abs(a - e) <= 3 for a, e in zip(actual, expected)):
            failures.append(f"{name}: got {actual}, expected {expected}")

if failures:
    print("\n".join(failures))
    sys.exit(1)
print("ok: Volume A drawn and read with texelFetch, texture and its resolution")
