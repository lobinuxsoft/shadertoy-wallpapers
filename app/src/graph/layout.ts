// Where things are inside a node. Every row has the same height, so the pins' places are known
// without measuring the page: wires, drops and Ordenar all work from here. The styles in
// styles.css (.node) use the same numbers, passed as CSS variables.

import type { GraphNode } from "./model.ts";
import { KINDS } from "./nodes.ts";

export const NODE_WIDTH = 224;
export const HEADER = 34;
export const ROW = 30;
/** Under the last row. */
export const FOOT = 6;

export interface Point {
  x: number;
  y: number;
}

/** Outputs first, then the node's settings, then its inputs. */
const rows = (type: string) => {
  const kind = KINDS[type];
  return { outputs: kind.outputs.length, fields: kind.fields?.length ?? 0, inputs: kind.inputs.length };
};

export function nodeHeight(type: string): number {
  const { outputs, fields, inputs } = rows(type);
  return HEADER + ROW * (outputs + fields + inputs) + FOOT;
}

/** A pin's middle, on the canvas. */
export function pinPoint(node: GraphNode, side: "in" | "out", key: string): Point {
  const kind = KINDS[node.type];
  const { outputs, fields } = rows(node.type);
  const row = side === "out" ? kind.outputs.findIndex((o) => o.key === key) : outputs + fields + kind.inputs.findIndex((i) => i.key === key);
  return { x: side === "out" ? node.x + NODE_WIDTH : node.x, y: node.y + HEADER + ROW * (row + 0.5) };
}

/** The box around some nodes, or null with none. */
export function bounds(nodes: readonly GraphNode[]) {
  if (nodes.length === 0) return null;
  const left = Math.min(...nodes.map((n) => n.x));
  const top = Math.min(...nodes.map((n) => n.y));
  const right = Math.max(...nodes.map((n) => n.x + NODE_WIDTH));
  const bottom = Math.max(...nodes.map((n) => n.y + nodeHeight(n.type)));
  return { left, top, right, bottom };
}
