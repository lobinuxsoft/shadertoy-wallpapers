#!/usr/bin/python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Renders the multipass fixture with the app's WebGL preview in WebKitGTK (the engine Tauri
uses on Linux) and checks the same pixels as plasma/tests/check_scene.py.

Usage: run_preview_test.py <built test page dir> <program.json> <media dir> [frames]
Needs python3-gi with WebKit2 4.1; run it under xvfb-run when there is no display.
"""

import json
import pathlib
import sys
import urllib.parse

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2  # noqa: E402

page_dir, program_path, media_dir = (pathlib.Path(a).resolve() for a in sys.argv[1:4])
frames = int(sys.argv[4]) if len(sys.argv) > 4 else 60
# The inputs fixture (Cube A, volume, keyboard, video, sound, webcam) when its program is given.
inputs_path = pathlib.Path(sys.argv[5]).resolve() if len(sys.argv) > 5 else None
# The Volume A fixture: voxel (8, 16, 32) by texelFetch, (0.25, 0.5, 0.75) by texture, and the
# volume's resolution, as in plasma/tests/check_volume.py.
volume_path = pathlib.Path(sys.argv[6]).resolve() if len(sys.argv) > 6 else None
# The GLSL corner cases fixture: each pixel shows its own position, as in check_glsl.py.
glsl_path = pathlib.Path(sys.argv[7]).resolve() if len(sys.argv) > 7 else None
GLSL_POINTS = [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.8, 0.9)]
VOLUME_PROBES = [["Volume A texelFetch", 1 / 6, 0.5], ["Volume A texture", 3 / 6, 0.5],
                 ["Volume A resolution", 5 / 6, 0.5]]
INPUT_PROBES = [["cube +X", 1 / 24, 0.5], ["cube +Y", 3 / 24, 0.5], ["cube -Z", 5 / 24, 0.5],
                ["volume texelFetch", 0.37, 0.8], ["volume texture", 0.37, 0.2],
                ["keyboard", 0.62, 0.5], ["video", 0.87, 0.5]]


def page_query(program, probes):
    return urllib.parse.urlencode({"program": program.read_text(), "media": media_dir.as_uri(),
                                   "frames": frames, "probes": json.dumps(probes)})

window = Gtk.OffscreenWindow()
view = WebKit2.WebView()
settings = view.get_settings()
settings.set_allow_file_access_from_file_urls(True)
settings.set_enable_write_console_messages_to_stdout(True)
settings.set_allow_universal_access_from_file_urls(True)
settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS)
view.set_size_request(320, 160)
window.add(view)
window.show_all()

result = {}


def on_title(view, _param):
    title = view.get_title() or ""
    if title.startswith("DONE:"):
        result.update(json.loads(title[5:]))
        Gtk.main_quit()


def timeout():
    result["error"] = f"timed out (title: {(view.get_title() or '')[:200]})"
    Gtk.main_quit()
    return False


view.connect("notify::title", on_title)
def render(program, probes):
    result.clear()
    timer = GLib.timeout_add_seconds(60, timeout)
    view.load_uri((page_dir / "index.html").as_uri() + "?" + page_query(program, probes))
    Gtk.main()
    GLib.source_remove(timer) if "error" not in result else None
    if "error" in result:
        print("preview failed:", result["error"])
        sys.exit(1)
    return dict(result["probes"], _video=result.get("video"))


probes = render(program_path, [])
input_probes = render(inputs_path, INPUT_PROBES) if inputs_path else {}
volume_probes = render(volume_path, VOLUME_PROBES) if volume_path else {}
glsl_probes = render(glsl_path, [[f"{x},{y}", x, y] for x, y in GLSL_POINTS]) if glsl_path else {}
failures = []


def near(actual, expected, tolerance=12):
    return all(abs(a - e) <= tolerance for a, e in zip(actual, expected))


def expect(name, expected, tolerance=12, channels=slice(0, 3)):
    actual = probes[name][channels]
    if not near(actual, expected, tolerance):
        failures.append(f"{name}: got {actual}, expected {expected}")


count = probes["buffer top"][0] / 255 * 100
if not frames - 2 <= count <= frames + 2:
    failures.append(f"buffer feedback counted {count:.1f} renders for {frames} frames")
expect("buffer top", (230, 64), channels=slice(1, 3))
expect("buffer bottom", (25, 64), channels=slice(1, 3))
expect("texture top", (255, 0, 0))
expect("texture bottom", (0, 0, 255))
faces = [(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (255, 0, 255), (0, 255, 255)]
for face in (0, 1, 4, 5):
    expect(f"cube {face} top", faces[face])
    expect(f"cube {face} bottom", tuple(c // 2 for c in faces[face]))
for face in (2, 3):
    middle = probes[f"cube {face} middle"]
    if not (near(middle, faces[face], 70) or near(middle, tuple(c // 2 for c in faces[face]), 70)):
        failures.append(f"cube {face} middle: got {middle}, expected a shade of {faces[face]}")
expect("ref top", (16, 255, 128), 3)

# Inputs: Cube A faces by direction, the 4x4x4 volume voxel (1, 2, 3) = (64, 128, 192),
# keyboard at rest (key 0) with its 256-wide resolution, the magenta test video.
for name, expected in [("cube +X", (255, 0, 0)), ("cube +Y", (0, 255, 0)), ("cube -Z", (0, 0, 255)),
                       ("volume texelFetch", (64, 128, 192)), ("volume texture", (64, 128, 192)),
                       ("keyboard", (0, 255, 65)), ("video", (255, 0, 255))]:
    if name == "video" and inputs_path and not input_probes.get("_video"):
        print("note: this WebKitGTK plays no video at all, so the preview's video input was not checked")
        continue
    if inputs_path and not near(input_probes[name], expected, 16):
        failures.append(f"inputs {name}: got {input_probes[name]}, expected {expected}")

for name, expected in [("Volume A texelFetch", (34, 66, 129)), ("Volume A texture", (64, 128, 191)),
                       ("Volume A resolution", (64, 64, 64))]:
    if volume_path and not near(volume_probes[name], expected, 3):
        failures.append(f"{name}: got {volume_probes[name]}, expected {expected}")

for x, y in GLSL_POINTS if glsl_path else []:
    expected = (round(x * 255), round(y * 255), 255)
    if not near(glsl_probes[f"{x},{y}"], expected, 6):
        failures.append(f"GLSL corner cases at ({x}, {y}): got {glsl_probes[f'{x},{y}']}, expected {expected}")

if failures:
    print("\n".join(failures))
    sys.exit(1)
print(f"ok: preview counted {count:.0f} buffer renders over {frames} frames, texture and cubemap in place"
      + (("; Cube A, volume, keyboard" + (" and video" if input_probes.get("_video") else "") + " too")
         if inputs_path else "")
      + ("; Volume A too" if volume_path else "")
      + ("; GLSL corner cases too" if glsl_path else ""))
