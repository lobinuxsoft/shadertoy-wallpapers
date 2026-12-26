// Sheet -> the GLSL of a Shadertoy image pass (`mainImage`) and the pictures it reads, so a graph
// goes down the same road as any other shader: preview, qsb and wallpaper. One variable per node,
// in the order they depend on each other. Adapted from Kóoch's generator (see ATTRIBUTION.md).

import type { Input } from "../api.ts";
import { helperCode } from "./helpers.ts";
import type { FieldValue, GraphNode, Sheet } from "./model.ts";
import { nodeById, wireInto } from "./model.ts";
import { float, inputsOf, KINDS, NodeError } from "./nodes.ts";

export interface Problem {
  /** The node it is about; none when it is about the whole shader. */
  node?: number;
  text: string;
  /** An error stops the shader; a notice only tells. */
  error: boolean;
}

export interface Generated {
  code: string;
  inputs: Input[];
  problems: Problem[];
  /** Which node each line of `code` was written for, by line number from 1. */
  lines: Map<number, number>;
}

/** Shadertoy's channels: iChannel0 to iChannel3. */
const CHANNELS = 4;

/** What a pin holds as a vec4: one number fills it, two or three leave the rest at zero. */
const literal = (value: number[]) =>
  value.length === 1 ? `vec4(${float(value[0])})` : `vec4(${[...value, 0, 0, 0].slice(0, 4).map(float).join(", ")})`;

export function generate(sheet: Sheet): Generated {
  const problems: Problem[] = [];
  const pictures: { path: string; wrap: string }[] = [];
  const helpers = new Set<string>();
  const names = new Map<number, string>();
  const body: { text: string; node: number }[] = [];
  const writing = new Set<number>();
  let locals = 0;

  /** The variable that holds a node's value, writing first whatever it depends on. */
  const emit = (node: GraphNode): string => {
    const known = names.get(node.id);
    if (known) return known;
    if (writing.has(node.id)) throw new NodeError("Los cables dan la vuelta y vuelven a este nodo.");
    writing.add(node.id);
    const kind = KINDS[node.type];
    const line = (text: string) => body.push({ text: `    ${text}`, node: node.id });
    const read = new Map<string, string>();
    const input = (key: string): string => {
      const ready = read.get(key);
      if (ready) return ready;
      const pin = inputsOf(node.type).find((i) => i.key === key);
      if (!pin) throw new Error(`${node.type} has no input ${key}`);
      const wire = wireInto(sheet, node.id, key);
      const source = wire && nodeById(sheet, wire.from[0]);
      let value: string;
      if (wire && source) {
        const output = KINDS[source.type].outputs.find((o) => o.key === wire.from[1]);
        if (!output) throw new Error(`${source.type} has no output ${wire.from[1]}`);
        value = output.read(emit(source));
      } else if (pin.here) {
        value = `vec4(uv_${pin.here}, 0.0, 0.0)`;
      } else {
        value = literal(node.pins?.[key] ?? pin.value ?? [0]);
      }
      read.set(key, value);
      return value;
    };
    try {
      // Inputs first, so a problem upstream shows on its own node and lines come out in order.
      for (const pin of kind.inputs) if (wireInto(sheet, node.id, pin.key)) input(pin.key);
      const value = kind.write({
        in: input,
        given: (key) => !!wireInto(sheet, node.id, key) || node.pins?.[key] !== undefined,
        used: (key) => sheet.wires.some((w) => w.from[0] === node.id && w.from[1] === key),
        field: <T extends FieldValue>(key: string) => {
          const field = kind.fields?.find((f) => f.key === key);
          const set = node.fields?.[key];
          // A choice nobody offers (a file edited by hand) reads as the first one.
          const valid = set !== undefined && (field?.kind !== "choice" || field.options?.some(([v]) => v === set));
          return (valid ? set : field?.value) as T;
        },
        local: (expression, type = "vec4") => {
          const name = `l${locals++}`;
          line(`${type} ${name} = ${expression};`);
          return name;
        },
        helper: (name) => helpers.add(name),
        channel: (path, wrap) => {
          const at = pictures.findIndex((p) => p.path === path && p.wrap === wrap);
          if (at >= 0) return at;
          if (pictures.length === CHANNELS) return null;
          return pictures.push({ path, wrap }) - 1;
        },
        notice: (text) => problems.push({ node: node.id, text, error: false }),
      });
      const name = node.type === "output" ? "color" : `n${node.id}`;
      line(`${kind.type ?? "vec4"} ${name} = ${value};`);
      names.set(node.id, name);
      return name;
    } catch (e) {
      if (!(e instanceof NodeError)) throw e;
      problems.push({ node: node.id, text: e.message, error: true });
      // The rest is still written, so every node with a problem shows at once.
      const name = `n${node.id}`;
      line(kind.type ? `${kind.type} ${name};` : `vec4 ${name} = vec4(0.0);`);
      names.set(node.id, name);
      return name;
    } finally {
      writing.delete(node.id);
    }
  };

  const output = sheet.nodes.find((n) => n.type === "output");
  if (!output) return { code: "", inputs: [], problems: [{ text: "Falta el nodo de salida.", error: true }], lines: new Map() };
  emit(output);

  const text = body.map((l) => l.text).join("\n");
  const code: string[] = ["// Hecho con el editor de nodos de Ñandutí. Se cambia ahí: guardar el grafo escribe esto de nuevo.", ""];
  if (helpers.size) code.push(...helperCode(helpers).split("\n"), "");
  code.push("void mainImage(out vec4 fragColor, in vec2 fragCoord) {");
  if (text.includes("uv_square")) code.push("    vec2 uv_square = (fragCoord - 0.5 * iResolution.xy) / iResolution.y + 0.5;");
  if (text.includes("uv_screen")) code.push("    vec2 uv_screen = fragCoord / iResolution.xy;");
  const lines = new Map<number, number>();
  for (const { text, node } of body) {
    code.push(text);
    lines.set(code.length, node);
  }
  code.push("    fragColor = vec4(color.rgb, 1.0);", "}", "");

  return {
    code: code.join("\n"),
    inputs: pictures.map(({ path, wrap }, channel) => ({
      channel,
      kind: "texture",
      media: [path],
      filter: "mipmap",
      wrap: wrap === "clamp" ? "clamp" : "repeat",
      vflip: true,
    })),
    problems,
    lines,
  };
}

/** The nodes a compiler's log complains about, by the line numbers in it ("ERROR: 0:12: …"). */
export function blame(log: string, lines: ReadonlyMap<number, number>): Problem[] {
  const found = new Map<number, string>();
  for (const line of log.split("\n")) {
    const [, number, text] = /^\s*(?:ERROR|WARNING):\s*\d+:(\d+):\s*(.*)$/.exec(line) ?? [];
    const node = lines.get(Number(number));
    if (node !== undefined && !found.has(node)) found.set(node, text);
  }
  if (found.size === 0) return [{ text: log.trim(), error: true }];
  return [...found].map(([node, text]) => ({ node, text, error: true }));
}
