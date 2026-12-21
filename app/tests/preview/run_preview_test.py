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
query = urllib.parse.urlencode(
    {"program": program_path.read_text(), "media": media_dir.as_uri(), "frames": frames}
)

window = Gtk.OffscreenWindow()
view = WebKit2.WebView()
settings = view.get_settings()
settings.set_allow_file_access_from_file_urls(True)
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
    result["error"] = "timed out"
    Gtk.main_quit()


view.connect("notify::title", on_title)
GLib.timeout_add_seconds(60, timeout)
view.load_uri((page_dir / "index.html").as_uri() + "?" + query)
Gtk.main()

if "error" in result:
    print("preview failed:", result["error"])
    sys.exit(1)

probes = result["probes"]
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

if failures:
    print("\n".join(failures))
    sys.exit(1)
print(f"ok: preview counted {count:.0f} buffer renders over {frames} frames, texture and cubemap in place")
