#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks the screenshot SceneTest.qml took of the GLSL corner cases fixture.

The fixture (app/src-tauri/tests/fixtures/glsl.json) uses GLSL that WebGL takes and GLSL
4.40 used to reject: a parameter named iResolution, a #define of iTime, a `sampler` parameter,
a `buffer` variable, `#define EPS.5`, an #extension line, gl_FragCoord, and an unconnected
channel. Buffer A stores (x / width, y / height, 1); the image shows it, so each pixel is its
own position.
"""

import sys

from PIL import Image

image = Image.open(sys.argv[1]).convert("RGB")
width, height = image.size

failures = []
for fx, fy in [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.8, 0.9)]:
    actual = image.getpixel((int(fx * width), int((1 - fy) * height)))
    expected = (round(fx * 255), round(fy * 255), 255)
    if not all(abs(a - e) <= 6 for a, e in zip(actual, expected)):
        failures.append(f"at ({fx}, {fy}): got {actual}, expected {expected}")

if failures:
    print("\n".join(failures))
    sys.exit(1)
print("ok: GLSL corner cases compile and gl_FragCoord matches fragCoord")
