#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks the screenshot SceneTest.qml took of the multipass fixture.

The fixture (app/src-tauri/tests/fixtures/multipass.json) draws four strips:
buffer feedback, a 2D texture, the six cubemap faces and a reference strip.
"""

import sys

from PIL import Image

image = Image.open(sys.argv[1]).convert("RGB")
frames = int(sys.argv[2])
width, height = image.size


def pixel(fx, fy):
    """fy = 0 is the bottom, as in Shadertoy."""
    return image.getpixel((int(fx * width), int((1 - fy) * height)))


def near(actual, expected, tolerance=12):
    return all(abs(a - e) <= tolerance for a, e in zip(actual, expected))


failures = []


def expect(what, actual, expected, tolerance=12):
    if not near(actual, expected, tolerance):
        failures.append(f"{what}: got {actual}, expected {expected}")


# Buffer A counts its own renders through feedback (float texture), B copies it and adds its
# vertical position, Image shows count / 100 in red. One render per step (SceneTest steps on
# every frame but the first), give or take the first frame and the screenshot.
count = pixel(0.12, 0.5)[0] / 255 * 100
if not frames - 2 <= count <= frames + 3:
    failures.append(f"buffer feedback counted {count:.1f} renders for {frames} frames")
expect("buffer B position, top", pixel(0.12, 0.9)[1:], (230, 64))
expect("buffer B position, bottom", pixel(0.12, 0.1)[1:], (25, 64))

# The texture is red on its top half and blue below; vflip keeps it upright.
expect("texture top", pixel(0.37, 0.9), (255, 0, 0))
expect("texture bottom", pixel(0.37, 0.1), (0, 0, 255))

# Each face has its colour on the top half and half of it below.
faces = [(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (255, 0, 255), (0, 255, 255)]
for face in (0, 1, 4, 5):
    fx = 0.5 + (face + 0.5) / 24
    expect(f"cube face {face} top", pixel(fx, 0.9), faces[face])
    expect(f"cube face {face} bottom", pixel(fx, 0.1), tuple(c // 2 for c in faces[face]))
for face in (2, 3):
    fx = 0.5 + (face + 0.5) / 24
    expect(f"cube face {face}", pixel(fx, 0.5), tuple(c * 3 // 4 for c in faces[face]), 20)

# iChannelResolution[1].x / 1000 for the 64 px texture, and iFrame > 0.
expect("reference strip", pixel(0.87, 0.5), (16, 255, 128), 3)

if failures:
    print("\n".join(failures))
    sys.exit(1)
print(f"ok: {count:.0f} buffer renders over {frames} frames, texture and cubemap faces in place")
