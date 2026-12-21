#!/usr/bin/python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks the Shadertoy window's page script (src-tauri/src/browser/inject.js) against a fake
Shadertoy served on localhost, in WebKitGTK (the engine Tauri uses on Linux).

Pages:
  /view/tstMPS  a player object with exportToJSON(), as a `var` global; the page also loads
                the shader's pictures, as Shadertoy does, so they sit in the browser cache
  /view/tstONE  a player kept in a `let` global with only its parts (mInfo, mEffect)
  /signin       a page that throws: no button there, but the error reaches the app

This proves the script against our idea of the page, not against shadertoy.com itself.
Usage: run_browser_test.py   (under xvfb-run when there is no display)
"""

import http.server
import json
import pathlib
import socketserver
import sys
import threading

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2  # noqa: E402

app = pathlib.Path(__file__).resolve().parents[2]
fixtures = app / "src-tauri" / "tests" / "fixtures"
script = (app / "src-tauri" / "src" / "browser" / "inject.js").read_text()

# The fixtures in the site's own JSON shape (`type`, `filepath`).
def site(name):
    api = json.loads((fixtures / f"{name}.json").read_text())["Shader"]
    return json.loads(json.dumps(api).replace('"ctype"', '"type"').replace('"src"', '"filepath"'))

multipass = site("multipass")
single = site("single")

LOAD_PICTURES = """
for (const pass of SHADER.renderpass) for (const input of pass.inputs) {
  if (input.type === "texture") { const i = new Image(); i.src = input.filepath; }
  if (input.type === "cubemap") for (let f = 0; f < 6; f++) {
    const dot = input.filepath.lastIndexOf(".");
    const i = new Image();
    i.src = f === 0 ? input.filepath : input.filepath.slice(0, dot) + "_" + f + input.filepath.slice(dot);
  }
}"""

PAGES = {
    "/view/tstMPS": f"""<!doctype html><html><body><canvas id="demogl"></canvas><script>
const SHADER = {json.dumps(multipass)};
var gShaderToy = {{ exportToJSON: () => SHADER }};
{LOAD_PICTURES}
setTimeout(() => document.title = "LOADED", 1500);
</script></body></html>""",
    "/view/tstONE": f"""<!doctype html><html><body><canvas id="demogl"></canvas><script>
const SHADER = {json.dumps(single)};
let gShaderToy = {{ mInfo: SHADER.info, mEffect: {{ exportToJSON: () => SHADER.renderpass }} }};
setTimeout(() => document.title = "LOADED", 1500);
</script></body></html>""",
    "/signin": """<!doctype html><html><body><form></form><script>
setTimeout(() => { document.title = "LOADED"; null.boom(); }, 1500);
</script></body></html>""",
}

calls = []


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, body, kind, cache=False):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        if cache:
            self.send_header("Cache-Control", "max-age=3600")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in PAGES:
            self.send(PAGES[self.path].encode(), "text/html")
        elif self.path.startswith("/media/a/"):
            file = fixtures / "media" / pathlib.Path(self.path).name
            self.send(file.read_bytes(), "image/png", cache=True)
        else:
            self.send_error(404)

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if self.path == "/call":
            calls.append(json.loads(body))
            self.send(b"{}", "application/json")
        else:
            self.send_error(404)


server = socketserver.TCPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_address[1]}"

# Stands in for Tauri's IPC: records every call the script makes to the app.
MOCK = """
window.__shadertoyWallpapersTest = true;
window.__TAURI_INTERNALS__ = { invoke: async (cmd, args) => {
  await fetch("/call", { method: "POST", body: JSON.stringify({ cmd, args, at: location.pathname }) });
  if (cmd === "browser_import") document.title = "SENT";
  return "ok";
} };
"""

manager = WebKit2.UserContentManager()
for source in (MOCK, script):
    manager.add_script(WebKit2.UserScript.new(
        source, WebKit2.UserContentInjectedFrames.TOP_FRAME,
        WebKit2.UserScriptInjectionTime.START, None, None))
view = WebKit2.WebView.new_with_user_content_manager(manager)
window = Gtk.OffscreenWindow()
window.add(view)
window.show_all()

queue = ["/view/tstMPS", "/view/tstONE", "/signin"]
buttons = {}


def next_page():
    if not queue:
        GLib.timeout_add(500, Gtk.main_quit)
        return
    view.load_uri(base + queue.pop(0))


def clicked(view, result, path):
    value = view.evaluate_javascript_finish(result)
    buttons[path] = value.to_boolean()
    if not buttons[path]:
        next_page()


def on_title(view, _param):
    title = view.get_title() or ""
    path = view.get_uri()[len(base):]
    if title == "LOADED":
        js = "(() => { const b = document.querySelector('[data-shadertoy-wallpapers]'); if (b) b.click(); return !!b; })()"
        view.evaluate_javascript(js, -1, None, None, None, clicked, path)
    elif title == "SENT":
        next_page()


def timeout():
    print("timed out")
    Gtk.main_quit()


view.connect("notify::title", on_title)
GLib.timeout_add_seconds(40, timeout)
next_page()
Gtk.main()
server.shutdown()

failures = []
imports = {c["at"]: c["args"]["page"] for c in calls if c["cmd"] == "browser_import"}
logs = [c for c in calls if c["cmd"] == "browser_log"]

mps = imports.get("/view/tstMPS")
if not mps or mps["shader"]["info"]["id"] != "tstMPS" or len(mps["shader"]["renderpass"]) != len(multipass["renderpass"]):
    failures.append("exportToJSON page: shader not sent whole")
else:
    expected = {"/media/a/fixturetexture.png", "/media/a/fixturecube.png"} | {
        f"/media/a/fixturecube_{i}.png" for i in range(1, 6)}
    if set(mps["media"]) != expected:
        failures.append(f"exportToJSON page: cached pictures {sorted(mps['media'])}")
one = imports.get("/view/tstONE")
if not one or one["shader"]["info"]["id"] != "tstONE" or len(one["shader"]["renderpass"]) != 1:
    failures.append("let-global page: shader not built from mInfo and mEffect")
if buttons.get("/signin"):
    failures.append("sign-in page: the button showed up")
if not any(l["at"] == "/signin" and "boom" in l["args"]["entry"]["message"] for l in logs):
    failures.append(f"sign-in page: its error did not reach the app ({logs})")
if any(l["at"] != "/signin" for l in logs):
    failures.append(f"errors reported on pages that had none: {logs}")

if failures:
    print("\n".join(failures))
    sys.exit(1)
print("ok: shader found both ways with its 7 cached pictures; no button on other pages; page errors reach the app")
