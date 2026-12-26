// The shaders that come with the app. Each one is a folder here with `example.json` (its name and
// where it is listed), `thumb.jpg` and what it draws: the nodes of the editor in `graph.json`, or
// GLSL written by hand, one file per pass. The README says how to add one.

import type { BufferName, Input, Pass, Shader } from "../api";
import { generate } from "../graph/generate.ts";
import { parseGraph } from "../graph/model.ts";

/** What a channel reads: a buffer, the cubemap or volume drawn by a pass, or the keyboard. */
type Source = BufferName | "cube" | "volume" | "keyboard";
/** With the settings that are not the usual ones. */
type Channel = Source | ({ from: Source } & Partial<Pick<Input, "filter" | "wrap" | "vflip">>) | null;

export interface ExampleInfo {
  /** `local-` and 12 hex digits. It never changes: a saved copy goes by it. */
  id: string;
  name: string;
  author: string;
  description: string;
  /** The heading it is listed under. */
  group: string;
  /** Its place in the group: the lowest goes first. */
  order: number;
  /** What each pass written by hand reads, from iChannel0 on: `{ "image": ["A"] }`. */
  channels?: Record<string, Channel[]>;
}

export interface Example {
  group: string;
  order: number;
  shader: Shader;
  /** The address of its picture. */
  picture: string;
}

/** The files of the passes, in the order they are drawn. */
const PASSES: [file: string, pass: Pick<Pass, "kind" | "buffer">][] = [
  ["volume-a", { kind: "volume" }],
  ["buffer-a", { kind: "buffer", buffer: "A" }],
  ["buffer-b", { kind: "buffer", buffer: "B" }],
  ["buffer-c", { kind: "buffer", buffer: "C" }],
  ["buffer-d", { kind: "buffer", buffer: "D" }],
  ["cube-a", { kind: "cubemap" }],
  ["image", { kind: "image" }],
];

function input(channel: Channel, at: number): Input[] {
  if (channel === null) return [];
  const { from, ...own } = typeof channel === "string" ? { from: channel } : channel;
  const usual = { channel: at, filter: "linear", wrap: "clamp", vflip: true } as const;
  if (from === "keyboard") return [{ ...usual, kind: "keyboard", filter: "nearest", vflip: false, ...own }];
  if (from === "cube") return [{ ...usual, kind: "cubebuffer", vflip: false, ...own }];
  if (from === "volume") return [{ ...usual, kind: "volumebuffer", ...own, vflip: false }];
  return [{ ...usual, kind: "buffer", buffer: from, ...own }];
}

/** An example as a shader like any other. `code` holds its GLSL files, by name without `.glsl`. */
export function readExample(info: ExampleInfo, graph: unknown, code: Record<string, string>): Shader {
  const shader = { id: info.id, name: info.name, author: info.author, description: info.description, url: "", unsupported: null };
  if (graph) {
    const { code: written, inputs } = generate(parseGraph(graph).passes[0]);
    return { ...shader, program: { version: 1, passes: [{ kind: "image", code: written, inputs }] }, graph };
  }
  const passes = PASSES.filter(([file]) => file in code).map(([file, pass]) => ({
    ...pass,
    code: code[file],
    inputs: (info.channels?.[file] ?? []).flatMap(input),
  }));
  return { ...shader, program: { version: 1, common: code.common ?? "", passes } };
}
