// The bookmark the user keeps in their own browser. On a Shadertoy shader page it saves the
// shader the page already loaded (passes, code, channels, name, author) and the pictures it
// reads, as `<id>.shadertoy-wallpapers.json`, which the app imports from the Archivo tab.
//
// It runs in the user's normal browser, where shadertoy.com works as usual: no embedded
// browser, no Cloudflare trouble. It first looks for the page's player object (`gShaderToy`),
// as older pages had it. Current pages keep their code inside a closure, so then it asks
// Shadertoy for the shader the same way the page itself does when it opens (POST /shadertoy,
// with the browser's own session), once, on the user's click. Pictures come from the browser
// cache when they are there. If Shadertoy changes its page, this and
// src-tauri/src/browser/inject.js are the two readers to adjust.
//
// Kept free of `//` comments inside the code: some browsers put a bookmark on one line.

const SOURCE = `(async () => {
  const say = (text) => alert("Shadertoy Wallpapers: " + text);
  try {
    const match = location.pathname.match(/^\\/(?:view|embed)\\/([A-Za-z0-9]{6})/);
    const onShadertoy = /(^|\\.)shadertoy\\.com$/.test(location.hostname) || window.__shadertoyWallpapersTest;
    if (!onShadertoy || !match) {
      say("abrí la página de un shader en shadertoy.com y tocá el marcador ahí.");
      return;
    }
    const id = match[1];
    const isShader = (s) => s && s.info && s.info.id === id && Array.isArray(s.renderpass);
    let shader = null;
    const player = typeof gShaderToy !== "undefined" ? gShaderToy : window.gShaderToy;
    if (player) {
      try { shader = player.exportToJSON(); } catch (e) {}
      if (!isShader(shader)) {
        try { shader = { info: player.mInfo, renderpass: player.mEffect.exportToJSON() }; } catch (e) {}
      }
    }
    if (!isShader(shader)) {
      const body = "s=" + encodeURIComponent(JSON.stringify({ shaders: [id] })) + "&nt=1&nl=1&np=1";
      const response = await fetch("/shadertoy", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      if (!response.ok) {
        say("Shadertoy no devolvió el shader (" + response.status + "). Probá con Pegar código en la app.");
        return;
      }
      const answer = await response.json();
      const list = Array.isArray(answer) ? answer : [answer && answer.Shader ? answer.Shader : answer];
      shader = list.find(isShader) || null;
    }
    if (!isShader(shader)) {
      say("no encontré el shader en la página. Probá con Pegar código en la app.");
      return;
    }
    const paths = new Set();
    for (const pass of shader.renderpass) {
      for (const input of pass.inputs || []) {
        const kind = input.ctype || input.type;
        const src = input.src || input.filepath;
        if (typeof src !== "string" || !src.startsWith("/media/a/")) continue;
        if (kind === "texture" || kind === "volume" || kind === "video") paths.add(src);
        if (kind === "cubemap") {
          paths.add(src);
          const dot = src.lastIndexOf(".");
          for (let i = 1; i < 6; i++) paths.add(src.slice(0, dot) + "_" + i + src.slice(dot));
        }
      }
    }
    const media = {};
    for (const path of paths) {
      try {
        const response = await fetch(path, { cache: "force-cache" });
        if (!response.ok) continue;
        const bytes = new Uint8Array(await response.arrayBuffer());
        let text = "";
        for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
        media[path] = btoa(text);
      } catch (e) {}
    }
    const file = new Blob([JSON.stringify({ shadertoyWallpapers: 1, shader, media })], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = id + ".shadertoy-wallpapers.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch (e) {
    say(String(e));
  }
})();`;

/** The `javascript:` address to save as a bookmark. */
export const BOOKMARKLET = "javascript:" + encodeURIComponent(SOURCE);

/** The same code, for tests and for reading. */
export const BOOKMARKLET_SOURCE = SOURCE;
