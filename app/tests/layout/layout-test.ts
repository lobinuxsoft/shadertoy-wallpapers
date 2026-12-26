// Runs the real app UI with the Tauri backend mocked, shows a shader with a long description
// and three screens, and reports through document.title whether anything spills out of the
// window or overlaps. Built with tests/layout/vite.config.ts, run by run_layout_test.py.

import { mockIPC } from "@tauri-apps/api/mocks";

const shader = {
  id: "abcdef",
  name: "Un shader de prueba con un nombre bastante largo para ver cómo se corta",
  author: "alguien",
  description:
    "Animated circular mandala, my attempt to recreate this animation: " +
    "[url]https://external-preview.example/T8WDx6I5wsLIOaNuXV7o1tnwx-jhj0fdpsmZ4tvhVaU.gif?format=mp4&s=911fe4731f472311b0d163d114284ff6a2451422[/url]",
  url: "https://www.shadertoy.com/view/abcdef",
  unsupported: null,
  program: {
    version: 1,
    common: "",
    passes: [
      {
        kind: "image",
        code: "void mainImage(out vec4 c, in vec2 f) { c = vec4(f / iResolution.xy, 0.5, 1.0); }",
        inputs: [{ channel: 1, kind: "texture", media: ["/media/a/aaaa.png"], filter: "linear", wrap: "clamp", vflip: true }],
      },
    ],
  },
};

const answers: Record<string, unknown> = {
  list_cached: [
    { id: "aaaaaa", name: "Midvinternatt (xmasshaderjam)", author: "dathor", description: "", url: "", scene: "" },
    { id: "bbbbbb", name: "Warp Domain", author: "ChunderFPV", description: "", url: "", scene: "" },
  ],
  list_screens: [0, 1, 2].map((screen) => ({ screen, x: screen * 2560, y: 0, width: 2560, height: 1440, ours: screen === 0 })),
  qsb_available: true,
  sync_plugin: "current",
  update_mode: "self",
  "plugin:app|version": "0.1.0",
  cached_shader: { ...shader, id: "aaaaaa", name: "Midvinternatt (xmasshaderjam)", author: "dathor" },
  has_api_key: false,
  import_json: [shader],
};

const params = new URLSearchParams(location.search);

// The "Error" case: saving fails with qsb's real kind of message, long and over several lines.
const qsbError = Array.from({ length: 4 }, (_, i) =>
  `ERROR: /home/someone/.local/share/shadertoy-wallpapers/shaders/NfVGDm/bufferA.frag:98: 'highp' : overloaded functions must have the same parameter precision qualifiers for argument ${i + 1}`,
).join("\n");
// "Reportar" is that same case, and then reports it; "Reportar sin error", from Acerca de.
const reporting = params.get("tab")?.startsWith("Reportar") ?? false;
const failing = params.get("tab") === "Error" || params.get("tab") === "Reportar";
/** What the page asked the backend to report, and what it then opened. */
let asked: { error: string; shader: { id: string; summary: string } | null } | null = null;
let opened: unknown = null;
mockIPC(
  (cmd, args) => {
    if (cmd === "prepare_report") {
      asked = args as unknown as typeof asked;
      return {
        error: asked?.error.replaceAll("/home/someone", "~"),
        shader: asked?.shader ? `https://www.shadertoy.com/view/${asked.shader.id} (${asked.shader.summary})` : "",
        system:
          "Ñandutí 0.1.0 (AppImage)\nSistema: YaguareteOS 43\nPlasma: 6.8.4\nqsb: 6.12.1\n" +
          "Gráfica: Navi 48 [Radeon RX 9070/9070 XT/9070 GRE] (1002:7550, amdgpu)\nEntorno: XDG_SESSION_TYPE=wayland, ve la GPU en /dev/dri",
        cut: failing,
      };
    }
    if (cmd === "open_report") {
      opened = args;
      throw "no pude abrir tu navegador (xdg-open: exit status: 3); entrá a github.com/lobinuxsoft/nanduti/issues a mano";
    }
    if (cmd === "save_shader" && failing) throw `qsb no pudo compilar el shader: Buffer A: Shader baking failed: ${qsbError}`;
    return cmd in answers ? answers[cmd] : null;
  },
  { shouldMockEvents: true },
);

/** Elements whose box leaves the window sideways, or text cut by its own box. */
function problems(): string[] {
  const found: string[] = [];
  for (const font of ["600 21px Unbounded", "15px Figtree"])
    if (![...document.fonts].some((f) => f.status === "loaded" && font.includes(f.family.replace(/"/g, "")))) found.push(`${font} did not load`);
  const width = document.documentElement.clientWidth;
  // In a wide window the footer sits at the very bottom, with nothing empty under it.
  const footer = document.querySelector("footer")?.getBoundingClientRect();
  if (width > 760 && footer && Math.abs(footer.bottom - window.innerHeight) > 1)
    found.push(`footer ends at ${Math.round(footer.bottom)}px in a ${window.innerHeight}px window`);
  // The smallest window the app allows still has the header on one line.
  const header = document.querySelector("header")?.getBoundingClientRect();
  if (width >= 800 && header && header.height > 80) found.push(`the header takes ${Math.round(header.height)}px`);
  if (document.documentElement.scrollWidth > width + 1) found.push(`page ${document.documentElement.scrollWidth}px wide in ${width}px`);
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
    const r = el.getBoundingClientRect();
    // The canvas of the editor is a window over something bigger: what leaves it is cut there.
    if (el.closest(".graph-canvas") && !el.classList.contains("graph-canvas")) continue;
    if (r.width === 0 || getComputedStyle(el).visibility === "hidden") continue;
    if (r.right > width + 1) found.push(`${el.tagName.toLowerCase()}.${el.className} ends at ${Math.round(r.right)}px`);
    const scrolls = /(auto|scroll)/.test(getComputedStyle(el).overflowX);
    if (!scrolls && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === "hidden")
      found.push(`${el.tagName.toLowerCase()}.${el.className} cuts its text`);
  }
  // Each screen checkbox sits right before its own text, on the same line.
  for (const label of Array.from(document.querySelectorAll<HTMLElement>(".screens label"))) {
    const box = label.querySelector("input")?.getBoundingClientRect();
    const r = label.getBoundingClientRect();
    if (box && (box.left - r.left > 4 || r.width > 400)) found.push(`label "${label.textContent?.trim()}" is ${Math.round(r.width)}px wide, box at +${Math.round(box.left - r.left)}px`);
  }
  return [...new Set(found)].slice(0, 12);
}

/** Presses the button that reads exactly `text`. */
const press = (text: string, where = "button") =>
  (Array.from(document.querySelectorAll<HTMLElement>(where)).find((b) => b.textContent?.trim() === text))?.click();

const savedTab = params.get("tab") === "Mis shaders";
// The shaders that come with the app, the other side of Mis shaders.
const examplesTab = params.get("tab") === "Ejemplos";
// The node editor, with its search and its shortcuts open too.
const making = params.get("tab")?.startsWith("Crear un shader") ?? false;
void import("../../src/index.tsx");
// Loads the file the bookmark saves, as the user does; the mocked backend answers with `shader`.
const loadFile = () => {
  const input = document.querySelector<HTMLInputElement>('.steps input[type="file"]');
  if (!input) return;
  const files = new DataTransfer();
  files.items.add(new File(["{}"], "abcdef.shadertoy-wallpapers.json", { type: "application/json" }));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
// The Mis shaders case opens a saved shader from its card instead of importing one.
if (!savedTab && !examplesTab && !making) {
  setTimeout(() => press("Traer un shader", "header button"), 300);
  setTimeout(loadFile, 400);
}
// The ways of bringing a shader sit inside their own section.
const way = ["Pegar código", "Archivo", "Buscar (API)"].includes(params.get("tab") ?? "");
setTimeout(() => {
  if (params.get("tab") === "Reportar sin error") press("Acerca de");
  else if (examplesTab) press("Ejemplos", ".ways button");
  else if (making) press("Crear un shader", "header button");
  else if (params.get("tab")) press(params.get("tab") ?? "", way ? ".ways button" : "header button");
}, 600);
if (savedTab || examplesTab) setTimeout(() => document.querySelector<HTMLElement>(".list .card")?.click(), 900);
if (params.get("tab")?.endsWith("buscar")) setTimeout(() => press("Agregar nodo", ".graph-tools button"), 1200);
if (params.get("tab")?.endsWith("atajos")) setTimeout(() => press("Atajos", ".graph-tools button"), 1200);
if (failing) setTimeout(() => press("Guardar"), 900);
if (reporting) {
  setTimeout(() => press("Reportar un problema", failing ? "footer button" : ".about button"), 1100);
  setTimeout(() => press("Abrir GitHub", ".report button"), 1300);
}
setTimeout(() => {
  const found = problems();
  if (way && document.querySelector('.ways [aria-pressed="true"]')?.textContent !== params.get("tab"))
    found.push(`${params.get("tab")} did not open`);
  // In any window the main button is in sight without scrolling once a shader is chosen.
  const main = document.querySelector(".title .primary")?.getBoundingClientRect();
  if (window.innerWidth > 760 && !way && params.get("tab") !== "Acerca de" && (!main || main.bottom > window.innerHeight - 38))
    found.push(`the main button ends at ${Math.round(main?.bottom ?? -1)}px in ${window.innerHeight}px`);
  if (making) {
    const canvas = document.querySelector(".graph")?.getBoundingClientRect();
    if (!canvas || canvas.width < 300 || canvas.height < 250) found.push(`the canvas is ${Math.round(canvas?.width ?? 0)}x${Math.round(canvas?.height ?? 0)}`);
    else {
      // Everything over the canvas stays inside it, and the whole graph is in sight.
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(".graph-tools button, .graph-menu, .graph-help, .graph-canvas .node"))) {
        const r = el.getBoundingClientRect();
        if (r.left < canvas.left - 1 || r.right > canvas.right + 1 || r.top < canvas.top - 1 || r.bottom > canvas.bottom + 1)
          found.push(`${el.className || el.textContent} leaves the canvas`);
      }
      const tools = document.querySelector(".graph-tools")?.lastElementChild?.getBoundingClientRect();
      const first = Array.from(document.querySelectorAll(".node")).map((n) => n.getBoundingClientRect().top);
      if (tools && Math.min(...first) < tools.bottom) found.push("the toolbar covers a node");
    }
    if (params.get("tab")?.endsWith("buscar") && !document.querySelector(".graph-menu")) found.push("the search did not open");
    if (params.get("tab")?.endsWith("atajos") && !document.querySelector(".graph-help")) found.push("the shortcuts did not open");
    // Text that does not fit its row in a node would run under its value.
    for (const row of Array.from(document.querySelectorAll<HTMLElement>(".node .row"))) {
      const [name, value] = [row.querySelector("span"), row.querySelector(".values")];
      if (name && value && name.scrollWidth > name.clientWidth + 1) found.push(`"${name.textContent}" does not fit in its node`);
    }
  }
  if (!savedTab && !examplesTab && !making && document.querySelector(".details h2")?.textContent !== shader.name) found.push("the loaded file shows no shader");
  if (savedTab) {
    const title = document.querySelector(".details h2")?.textContent;
    if (title !== "Midvinternatt (xmasshaderjam)") found.push(`a saved shader's card shows no preview (title: ${title})`);
    if (!Array.from(document.querySelectorAll(".details button")).some((b) => b.textContent?.trim() === "Usar de fondo"))
      found.push("a saved shader's page has no Usar de fondo button");
  }
  if (examplesTab) {
    const cards = Array.from(document.querySelectorAll<HTMLElement>(".list .card"));
    const title = document.querySelector(".details h2")?.textContent;
    if (cards.length < 10 || title !== cards[0].querySelector("h3")?.textContent) found.push(`${cards.length} examples, and the first one shows ${title}`);
    if (!Array.from(document.querySelectorAll(".details button")).some((b) => b.textContent?.trim() === "Editar una copia")) found.push("an example made with nodes offers no copy to edit");
    for (const picture of Array.from(document.querySelectorAll<HTMLImageElement>(".list .thumb")))
      if (!picture.naturalWidth || picture.classList.contains("none")) found.push("an example has no picture");
  }
  if (params.get("tab") === "Error") {
    const text = document.querySelector("footer");
    if (!text?.textContent?.includes("argument 4")) found.push(`the save error is not in the footer: ${text?.textContent?.slice(0, 80)}`);
    else if (text.getBoundingClientRect().height < 60) found.push("the save error is squeezed into one line");
  }
  if (reporting) {
    const dialog = document.querySelector(".report");
    const text = dialog?.textContent ?? "";
    const r = dialog?.getBoundingClientRect();
    if (!dialog || !r) found.push("Reportar un problema opens nothing");
    else if (r.bottom > window.innerHeight + 1 || r.top < -1) found.push(`the report runs ${Math.round(r.top)}..${Math.round(r.bottom)} in ${window.innerHeight}px`);
    if (asked?.shader?.id !== shader.id) found.push(`the report is about ${asked?.shader?.id}`);
    if (JSON.stringify(asked).includes("mainImage")) found.push("the report carries the shader's code");
    if (failing !== text.includes("argument 4")) found.push(failing ? "the report lacks the error" : "the report has an error nobody saw");
    if (failing !== text.includes("llega solo el principio")) found.push("the report does not say right whether it is cut");
    if (!JSON.stringify(opened)?.includes("YaguareteOS 43")) found.push(`Abrir GitHub opened ${JSON.stringify(opened)}`);
    if (!text.includes("Los datos los podés copiar de acá")) found.push("no way out when no browser opens");
  }
  if (params.get("tab") === "Acerca de") {
    const about = document.querySelector(".about");
    const r = about?.getBoundingClientRect();
    if (!about) found.push("Acerca de opens nothing");
    else if (r && (r.bottom > window.innerHeight + 1 || r.top < -1)) found.push(`Acerca de runs ${Math.round(r.top)}..${Math.round(r.bottom)} in ${window.innerHeight}px`);
    if (about && !about.textContent?.includes("no es oficial de Shadertoy")) found.push("Acerca de does not say the app is not official");
    if (about && !/Ñandutí[^]*Inspirado en Shadertoy/.test(about.textContent ?? "")) found.push("Acerca de does not name the app and what inspired it");
    if (about && !about.textContent?.includes("0.1.0")) found.push("Acerca de shows no version");
  }
  if (document.body.textContent?.includes("Shadertoy Wallpapers")) found.push("the app's old name is still on screen");
  document.title = "DONE:" + JSON.stringify(found);
}, 1800);
