#!/usr/bin/python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Runs a script against a shader in the app's preview, inside WebKitGTK (see bench.ts).

Usage: play.py <built page dir> <program.json> <script.js> [output dir]
Pictures the script takes land in the output dir. Exits 1 if the script throws.
Needs python3-gi with WebKit2 4.1; run it under xvfb-run when there is no display.
"""

import base64
import json
import pathlib
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2  # noqa: E402

TIMEOUT = 300

page, program, script = (pathlib.Path(a).resolve() for a in sys.argv[1:4])
out = pathlib.Path(sys.argv[4]).resolve() if len(sys.argv) > 4 else None
if out:
    out.mkdir(parents=True, exist_ok=True)

manager = WebKit2.UserContentManager()
manager.register_script_message_handler("bench")
view = WebKit2.WebView(user_content_manager=manager)
settings = view.get_settings()
settings.set_allow_file_access_from_file_urls(True)
settings.set_enable_write_console_messages_to_stdout(True)
settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS)
window = Gtk.OffscreenWindow()
view.set_size_request(640, 360)
window.add(view)
window.show_all()
status = 1


def on_message(_manager, result):
    global status
    message = json.loads(result.get_js_value().to_string())
    if "ready" in message:
        call = f"run({program.read_text()}, {json.dumps(script.read_text())})"
        view.evaluate_javascript(call, -1, None, None, None, None)
    elif "log" in message:
        print(message["log"], flush=True)
    elif "shot" in message:
        head, data = message["data"].split(",", 1)
        ext = "png" if "png" in head else "jpg"
        if out:
            (out / f"{message['shot']}.{ext}").write_bytes(base64.b64decode(data))
    elif "error" in message:
        print("error:", message["error"], flush=True)
        Gtk.main_quit()
    elif "done" in message:
        if message["done"] is not None:
            print(json.dumps(message["done"]), flush=True)
        status = 0
        Gtk.main_quit()


def on_timeout():
    print(f"error: nothing after {TIMEOUT} seconds", flush=True)
    Gtk.main_quit()
    return False


manager.connect("script-message-received::bench", on_message)
GLib.timeout_add_seconds(TIMEOUT, on_timeout)
view.load_uri((page / "index.html").as_uri())
Gtk.main()
sys.exit(status)
