#!/usr/bin/python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks the Shadertoy window's page script (src-tauri/src/browser/inject.js) against a fake
Shadertoy served on localhost, in WebKitGTK (the engine Tauri uses on Linux).

The fake page does what Shadertoy's view page does as far as the script relies on it: it asks
its own server for the shader with POST /shadertoy and loads the shader's pictures. Two pages
cover the script's two ways to find the shader:
  /view/tstMPS  only the POST answer (site format: `type`, `filepath`),
  /view/tstONE  a page player object with exportToJSON(), as gShaderToy has.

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

# The multipass fixture in the site's own JSON shape.
api = json.loads((fixtures / "multipass.json").read_text())["Shader"]
site = json.loads(json.dumps(api).replace('"ctype"', '"type"').replace('"src"', '"filepath"'))
single = json.loads((fixtures / "single.json").read_text())["Shader"]

VIEW_POST = """<!doctype html><html><body><h1>fake view</h1><script>
const xhr = new XMLHttpRequest();
xhr.open("POST", "/shadertoy", true);
xhr.responseType = "json";
xhr.onload = () => {
  const shader = xhr.response[0];
  for (const pass of shader.renderpass) for (const input of pass.inputs) {
    if (input.type === "texture") { const i = new Image(); i.src = input.filepath; }
    if (input.type === "cubemap") for (let f = 0; f < 6; f++) {
      const dot = input.filepath.lastIndexOf(".");
      const i = new Image();
      i.src = f === 0 ? input.filepath : input.filepath.slice(0, dot) + "_" + f + input.filepath.slice(dot);
    }
  }
  setTimeout(() => document.title = "LOADED", 500);
};
xhr.setRequestHeader("Content-Type", "application/x-www-form-urlencoded");
xhr.send("s=" + encodeURIComponent(JSON.stringify({ shaders: [location.pathname.split("/")[2]] })) + "&nt=1&nl=1&np=1");
</script></body></html>"""

VIEW_PLAYER = """<!doctype html><html><body><h1>fake view</h1><script>
window.gShaderToy = { exportToJSON: () => (%s) };
setTimeout(() => document.title = "LOADED", 300);
</script></body></html>""" % json.dumps(single)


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
        if self.path == "/view/tstMPS":
            self.send(VIEW_POST.encode(), "text/html")
        elif self.path == "/view/tstONE":
            self.send(VIEW_PLAYER.encode(), "text/html")
        elif self.path.startswith("/media/a/"):
            file = fixtures / "media" / pathlib.Path(self.path).name
            self.send(file.read_bytes(), "image/png", cache=True)
        else:
            self.send_error(404)

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if self.path == "/result":
            sent.append(json.loads(body))
            self.send(b"{}", "application/json")
        elif self.path == "/shadertoy":
            self.send(json.dumps([site]).encode(), "application/json")
        else:
            self.send_error(404)


sent = []
server = socketserver.TCPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_address[1]}"

# Stands in for Tauri's IPC: records what the script would hand the app.
MOCK = """
window.__shadertoyWallpapersTest = true;
window.__TAURI_INTERNALS__ = { invoke: async (cmd, args) => {
  await fetch("/result", { method: "POST", body: JSON.stringify({ cmd, page: args.page }) });
  document.title = "SENT";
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

results = {}
queue = ["tstMPS", "tstONE"]
current = {}


def next_page():
    if not queue:
        Gtk.main_quit()
        return
    current["id"] = queue.pop(0)
    view.load_uri(f"{base}/view/{current['id']}")


def on_title(view, _param):
    title = view.get_title() or ""
    if title == "LOADED":
        view.evaluate_javascript("document.getElementById('shadertoy-wallpapers-use').click()", -1,
                                 None, None, None, None, None)
    elif title == "SENT":
        results[current["id"]] = sent[-1]
        next_page()


def timeout():
    print("timed out; got", list(results))
    Gtk.main_quit()


view.connect("notify::title", on_title)
GLib.timeout_add_seconds(30, timeout)
next_page()
Gtk.main()
server.shutdown()

failures = []
mps = results.get("tstMPS")
if not mps:
    failures.append("POST page: nothing sent")
else:
    shader = mps["page"]["shader"]
    if mps["cmd"] != "browser_import" or shader["info"]["id"] != "tstMPS":
        failures.append(f"POST page: wrong shader or command: {mps['cmd']} {shader['info']['id']}")
    if len(shader["renderpass"]) != len(site["renderpass"]):
        failures.append("POST page: passes missing")
    media = set(mps["page"]["media"])
    expected = {"/media/a/fixturetexture.png", "/media/a/fixturecube.png"} | {
        f"/media/a/fixturecube_{i}.png" for i in range(1, 6)}
    if media != expected:
        # Taken from the browser cache only; a miss is downloaded by the app instead.
        failures.append(f"POST page: cached pictures {sorted(media)}")
one = results.get("tstONE")
if not one or one["page"]["shader"]["info"]["id"] != "tstONE":
    failures.append("player page: shader not taken from exportToJSON()")

if failures:
    print("\n".join(failures))
    sys.exit(1)
print("ok: script finds the shader in both page shapes and sends its 7 cached pictures")
