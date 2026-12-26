#!/usr/bin/python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Draws the examples that come with the app in WebKitGTK (the engine Tauri uses on Linux) and
checks that each one shows something and moves.

Usage: run_examples_test.py <built test page dir> <folder for the pictures> [--thumbs]
With --thumbs it also writes each example's thumb.jpg. ONLY="Dunas,Agua" draws just those, and
WAIT=8000 lets each one run that many milliseconds more first, for one that starts from little.
Needs Pillow.
"""

import base64
import io
import json
import os
import pathlib
import sys
import urllib.parse

import gi
from PIL import Image, ImageChops, ImageStat

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2  # noqa: E402

page = pathlib.Path(sys.argv[1]).resolve() / "index.html"
out = pathlib.Path(sys.argv[2]).resolve()
out.mkdir(parents=True, exist_ok=True)
examples = pathlib.Path(__file__).resolve().parents[2] / "src/examples"
folders = {json.loads(f.read_text())["id"]: f.parent for f in examples.glob("*/example.json")}

window = Gtk.Window()
window.set_decorated(False)
window.move(0, 0)
# The pictures are too long for the page's title, which the other tests use to answer.
answers = WebKit2.UserContentManager()
answers.register_script_message_handler("said")
view = WebKit2.WebView.new_with_user_content_manager(answers)
settings = view.get_settings()
settings.set_allow_file_access_from_file_urls(True)
settings.set_allow_universal_access_from_file_urls(True)
settings.set_enable_write_console_messages_to_stdout(True)
settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS)
view.set_size_request(640, 360)
window.add(view)
window.show_all()

failures = []
drawn = 0


def picture(data):
    return base64.b64decode(data.split(",", 1)[1])


def check(example):
    global drawn
    name = example["name"]
    if example["log"]:
        failures.append(f"{name}: {example['log']}")
        return
    first, later = (Image.open(io.BytesIO(picture(example[k]))).convert("RGB") for k in ("first", "later"))
    if max(ImageStat.Stat(first).stddev) < 8:
        failures.append(f"{name}: shows a flat colour")
    if max(ImageStat.Stat(ImageChops.difference(first, later)).mean) < 0.15:
        failures.append(f"{name}: does not move")
    folder = folders[example["id"]]
    (out / f"{folder.name}.jpg").write_bytes(picture(example["shot"]))
    if "--thumbs" in sys.argv:
        (folder / "thumb.jpg").write_bytes(picture(example["first"]))
    drawn += 1


def on_said(_answers, message):
    said = json.loads(message.get_js_value().to_string())
    if not said.get("done"):
        check(said)
        return
    if said.get("log"):
        failures.append(said["log"])
    Gtk.main_quit()


def timeout():
    failures.append("timed out")
    Gtk.main_quit()
    return False


answers.connect("script-message-received::said", on_said)
GLib.timeout_add_seconds(300, timeout)
query = {name.lower(): os.environ[name] for name in ("ONLY", "WAIT") if os.environ.get(name)}
view.load_uri(f"{page.as_uri()}?{urllib.parse.urlencode(query, quote_via=urllib.parse.quote)}")
Gtk.main()

if failures or not drawn:
    print("\n".join(failures) or "no example was drawn")
    sys.exit(1)
print(f"ok: the preview draws {drawn} examples, and they move")
