// The graph of a shader made with nodes: what is saved next to the shader, and the edits the
// editor makes to it. Every edit returns a new sheet and leaves the old one alone, so undo only
// has to keep the old ones. Adapted from Kóoch's shader graph (see ATTRIBUTION.md).
//
// The file has one sheet per pass, like the shader itself (api.ts's Program). Today there is only
// Image; buffers will be more sheets in the same list, so graphs saved now keep opening.

import { inputsOf, KINDS } from "./nodes.ts";

export const VERSION = 1;

export type FieldValue = number | string | number[];

export interface GraphNode {
  /** Unique in its sheet, and never given to another node while this one is there. */
  id: number;
  /** A key of KINDS. */
  type: string;
  x: number;
  y: number;
  /** The node's own settings; one left at its default is not stored. */
  fields?: Record<string, FieldValue>;
  /** Values typed on input pins, by pin key. A wired pin keeps its value and ignores it. */
  pins?: Record<string, number[]>;
}

/** An end of a wire: a node and the key of one of its pins. */
export type End = [node: number, pin: string];

export interface Wire {
  from: End;
  to: End;
}

export interface Sheet {
  kind: "image";
  nodes: GraphNode[];
  wires: Wire[];
}

export interface Graph {
  version: number;
  passes: Sheet[];
}

/** Nodes and the wires between them, placed relative to their top-left corner. */
export interface Clip {
  nodes: GraphNode[];
  wires: Wire[];
}

export const sameEnd = (a: End, b: End) => a[0] === b[0] && a[1] === b[1];

export const nodeById = (sheet: Sheet, id: number) => sheet.nodes.find((n) => n.id === id);

/** The wire that feeds an input pin, if any. An input takes one; an output feeds many. */
export const wireInto = (sheet: Sheet, node: number, pin: string) => sheet.wires.find((w) => sameEnd(w.to, [node, pin]));

const freeId = (sheet: Sheet) => sheet.nodes.reduce((top, n) => Math.max(top, n.id), 0) + 1;

export function addNode(sheet: Sheet, type: string, x: number, y: number): [Sheet, number] {
  const id = freeId(sheet);
  return [{ ...sheet, nodes: [...sheet.nodes, { id, type, x: Math.round(x), y: Math.round(y) }] }, id];
}

/** Takes nodes out with their wires. The output stays: a sheet always has one. */
export function removeNodes(sheet: Sheet, ids: readonly number[]): Sheet {
  const gone = new Set(sheet.nodes.filter((n) => ids.includes(n.id) && n.type !== "output").map((n) => n.id));
  if (gone.size === 0) return sheet;
  return {
    ...sheet,
    nodes: sheet.nodes.filter((n) => !gone.has(n.id)),
    wires: sheet.wires.filter((w) => !gone.has(w.from[0]) && !gone.has(w.to[0])),
  };
}

/** Whether `target` is `node` or something `node` depends on. */
function reads(sheet: Sheet, node: number, target: number, seen = new Set<number>()): boolean {
  if (node === target) return true;
  if (seen.has(node)) return false;
  seen.add(node);
  return sheet.wires.some((w) => w.to[0] === node && reads(sheet, w.from[0], target, seen));
}

/** A wire here would make a node depend on itself, which no shader can compute. */
export const wouldLoop = (sheet: Sheet, from: number, to: number) => reads(sheet, from, to);

/** Joins an output to an input, in place of what fed that input. Null when it would loop. */
export function connect(sheet: Sheet, from: End, to: End): Sheet | null {
  if (wouldLoop(sheet, from[0], to[0])) return null;
  return { ...sheet, wires: [...sheet.wires.filter((w) => !sameEnd(w.to, to)), { from, to }] };
}

export const disconnect = (sheet: Sheet, to: End): Sheet => ({ ...sheet, wires: sheet.wires.filter((w) => !sameEnd(w.to, to)) });

const change = (sheet: Sheet, id: number, edit: (node: GraphNode) => GraphNode): Sheet => ({
  ...sheet,
  nodes: sheet.nodes.map((n) => (n.id === id ? edit(n) : n)),
});

export const moveNodes = (sheet: Sheet, places: ReadonlyMap<number, { x: number; y: number }>): Sheet => ({
  ...sheet,
  nodes: sheet.nodes.map((n) => {
    const to = places.get(n.id);
    return to ? { ...n, x: Math.round(to.x), y: Math.round(to.y) } : n;
  }),
});

const same = (a: FieldValue | undefined, b: FieldValue | undefined) => JSON.stringify(a) === JSON.stringify(b);

export function setPin(sheet: Sheet, id: number, pin: string, value: number[]): Sheet {
  return change(sheet, id, (node) => {
    const { [pin]: _, ...rest } = node.pins ?? {};
    const initial = inputsOf(node.type).find((i) => i.key === pin)?.value;
    return { ...node, pins: same(initial, value) ? rest : { ...rest, [pin]: value } };
  });
}

export function setField(sheet: Sheet, id: number, field: string, value: FieldValue): Sheet {
  return change(sheet, id, (node) => {
    const { [field]: _, ...rest } = node.fields ?? {};
    const initial = KINDS[node.type]?.fields?.find((f) => f.key === field)?.value;
    return { ...node, fields: same(initial, value) ? rest : { ...rest, [field]: value } };
  });
}

/** The chosen nodes and the wires between them, or null with nothing to copy. The output stays. */
export function copy(sheet: Sheet, ids: readonly number[]): Clip | null {
  const nodes = sheet.nodes.filter((n) => ids.includes(n.id) && n.type !== "output");
  if (nodes.length === 0) return null;
  const left = Math.min(...nodes.map((n) => n.x));
  const top = Math.min(...nodes.map((n) => n.y));
  const inside = (id: number) => nodes.some((n) => n.id === id);
  return {
    nodes: nodes.map((n) => ({ ...n, x: n.x - left, y: n.y - top })),
    wires: sheet.wires.filter((w) => inside(w.from[0]) && inside(w.to[0])),
  };
}

/** Places a clip with its corner at (x, y). Returns the ids of the new nodes too. */
export function paste(sheet: Sheet, clip: Clip, x: number, y: number): [Sheet, number[]] {
  const first = freeId(sheet);
  const ids = new Map(clip.nodes.map((n, i) => [n.id, first + i]));
  const end = ([node, pin]: End): End => [ids.get(node) ?? node, pin];
  return [
    {
      ...sheet,
      nodes: [
        ...sheet.nodes,
        ...clip.nodes.map((n) => ({ ...n, id: ids.get(n.id) ?? n.id, x: Math.round(n.x + x), y: Math.round(n.y + y) })),
      ],
      wires: [...sheet.wires, ...clip.wires.map((w) => ({ from: end(w.from), to: end(w.to) }))],
    },
    [...ids.values()],
  ];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumbers = (value: unknown): value is number[] => Array.isArray(value) && value.every((v) => Number.isFinite(v));
const isEnd = (value: unknown): value is End =>
  Array.isArray(value) && value.length === 2 && typeof value[0] === "number" && typeof value[1] === "string";

/**
 * A graph from a file, checked: what the editor and the generator get is always well formed.
 * Throws when it was made by a newer version of the app, instead of opening it with parts missing.
 */
export function parseGraph(value: unknown): Graph {
  const broken = () => new Error("el grafo guardado está dañado");
  const newer = () => new Error("este grafo se hizo con una versión más nueva de la app: actualizala para abrirlo");
  if (!isObject(value) || typeof value.version !== "number" || !Array.isArray(value.passes)) throw broken();
  if (value.version > VERSION) throw newer();
  const passes = value.passes.map((pass: unknown): Sheet => {
    if (!isObject(pass) || !Array.isArray(pass.nodes) || !Array.isArray(pass.wires)) throw broken();
    if (pass.kind !== "image") throw newer();
    const seen = new Set<number>();
    const nodes = pass.nodes.map((node: unknown): GraphNode => {
      if (!isObject(node) || typeof node.id !== "number" || seen.has(node.id) || typeof node.type !== "string") throw broken();
      if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) throw broken();
      if (!Object.hasOwn(KINDS, node.type)) throw newer();
      seen.add(node.id);
      const fields = isObject(node.fields) ? node.fields : {};
      const pins = isObject(node.pins) ? node.pins : {};
      const kind = KINDS[node.type];
      return {
        id: node.id,
        type: node.type,
        x: node.x as number,
        y: node.y as number,
        fields: Object.fromEntries(
          (kind.fields ?? []).flatMap((f): [string, FieldValue][] => {
            const got = fields[f.key];
            const fits = typeof f.value === "number" ? Number.isFinite(got) : typeof f.value === "string" ? typeof got === "string" : isNumbers(got) && got.length === f.value.length;
            return fits ? [[f.key, got as FieldValue]] : [];
          }),
        ),
        pins: Object.fromEntries(
          inputsOf(node.type).flatMap((i): [string, number[]][] => {
            const got = pins[i.key];
            return i.value && isNumbers(got) && got.length === i.value.length ? [[i.key, got]] : [];
          }),
        ),
      };
    });
    if (nodes.filter((n) => n.type === "output").length !== 1) throw broken();
    // Joined one by one: a wire to nowhere is dropped, a second one into a pin replaces the first.
    let sheet: Sheet = { kind: "image", nodes, wires: [] };
    for (const wire of pass.wires as unknown[]) {
      if (!isObject(wire) || !isEnd(wire.from) || !isEnd(wire.to)) throw broken();
      const [from, to] = [wire.from, wire.to];
      const output = nodeById(sheet, from[0]);
      const input = nodeById(sheet, to[0]);
      if (!output || !input) continue;
      if (!KINDS[output.type].outputs.some((o) => o.key === from[1]) || !inputsOf(input.type).some((i) => i.key === to[1])) continue;
      sheet = connect(sheet, from, to) ?? sheet;
    }
    return sheet;
  });
  if (passes.length !== 1) throw broken();
  return { version: VERSION, passes };
}

/** `local-` and 12 hex digits: an id the app keeps for shaders that are not from Shadertoy. */
export function newShaderId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `local-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
