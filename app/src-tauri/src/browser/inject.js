// SPDX-License-Identifier: GPL-3.0-or-later
//
// Runs inside the app's Shadertoy browser window, before the page's own scripts.
//
// Everything that depends on how shadertoy.com builds its pages lives in the READER section
// below. If Shadertoy changes its site and "Usar como fondo" stops finding the shader, that is
// the part to adjust.
//
// This script never makes requests of its own to Shadertoy's servers: it only reads what the
// page already loaded. Pictures are taken from the browser cache ("only-if-cached"); a picture
// that is not there is left for the app to download or for the user to replace.

(() => {
  "use strict";

  if (window.__shadertoyWallpapers) return;
  const onShadertoy = /(^|\.)shadertoy\.com$/.test(location.hostname) || window.__shadertoyWallpapersTest;
  if (!onShadertoy) return;

  // ---------------------------------------------------------------------------------------
  // READER: where the shader lives on a Shadertoy page.
  // ---------------------------------------------------------------------------------------

  /** Shaders seen in responses the page itself received, by id. */
  const seen = new Map();

  const looksLikeShader = (s) =>
    s && typeof s === "object" && s.info && typeof s.info.id === "string" && Array.isArray(s.renderpass);

  const remember = (data) => {
    const list = Array.isArray(data) ? data : data && data.Shader ? [data.Shader] : [data];
    for (const s of list) if (looksLikeShader(s)) seen.set(s.info.id, s);
  };

  // The view page asks its own server for the shader (POST /shadertoy) when it opens. The
  // answer is kept as it passes by; nothing is sent and the request is left untouched.
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      const target = new URL(url, location.href);
      if (target.origin === location.origin && /\/shadertoy\/?$/.test(target.pathname)) {
        this.addEventListener("load", () => {
          try {
            const body = this.responseType === "json" ? this.response
              : this.responseType === "" || this.responseType === "text" ? JSON.parse(this.responseText)
              : null;
            if (body) remember(body);
          } catch (_) {
            // Not JSON: not a shader answer.
          }
        });
      }
    } catch (_) {
      // A URL the page built oddly: leave it alone.
    }
    return open.call(this, method, url, ...rest);
  };

  /** The shader the page is showing, in the API's {info, renderpass} form, or null. */
  const currentShader = () => {
    const match = location.pathname.match(/^\/(?:view|embed)\/([A-Za-z0-9]{6})/);
    if (!match) return null;
    const id = match[1];
    // The page's player object can export what it runs (it is what the editor saves).
    try {
      const player = window.gShaderToy;
      if (player && typeof player.exportToJSON === "function") {
        const exported = player.exportToJSON();
        if (looksLikeShader(exported) && exported.info.id === id) return exported;
      }
    } catch (_) {
      // Fall back to what passed by.
    }
    return seen.get(id) || null;
  };

  /** Picture paths the shader reads, cubemap faces included (`name_1.jpg` … `name_5.jpg`). */
  const mediaPaths = (shader) => {
    const paths = new Set();
    for (const pass of shader.renderpass || []) {
      for (const input of pass.inputs || []) {
        const kind = input.ctype || input.type;
        const src = input.src || input.filepath;
        if (typeof src !== "string" || !src.startsWith("/media/a/")) continue;
        if (kind === "texture") paths.add(src);
        if (kind === "cubemap") {
          paths.add(src);
          const dot = src.lastIndexOf(".");
          for (let i = 1; i < 6; i++) paths.add(`${src.slice(0, dot)}_${i}${src.slice(dot)}`);
        }
      }
    }
    return [...paths];
  };

  // ---------------------------------------------------------------------------------------
  // End of READER.
  // ---------------------------------------------------------------------------------------

  const toBase64 = (buffer) => {
    const bytes = new Uint8Array(buffer);
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  };

  const cachedPicture = async (path) => {
    try {
      const response = await fetch(path, { cache: "only-if-cached", mode: "same-origin" });
      return response.ok ? toBase64(await response.arrayBuffer()) : null;
    } catch (_) {
      return null;
    }
  };

  const invoke = (cmd, args) => {
    const ipc = window.__TAURI_INTERNALS__;
    if (!ipc || typeof ipc.invoke !== "function") return Promise.reject(new Error("sin conexión con la app"));
    return ipc.invoke(cmd, args);
  };

  let button = null;
  const say = (text, busy) => {
    button.textContent = text;
    button.disabled = !!busy;
  };

  const send = async () => {
    const shader = currentShader();
    if (!shader) {
      say("No encontré el shader en esta página. Esperá a que cargue y probá de nuevo.");
      setTimeout(() => say("Usar como fondo"), 4000);
      return;
    }
    say("Enviando a la app…", true);
    const media = {};
    for (const path of mediaPaths(shader)) {
      const data = await cachedPicture(path);
      if (data) media[path] = data;
    }
    try {
      await invoke("browser_import", { page: { shader, media } });
      say("Listo: seguí en la app");
    } catch (e) {
      say(`No se pudo: ${e}`);
    }
    setTimeout(() => say("Usar como fondo"), 4000);
  };

  const place = () => {
    const onView = /^\/(?:view|embed)\/[A-Za-z0-9]{6}/.test(location.pathname);
    if (button) {
      button.style.display = onView ? "" : "none";
      return;
    }
    if (!onView || !document.body) return;
    button = document.createElement("button");
    button.id = "shadertoy-wallpapers-use";
    button.type = "button";
    button.style.cssText = [
      "position:fixed", "right:16px", "bottom:16px", "z-index:2147483647",
      "padding:10px 16px", "border-radius:8px", "border:none", "cursor:pointer",
      "background:#3d5afe", "color:#fff", "font:600 14px system-ui,sans-serif",
      "box-shadow:0 4px 16px rgba(0,0,0,.4)",
    ].join(";");
    button.addEventListener("click", send);
    say("Usar como fondo");
    document.body.appendChild(button);
  };

  window.__shadertoyWallpapers = { currentShader, mediaPaths };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", place);
  else place();
  // Shadertoy can change pages without a full load.
  setInterval(place, 1000);
})();
