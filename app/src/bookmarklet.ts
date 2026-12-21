// The bookmark the user keeps in their own browser. On a Shadertoy shader page it saves the
// shader the page already loaded (passes, code, channels, name, author) and the pictures it
// reads, as `<id>.shadertoy-wallpapers.json`, which the app imports from the Archivo tab.
//
// It runs in the user's normal browser, where shadertoy.com works as usual: no embedded
// browser, no Cloudflare trouble. Like the app's own window, it reads what the page holds:
// the player's export (`gShaderToy`). Pictures come from the browser cache when they are
// there. If Shadertoy changes its page, this and src-tauri/src/browser/inject.js are the two
// readers to adjust.
//
// Kept free of `//` comments inside the code: some browsers put a bookmark on one line.

const SOURCE = `(async () => {
  const say = (text) => alert("Shadertoy Wallpapers: " + text);
  try {
    const match = location.pathname.match(/^\\/(?:view|embed)\\/([A-Za-z0-9]{6})/);
    const player = typeof gShaderToy !== "undefined" ? gShaderToy : window.gShaderToy;
    const onShadertoy = /(^|\\.)shadertoy\\.com$/.test(location.hostname) || window.__shadertoyWallpapersTest;
    if (!onShadertoy || !match || !player) {
      say("abrí la página de un shader en shadertoy.com, esperá a que cargue y tocá el marcador de nuevo.");
      return;
    }
    let shader = null;
    try { shader = player.exportToJSON(); } catch (e) {}
    if (!shader || !Array.isArray(shader.renderpass)) {
      shader = { info: player.mInfo, renderpass: player.mEffect.exportToJSON() };
    }
    if (!shader.info || shader.info.id !== match[1]) {
      say("la página todavía no terminó de cargar el shader. Probá de nuevo en unos segundos.");
      return;
    }
    const paths = new Set();
    for (const pass of shader.renderpass) {
      for (const input of pass.inputs || []) {
        const kind = input.ctype || input.type;
        const src = input.src || input.filepath;
        if (typeof src !== "string" || !src.startsWith("/media/a/")) continue;
        if (kind === "texture") paths.add(src);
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
    link.download = match[1] + ".shadertoy-wallpapers.json";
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
