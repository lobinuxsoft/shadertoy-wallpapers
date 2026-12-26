#!/usr/bin/python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Opens the editor's test page in WebKitGTK (the engine Tauri uses on Linux) and says what it found.

Usage: run_editor_test.py <built test page dir> [screenshot when it fails]
"""

import json
import pathlib
import shutil
import subprocess
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2  # noqa: E402

page = pathlib.Path(sys.argv[1]).resolve() / "index.html"
result = {}

window = Gtk.Window()
window.set_decorated(False)
window.move(0, 0)
view = WebKit2.WebView()
settings = view.get_settings()
settings.set_allow_file_access_from_file_urls(True)
settings.set_allow_universal_access_from_file_urls(True)
settings.set_enable_write_console_messages_to_stdout(True)
settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS)
view.set_size_request(1500, 900)
window.add(view)
window.show_all()


def on_title(view, _param):
    title = view.get_title() or ""
    if title.startswith("DONE:"):
        result.update(json.loads(title[5:]))
        Gtk.main_quit()


def timeout():
    result["failures"] = ["timed out"]
    Gtk.main_quit()
    return False


view.connect("notify::title", on_title)
GLib.timeout_add_seconds(120, timeout)
view.load_uri(page.as_uri())
Gtk.main()

if result["failures"]:
    print("\n".join(result["failures"]))
    if len(sys.argv) > 2 and shutil.which("import"):
        subprocess.run(["import", "-window", "root", sys.argv[2]], check=False)
    sys.exit(1)
print(f"ok: a graph is made, saved, opened again and used from the editor; an example is used, and edited as a copy; the preview draws {result['drawn']} sample graphs")
