// Uses the editor as a person does, with real pointer and key events on the real app and only the
// backend mocked, and then draws every sample graph with the app's preview. Reports through
// document.title what went wrong. Built with tests/graph/vite.config.ts, run by run_editor_test.py.

import { mockIPC } from "@tauri-apps/api/mocks";
import type { CachedShader, Shader } from "../../src/api";
import { generate } from "../../src/graph/generate.ts";
import type { Sheet } from "../../src/graph/model.ts";
import { KINDS } from "../../src/graph/nodes.ts";
import { Preview } from "../../src/preview";
import { every } from "./samples.ts";

const failures: string[] = [];
const check = (ok: unknown, text: string) => {
  if (!ok) failures.push(text);
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Waits for something to be true, and says so if it never is. */
const until = async (what: string, ready: () => unknown, ms = 4000) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (ready()) return true;
    await sleep(20);
  }
  failures.push(`never happened: ${what}`);
  return false;
};

// ---- A backend that keeps what is saved, as the app's cache does ----
const saved = new Map<string, Shader>();
let applied: string | null = null;
const entry = ({ id, name, author, description, url, graph }: Shader): CachedShader => ({ id, name, author, description, url, scene: "", graph: !!graph });
let picture: ArrayBuffer;
const answers: Record<string, (args: any) => unknown> = {
  list_cached: () => [...saved.values()].map(entry),
  save_shader: ({ shader }) => {
    saved.set(shader.id, JSON.parse(JSON.stringify(shader)));
    return entry(shader);
  },
  cached_shader: ({ id }) => JSON.parse(JSON.stringify(saved.get(id))),
  delete_shader: ({ id }) => void saved.delete(id),
  apply_wallpaper: ({ id }) => void (applied = id),
  add_picture: () => "/local/test.png",
  media: () => picture,
  list_screens: () => [{ screen: 0, x: 0, y: 0, width: 1920, height: 1080, ours: false }],
  qsb_available: () => true,
  has_api_key: () => false,
  sync_plugin: () => "current",
  update_mode: () => "self",
  "plugin:app|version": () => "0.1.0",
};
mockIPC((cmd, args) => (cmd in answers ? answers[cmd](args) : null), { shouldMockEvents: true });

// ---- Hands ----
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);
const $$ = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const button = (text: string, where = "button") => $$(where).find((b) => b.textContent?.trim() === text);
const press = (text: string, where = "button") => {
  const found = button(text, where);
  check(found, `there is no «${text}» button`);
  found?.click();
};
const center = (el: Element | null | undefined) => {
  const r = el?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 0, y: 0 };
};
type Point = { x: number; y: number };
const pointer = (type: string, at: Point, init: PointerEventInit = {}, on?: Element | null) =>
  (on ?? document.elementFromPoint(at.x, at.y))?.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, button: type === "pointermove" ? -1 : 0, buttons: 1, isPrimary: true, ...init }),
  );
// Synthetic pointers cannot be captured; the events go to the canvas by hand instead.
Element.prototype.setPointerCapture = () => {};
const drag = async (from: Point, to: Point, init: PointerEventInit = {}, on?: Element | null) => {
  const canvas = $(".graph-canvas");
  pointer("pointerdown", from, init, on);
  for (const t of [0.3, 0.7, 1]) {
    pointer("pointermove", { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, init, on ?? canvas);
    await sleep(10);
  }
  pointer("pointerup", to, init, on ?? canvas);
  await sleep(20);
};
const key = (name: string, init: KeyboardEventInit = {}, on: Element | null = $(".graph-canvas")) =>
  on?.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
const type = (el: HTMLInputElement | null | undefined, text: string) => {
  if (!el) return check(false, `nowhere to type ${text}`);
  el.focus();
  el.value = text;
  el.dispatchEvent(new InputEvent("input", { bubbles: true }));
};
const nodes = (kind = "") => $$(kind ? `.node[data-type="${kind}"]` : ".node");
const pin = (node: Element | undefined, name: string) => node?.querySelector(`[data-pin="${name}"]`);
const wires = () => $$(".graph-wires:not(.over) path").length;
/** Adds a node from the search, as typing its name does. */
const add = async (kind: string) => {
  const before = nodes().length;
  press("Agregar nodo", ".graph-tools button");
  await until("the search opens", () => $(".graph-menu input"));
  type($<HTMLInputElement>(".graph-menu input"), KINDS[kind].title);
  key("Enter", {}, $(".graph-menu input"));
  await until(`${kind} is added`, () => nodes().length === before + 1);
  const node = nodes(kind).at(-1);
  check(node?.classList.contains("selected"), `a new ${kind} is not selected`);
  return node;
};
/** The colour in the middle of the app's preview. */
const seen = async () => {
  const canvas = $<HTMLCanvasElement>(".canvas canvas");
  const small = document.createElement("canvas");
  small.width = small.height = 1;
  return new Promise<number[]>((resolve) =>
    // After the preview's own frame callback, while what it drew is still there.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const at = small.getContext("2d", { willReadFrequently: true });
        if (!canvas || !at) return resolve([]);
        at.drawImage(canvas, canvas.width / 2, canvas.height / 2, 1, 1, 0, 0, 1, 1);
        resolve([...at.getImageData(0, 0, 1, 1).data].slice(0, 3));
      }),
    ),
  );
};
const shows = async (what: string, color: number[]) => {
  let got: number[] = [];
  const end = performance.now() + 4000;
  while (performance.now() < end) {
    got = await seen();
    if (got.length && got.every((v, i) => Math.abs(v - color[i]) <= 3)) return;
    await sleep(40);
  }
  failures.push(`${what}: the preview shows ${got}, not ${color}`);
};

async function useTheEditor() {
  await until("the app opens", () => button("Crear un shader", "header button"));
  press("Crear un shader", "header button");
  await until("a new shader starts with nodes", () => nodes().length > 3);
  await until("the preview has nothing to say", () => !$(".canvas .note"));
  check(wires() === nodes().length - 1, `the starter has ${wires()} wires for ${nodes().length} nodes`);
  const starting = nodes().length;

  // Everything out but the output, back with undo, and out again.
  key("a", { ctrlKey: true });
  key("Delete");
  await until("only the output is left", () => nodes().length === 1 && nodes("output").length === 1);
  await shows("an output with nothing", [0, 0, 0]);
  key("z", { ctrlKey: true });
  await until("undo brings them back", () => nodes().length === starting && wires() === starting - 1);
  key("Z", { ctrlKey: true, shiftKey: true });
  await until("redo takes them out", () => nodes().length === 1);

  // A colour, wired by dragging from pin to pin.
  const color = await add("color");
  await drag(center(color?.querySelector("h4")), { x: center(color?.querySelector("h4")).x - 300, y: center(color?.querySelector("h4")).y - 60 });
  const swatch = color?.querySelector<HTMLInputElement>(".swatch");
  if (swatch) {
    swatch.value = "#3366cc";
    swatch.dispatchEvent(new InputEvent("input", { bubbles: true }));
    swatch.dispatchEvent(new Event("change", { bubbles: true }));
  }
  await drag(center(pin(color, "out:rgb")), center(pin(nodes("output")[0], "in:color")));
  check(wires() === 1, `dragging from pin to pin leaves ${wires()} wires`);
  await shows("a colour into the output", [51, 102, 204]);

  // A wire let go on the background asks for a node and joins it.
  const from = center(pin(color, "out:rgb"));
  await drag(from, { x: from.x + 40, y: from.y + 220 });
  await until("letting a wire go opens the search", () => $(".graph-menu input"));
  type($<HTMLInputElement>(".graph-menu input"), "invertir");
  key("Enter", {}, $(".graph-menu input"));
  await until("the node comes with its wire", () => nodes("oneMinus").length === 1 && wires() === 2);
  await drag(center(pin(nodes("oneMinus")[0], "out:out")), center(pin(nodes("output")[0], "in:color")));
  check(wires() === 2, "an input takes one wire: the new one replaces the old");
  await shows("the colour inverted", [204, 153, 51]);

  // A number, dragged and typed, and one undo for the whole drag.
  const scale = await add("multiply");
  await drag(center(scale?.querySelector("h4")), { x: center(nodes("output")[0]).x + 330, y: center(nodes("output")[0]).y - 60 });
  await drag(center(pin(nodes("oneMinus")[0], "out:out")), center(pin(scale, "in:a")));
  await drag(center(pin(scale, "out:out")), center(pin(nodes("output")[0], "in:color")));
  const box = () => scale?.querySelector<HTMLInputElement>('.row.in:last-of-type input.number, .row.in input.number[aria-label="b"]');
  await drag(center(box()), { x: center(box()).x - 100, y: center(box()).y }, {}, box());
  check(box()?.value === "0.5", `dragging a number 100 px left takes 1 to ${box()?.value}`);
  await shows("half of it", [102, 77, 26]);
  key("z", { ctrlKey: true });
  await until("one undo takes the whole drag back", () => box()?.value === "1");
  type(box(), "0,25");
  key("Enter", {}, box());
  await until("a number is typed, with a comma too", () => box()?.value === "0.25");
  await shows("a quarter of it", [51, 38, 13]);

  // No circles.
  await drag(center(pin(scale, "out:out")), center(pin(nodes("oneMinus")[0], "in:value")));
  check($("footer")?.textContent?.includes("depende de sí mismo") || $("footer")?.textContent?.includes("dependa de sí mismo"), "a wire in a circle is not explained");
  check(wires() === 4 || wires() === 3, `after a refused wire there are ${wires()}`);

  // Copy, paste, and take a wire off by its input.
  const count = nodes().length;
  key("a", { ctrlKey: true });
  key("c", { ctrlKey: true });
  key("v", { ctrlKey: true });
  await until("paste adds the copies, without a second output", () => nodes().length === count * 2 - 1 && nodes("output").length === 1);
  key("z", { ctrlKey: true });
  await until("paste is one step", () => nodes().length === count);
  const plugged = wires();
  await drag(center(pin(nodes("output")[0], "in:color")), { x: center($(".graph-canvas")).x, y: $(".graph-canvas")!.getBoundingClientRect().bottom - 15 });
  await until("a wire comes off by its input", () => wires() === plugged - 1);
  check(!$(".graph-menu"), "taking a wire off opens no search");
  key("z", { ctrlKey: true });

  // An error is marked on its node, and the last good picture stays.
  const noise = await add("fractalNoise");
  await drag(center(noise?.querySelector("h4")), { x: center($(".graph-canvas")).x - 250, y: $(".graph-canvas")!.getBoundingClientRect().top + 90 });
  const basis = noise?.querySelector<HTMLSelectElement>("select");
  if (basis) {
    basis.value = "simplex";
    basis.dispatchEvent(new Event("change", { bubbles: true }));
  }
  type(noise?.querySelector<HTMLInputElement>('[aria-label="repetición x"]'), "4");
  key("Enter", {}, noise?.querySelector('[aria-label="repetición x"]') ?? null);
  check(!noise?.classList.contains("failed"), "a node that feeds nothing is marked");
  await drag(center(pin(noise, "out:value")), center(pin(nodes("output")[0], "in:color")));
  await until("the node with the problem is marked", () => noise?.classList.contains("failed") && $(".graph-error")?.textContent?.includes("Simplex"));
  await shows("with an error, what was there", [51, 38, 13]);
  key("z", { ctrlKey: true });
  await until("undo clears the error", () => !$(".graph-error") && !$(".node.failed"));

  // Saving: it wants an author, and then it is a shader like any other.
  press("Guardar");
  await until("the author is asked for", () => $("footer")?.textContent?.includes("Poné tu nombre como autor"));
  check(saved.size === 0, "saved without an author");
  type($<HTMLInputElement>('.naming input[placeholder="Sin nombre"]'), "Prueba del editor");
  type($<HTMLInputElement>('.naming input[placeholder="Tu nombre"]'), "Alguien");
  press("Guardar y usar de fondo");
  await until("it is saved and used", () => saved.size === 1 && applied === [...saved.keys()][0]);
  const shader = [...saved.values()][0];
  check(/^local-[0-9a-f]{12}$/.test(shader.id) && shader.name === "Prueba del editor" && shader.author === "Alguien", `saved as ${shader.id} ${shader.name} ${shader.author}`);
  check(shader.program.passes[0].code?.includes("mainImage") && shader.graph, "saved without its code or its nodes");
  await until("nothing is left to save", () => $(".title")?.textContent?.includes("Está en Mis shaders"));

  // Out to the collection and back in from its card, after starting another one.
  const [had, joined] = [nodes().length, wires()];
  press("Nuevo", ".graph-tools button");
  await until("a new one replaces a saved one without asking", () => nodes().length === starting && !$(".graph-ask"));
  await add("time");
  press("Mis shaders", "header button");
  await until("the card offers to edit it", () => button("Editar", ".card button"));
  press("Editar", ".card button");
  await until("dropping changes is asked first", () => $(".graph-ask"));
  check(nodes().length === starting + 1, "the changes went away before the answer");
  press("Sí, descartar");
  await until("the saved graph opens as it was", () => nodes().length === had && wires() === joined && !$(".graph-ask"));
  check($<HTMLInputElement>(".naming input")?.value === "Prueba del editor", "it opens without its name");
  await shows("the graph opened again", [51, 38, 13]);

  // Saving again writes over the same shader.
  const box2 = nodes("multiply")[0]?.querySelector<HTMLInputElement>('[aria-label="b"]');
  type(box2, "1");
  key("Enter", {}, box2);
  await shows("changed again", [204, 153, 51]);
  press("Guardar");
  await until("the change is saved", () => JSON.stringify([...saved.values()][0].graph).includes('"b"') === false);
  check(saved.size === 1, "saving again made another shader");

  // A picture of one's own.
  const texture = await add("texture");
  await drag(center(texture?.querySelector("h4")), { x: center($(".graph-canvas")).x - 250, y: $(".graph-canvas")!.getBoundingClientRect().top + 90 });
  await drag(center(pin(texture, "out:rgba")), center(pin(nodes("output")[0], "in:color")));
  await until("a texture without a picture says so", () => texture?.classList.contains("told"));
  const input = texture?.querySelector<HTMLInputElement>('input[type="file"]');
  if (input) {
    const files = new DataTransfer();
    files.items.add(new File(["x"], "mine.png", { type: "image/png" }));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  await until("the note goes away with a picture", () => texture && !texture.classList.contains("told"));
  await shows("the picture", [200, 100, 50]);
}

/** The shaders that come with the app: used as they are, edited as a copy. Leaves one more of each. */
async function useExamples() {
  const before = saved.size;
  press("Mis shaders", "header button");
  await until("Mis shaders opens on what was saved", () => $$(".list .card").length === before);
  press("Ejemplos", ".ways button");
  await until("the examples are listed", () => $$(".list .card").length >= 10);
  const name = $(".list .card h3")?.textContent ?? "";
  press("Usar de fondo", ".list .card button");
  await until("an example is saved and used", () => saved.size === before + 1 && applied === [...saved.keys()].at(-1));
  const example = [...saved.values()].at(-1);
  check(example?.name === name && example.graph, `it was saved as ${example?.name}`);
  press("Mis shaders", "header button");
  await until("Mis shaders now has it", () => $$(".list .card").length === before + 1 && button("Editar una copia", ".card button"));
  press("Editar una copia", ".card button");
  await until("what was being edited is asked about, or the copy opens", () => $(".graph-ask") || $<HTMLInputElement>(".naming input")?.value === `${name} (copia)`);
  if ($(".graph-ask")) press("Sí, descartar");
  await until("editing it opens a copy", () => $<HTMLInputElement>(".naming input")?.value === `${name} (copia)` && nodes().length > 10);
  check(!$(".graph-error"), "the copy has an error");
  press("Guardar");
  await until("the copy is another shader", () => saved.size === before + 2);
  check(example === [...saved.values()].at(-2), "the example changed");
}

/** What a graph draws, as the lowest, highest and mean value of each channel. */
async function drawSamples() {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;left:0;top:0;width:64px;height:36px;z-index:99";
  document.body.append(canvas);
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext;
  const preview = new Preview(canvas);
  const stats = async (sheet: Sheet) => {
    const { code, inputs } = generate(sheet);
    const log = await preview.load({ version: 1, passes: [{ kind: "image", code, inputs }] }, async () => picture);
    if (log) return log;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const [w, h] = [canvas.width, canvas.height];
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const red = Array.from({ length: w * h }, (_, i) => pixels[i * 4] / 255);
    return { low: Math.min(...red), high: Math.max(...red), mean: red.reduce((a, b) => a + b, 0) / red.length, pixels, w, h };
  };
  let drawn = 0;
  for (const [name, sheet] of every()) {
    const got = await stats(sheet);
    if (typeof got === "string") failures.push(`${name} does not compile: ${got}`);
    else drawn++;
  }
  // One output of one node, on its own.
  const alone = (type: string, output: string, extra: object = {}): Sheet => ({
    kind: "image",
    nodes: [
      { id: 1, type: "output", x: 0, y: 0 },
      { id: 2, type, x: 0, y: 0, ...extra },
    ],
    wires: [{ from: [2, output], to: [1, "color"] }],
  });
  const range = async (name: string, sheet: Sheet, low: [number, number], high: [number, number], mean: [number, number]) => {
    const got = await stats(sheet);
    if (typeof got === "string") return failures.push(`${name}: ${got}`);
    const inside = (v: number, [a, b]: [number, number]) => v >= a && v <= b;
    if (!inside(got.low, low) || !inside(got.high, high) || !inside(got.mean, mean))
      failures.push(`${name} goes from ${got.low.toFixed(2)} to ${got.high.toFixed(2)}, mean ${got.mean.toFixed(2)}`);
  };
  for (const basis of ["gradient", "simplex", "value"])
    for (const phase of [{}, { phase: [0.5] }])
      await range(`${basis} noise ${JSON.stringify(phase)}`, alone("fractalNoise", "value", { fields: { basis }, pins: { scale: [8], octaves: [1], ...phase } }), [0, 0.35], [0.65, 1], [0.4, 0.6]);
  await range("white noise", alone("whiteNoise", "out"), [0, 0.05], [0.95, 1], [0.42, 0.58]);
  await range("Voronoi's cells", alone("voronoi", "cell"), [0, 0.2], [0.8, 1], [0.3, 0.7]);
  await range("Voronoi's distance", alone("voronoi", "f1"), [0, 0.12], [0.6, 1], [0.25, 0.55]);
  await range("Voronoi's border", alone("voronoi", "edge"), [0, 0.03], [0.3, 1], [0.1, 0.4]);
  // A disc of radius 0.3 of the height, round on any screen.
  await range("a circle", alone("circle", "out"), [0, 0], [1, 1], [0.283 * (9 / 16) * 0.9, 0.283 * (9 / 16) * 1.1]);
  await range("a checkerboard", alone("checker", "out"), [0, 0], [1, 1], [0.4, 0.6]);
  const across = await stats(alone("uv", "u", { fields: { mode: "screen" } }));
  if (typeof across === "string") failures.push(across);
  else {
    const at = (x: number, y: number) => across.pixels[(y * across.w + x) * 4];
    check(at(0, 5) < 6 && at(across.w - 1, 5) > 249 && Math.abs(at(across.w / 2, 5) - 128) < 6, "UV from 0 to 1 does not cross the screen");
  }
  // The compiler's line numbers are the generator's.
  const { code } = generate(alone("circle", "out"));
  const broken = code.split("\n");
  const line = broken.findIndex((l) => l.includes("vec4 n2 ="));
  broken[line] = "    vec4 n2 = nothing;";
  const log = await preview.load({ version: 1, passes: [{ kind: "image", code: broken.join("\n"), inputs: [] }] }, async () => picture);
  check(log?.includes(`0:${line + 1}:`), `an error in line ${line + 1} is reported as ${log}`);
  preview.dispose();
  canvas.remove();
  return drawn;
}

const run = async () => {
  localStorage.clear();
  // A picture of one flat colour, for textures.
  const flat = document.createElement("canvas");
  flat.width = flat.height = 8;
  const paint = flat.getContext("2d");
  if (paint) {
    paint.fillStyle = "rgb(200, 100, 50)";
    paint.fillRect(0, 0, 8, 8);
  }
  picture = await (await new Promise<Blob>((resolve) => flat.toBlob((b) => resolve(b as Blob), "image/png"))).arrayBuffer();
  let drawn = 0;
  try {
    await import("../../src/index.tsx");
    await until("with nothing saved, the app opens on the examples and shows one", () => $$(".list .card").length >= 10 && $(".details h2")?.textContent === $(".list .card h3")?.textContent);
    await useTheEditor();
    await useExamples();
    drawn = await drawSamples();
  } catch (e) {
    failures.push(`${e instanceof Error ? `${e.message}\n${e.stack}` : e}`);
  }
  document.title = "DONE:" + JSON.stringify({ failures, drawn });
};
window.addEventListener("error", (e) => failures.push(`page error: ${e.message}`));
window.addEventListener("unhandledrejection", (e) => failures.push(`rejected: ${e.reason}`));
void run();
