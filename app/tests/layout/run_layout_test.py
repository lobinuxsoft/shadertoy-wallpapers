#!/usr/bin/python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Opens the app's UI (backend mocked) in WebKitGTK at several window sizes and tabs, saves a
screenshot of each, and fails if anything spills out of the window or overlaps.

Usage: run_layout_test.py <built test page dir> <screenshot dir>
"""

import json
import os
import pathlib
import shutil
import subprocess
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2  # noqa: E402

page_dir, shots = (pathlib.Path(a).resolve() for a in sys.argv[1:3])
shots.mkdir(parents=True, exist_ok=True)
CASES = [(1280, 900, ""), (1000, 700, ""), (700, 900, ""), (1280, 900, "Mis shaders"), (700, 900, "Mis shaders"), (1280, 900, "Ejemplos"), (800, 560, "Ejemplos"), (700, 900, "Ejemplos"), (600, 600, "Acerca de"), (1229, 1180, "Error"),
         (1200, 800, "Reportar"), (800, 560, "Reportar"), (700, 900, "Reportar"), (1200, 800, "Reportar sin error"),
         (800, 560, ""), (1200, 800, ""), (1200, 800, "Pegar código"), (1200, 800, "Archivo"), (1200, 800, "Buscar (API)"),
         (1920, 1080, ""), (1920, 1080, "Mis shaders"), (2560, 1440, "Mis shaders"),
         (800, 560, "Crear un shader"), (1000, 700, "Crear un shader"), (1280, 900, "Crear un shader buscar"),
         (1366, 768, "Crear un shader atajos"), (700, 900, "Crear un shader"), (1920, 1080, "Crear un shader"), (2560, 1440, "Crear un shader")]

# ONLY="Crear un shader": just the cases of those tabs, for a quick look while working on one.
CASES = [case for case in CASES if os.environ.get("ONLY", "") in case[2]]

# A real window, so ImageMagick's `import` can take the screenshot from the X display.
window = Gtk.Window()
window.set_decorated(False)
window.move(0, 0)
view = WebKit2.WebView()
settings = view.get_settings()
settings.set_allow_file_access_from_file_urls(True)
settings.set_allow_universal_access_from_file_urls(True)
settings.set_enable_write_console_messages_to_stdout(True)
window.add(view)
window.show_all()
state = {}


def on_title(view, _param):
    title = view.get_title() or ""
    if title.startswith("DONE:") and "result" not in state:
        state["result"] = json.loads(title[5:])
        GLib.timeout_add(300, screenshot)


def screenshot():
    if shutil.which("import"):
        width, height = state["size"]
        subprocess.run(["import", "-window", "root", "-crop", f"{width}x{height}+0+0", str(state["shot"])], check=False)
    Gtk.main_quit()
    return False


def timeout():
    state["result"] = ["timed out"]
    Gtk.main_quit()
    return False


view.connect("notify::title", on_title)
failures = []
for width, height, tab in CASES:
    state.clear()
    name = f"{width}x{height}{('-' + tab.replace(' ', '-')) if tab else ''}"
    state["shot"] = shots / f"{name}.png"
    state["size"] = (width, height)
    window.resize(width, height)
    view.set_size_request(width, height)
    timer = GLib.timeout_add_seconds(30, timeout)
    view.load_uri((page_dir / "index.html").as_uri() + "?" + GLib.uri_escape_string(f"tab={tab}", "=", True))
    Gtk.main()
    if state["result"] != ["timed out"]:
        GLib.source_remove(timer)
    if state["result"]:
        failures.append(f"{name}: " + "; ".join(state["result"]))

if failures:
    print("\n".join(failures))
    sys.exit(1)
print(f"ok: nothing spills out or overlaps in {len(CASES)} window sizes and tabs, Acerca de, a save error and its report included; screenshots in {shots}")
