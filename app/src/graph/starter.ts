// What a new shader starts from: moving noise between two colours, so the preview shows something
// from the start and there is a small graph to look at and change.

import { arrange } from "./arrange.ts";
import { VERSION } from "./model.ts";
import type { Graph } from "./model.ts";

export function starterGraph(): Graph {
  const sheet = arrange({
    kind: "image",
    nodes: [
      { id: 1, type: "output", x: 0, y: 0 },
      { id: 2, type: "time", x: 0, y: 0 },
      { id: 3, type: "fractalNoise", x: 0, y: 0, fields: { basis: "simplex" }, pins: { scale: [1.5], distortion: [0.6] } },
      { id: 4, type: "smoothstep", x: 0, y: 0, pins: { low: [0.3], high: [0.8] } },
      { id: 5, type: "mix", x: 0, y: 0, pins: { a: [0.09, 0.067, 0.231], b: [1, 0.541, 0.388] } },
    ],
    wires: [
      { from: [2, "slow"], to: [3, "phase"] },
      { from: [3, "value"], to: [4, "value"] },
      { from: [4, "out"], to: [5, "t"] },
      { from: [5, "out"], to: [1, "color"] },
    ],
  });
  return { version: VERSION, passes: [sheet] };
}
