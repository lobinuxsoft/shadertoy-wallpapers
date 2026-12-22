// SPDX-License-Identifier: GPL-3.0-or-later
//
// Runs inside the app's Shadertoy browser window, before the page's own scripts.
//
// It stays out of the page's way: it changes no built-in object (no patched XMLHttpRequest,
// fetch or console), makes no requests of its own to Shadertoy's servers and, on pages that
// are not a shader (sign-in, Cloudflare's check, profiles), does nothing but report errors.
//
// Everything that depends on how shadertoy.com builds its pages lives in the READER section
// below. If Shadertoy changes its site and "Usar como fondo" stops finding the shader, that is
// the part to adjust.

(() => {
  "use strict";

  const onShadertoy = /(^|\.)shadertoy\.com$/.test(location.hostname) || window.__shadertoyWallpapersTest;
  if (!onShadertoy) return;

  const invoke = (cmd, args) => {
    const ipc = window.__TAURI_INTERNALS__;
    if (!ipc || typeof ipc.invoke !== "function") return Promise.reject(new Error("sin conexión con la app"));
    return ipc.invoke(cmd, args);
  };

  // ---------------------------------------------------------------------------------------
  // Errors: uncaught errors and rejected promises go to the app (its terminal, a log file and
  // the Shadertoy tab), so a failure in this window can be read without the inspector.
  // ---------------------------------------------------------------------------------------

  let reported = 0;
  const report = (kind, message, where) => {
    if (reported >= 50) return;
    reported++;
    const entry = { kind, message: String(message).slice(0, 2000), source: String(where || "").slice(0, 300), page: location.href };
    invoke("browser_log", { entry }).catch(() => {});
  };
  window.addEventListener("error", (e) => {
    const where = e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : "";
    const stack = e.error && e.error.stack ? `\n${e.error.stack}` : "";
    report("error", `${e.message}${stack}`, where);
  });
  window.addEventListener("unhandledrejection", (e) => {
    const reason = e.reason && e.reason.stack ? `${e.reason}\n${e.reason.stack}` : e.reason;
    report("promesa rechazada", reason, "");
  });

  // ---------------------------------------------------------------------------------------
  // READER: where the shader lives on a Shadertoy page.
  // ---------------------------------------------------------------------------------------

  const VIEW = /^\/(?:view|embed)\/([A-Za-z0-9]{6})/;
  if (!VIEW.test(location.pathname)) return;

  const looksLikeShader = (s) =>
    s && typeof s === "object" && s.info && typeof s.info.id === "string" && Array.isArray(s.renderpass);

  /** The page's player object, once the real page (not Cloudflare's check) has set it up.
   *  `var` globals sit on window; a `let` one is only reachable by name, so that is tried once
   *  more through a global lookup (skipped for good if the page's rules forbid it). */
  let lookupAllowed = true;
  const player = () => {
    if (window.gShaderToy) return window.gShaderToy;
    if (!lookupAllowed) return null;
    try {
      return (0, eval)("typeof gShaderToy !== 'undefined' ? gShaderToy : null");
    } catch (_) {
      lookupAllowed = false;
      return null;
    }
  };

  /** Shadertoy draws the shader in this canvas; it is there before the player is ready. */
  const looksLikeShaderPage = () => !!player() || !!document.getElementById("demogl");

  /** The shader the page is showing, in the API's {info, renderpass} form, or null. */
  const currentShader = () => {
    const match = location.pathname.match(VIEW);
    const st = player();
    if (!match || !st) return null;
    const id = match[1];
    const candidates = [];
    // The player can export what it runs: it is what the editor saves.
    try {
      if (typeof st.exportToJSON === "function") candidates.push(st.exportToJSON());
    } catch (_) {}
    // Or it holds the parts: the info and the effect with its passes.
    try {
      if (st.mInfo && st.mEffect && typeof st.mEffect.exportToJSON === "function") {
        candidates.push({ info: st.mInfo, renderpass: st.mEffect.exportToJSON() });
      }
    } catch (_) {}
    return candidates.find((c) => looksLikeShader(c) && c.info.id === id) || null;
  };

  /** Media paths the shader reads (pictures, volumes, videos), cubemap faces included (`name_1.jpg` … `name_5.jpg`). */
  const mediaPaths = (shader) => {
    const paths = new Set();
    for (const pass of shader.renderpass || []) {
      for (const input of pass.inputs || []) {
        const kind = input.ctype || input.type;
        const src = input.src || input.filepath;
        if (typeof src !== "string" || !src.startsWith("/media/a/")) continue;
        if (kind === "texture" || kind === "volume" || kind === "video") paths.add(src);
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

  // Only what the browser already downloaded for the page: never a new request.
  const cachedPicture = async (path) => {
    try {
      const response = await fetch(path, { cache: "only-if-cached", mode: "same-origin" });
      return response.ok ? toBase64(await response.arrayBuffer()) : null;
    } catch (_) {
      return null;
    }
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
      report("aviso", "Usar como fondo: la página no expone el shader (¿cambió Shadertoy?)", "");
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
      report("error", `Usar como fondo: ${e}`, "");
    }
    setTimeout(() => say("Usar como fondo"), 4000);
  };

  // The button shows up only on the real shader page, never on Cloudflare's check.
  const place = () => {
    if (button || !document.body || !looksLikeShaderPage()) return;
    button = document.createElement("button");
    button.type = "button";
    button.style.cssText = [
      "position:fixed", "right:16px", "bottom:16px", "z-index:2147483647",
      "padding:10px 16px", "border-radius:8px", "border:none", "cursor:pointer",
      "background:#3d5afe", "color:#fff", "font:600 14px system-ui,sans-serif",
      "box-shadow:0 4px 16px rgba(0,0,0,.4)",
    ].join(";");
    button.dataset.shadertoyWallpapers = "use";
    button.addEventListener("click", send);
    say("Usar como fondo");
    document.body.appendChild(button);
    clearInterval(timer);
  };
  const timer = setInterval(place, 1000);
})();
