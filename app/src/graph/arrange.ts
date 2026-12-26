// Ordenar: the nodes in columns that end at the output, counted from the end, so a node sits
// right before what it feeds. Adapted from Kóoch's (see ATTRIBUTION.md), which follows Godot's.

import { NODE_WIDTH, nodeHeight } from "./layout.ts";
import { moveNodes, nodeById } from "./model.ts";
import type { Sheet } from "./model.ts";
import { inputsOf } from "./nodes.ts";

const GAP_X = 56;
const GAP_Y = 26;

export function arrange(sheet: Sheet): Sheet {
  const feeds = new Map<number, [node: number, pin: number][]>();
  for (const { from, to } of sheet.wires) {
    const pin = inputsOf(nodeById(sheet, to[0])?.type ?? "").findIndex((i) => i.key === to[1]);
    feeds.set(from[0], [...(feeds.get(from[0]) ?? []), [to[0], pin]]);
  }
  // How far each node is from the end: one past the furthest of what it feeds.
  const ranks = new Map<number, number>();
  const rank = (id: number): number => {
    const known = ranks.get(id);
    if (known !== undefined) return known;
    const mine = Math.max(-1, ...(feeds.get(id) ?? []).map(([to]) => rank(to))) + 1;
    ranks.set(id, mine);
    return mine;
  };
  const columns: number[][] = [];
  for (const { id } of sheet.nodes) (columns[rank(id)] ??= []).push(id);

  // The output on top of its column; in the others, each node at the median of the places it
  // feeds, told apart by which pin, so wires cross little.
  const place = new Map<number, number>();
  columns.forEach((column, index) => {
    const at = (id: number) => {
      const places = (feeds.get(id) ?? []).map(([to, pin]) => (place.get(to) ?? 0) + (pin + 1) / (inputsOf(nodeById(sheet, to)?.type ?? "").length + 1));
      return places.sort((a, b) => a - b)[places.length >> 1] ?? 0;
    };
    const isOutput = (id: number) => nodeById(sheet, id)?.type === "output";
    column.sort(index === 0 ? (a, b) => Number(isOutput(b)) - Number(isOutput(a)) || a - b : (a, b) => at(a) - at(b) || a - b);
    column.forEach((id, row) => place.set(id, row));
  });

  const places = new Map<number, { x: number; y: number }>();
  columns.forEach((column, index) => {
    const heights = column.map((id) => nodeHeight(nodeById(sheet, id)?.type ?? "output"));
    let y = -(heights.reduce((sum, h) => sum + h, 0) + GAP_Y * (column.length - 1)) / 2;
    column.forEach((id, row) => {
      places.set(id, { x: (columns.length - 1 - index) * (NODE_WIDTH + GAP_X), y });
      y += heights[row] + GAP_Y;
    });
  });
  return moveNodes(sheet, places);
}
