// Graphs for the tests: one per node with each of its choices, first alone and then with every
// input wired, all shown through the output.

import type { GraphNode, Sheet, Wire } from "../../src/graph/model.ts";
import { KINDS } from "../../src/graph/nodes.ts";
import { starterGraph } from "../../src/graph/starter.ts";

const PICTURE = "/media/a/fixturetexture.png";

/** One sheet that shows every output of a node, added up. */
function show(type: string, fields: GraphNode["fields"], wired: boolean, skip: string[] = []): Sheet {
  const kind = KINDS[type];
  const nodes: GraphNode[] = [
    { id: 1, type: "output", x: 0, y: 0 },
    { id: 2, type, x: 0, y: 0, fields },
    { id: 3, type: "uv", x: 0, y: 0 },
    { id: 4, type: "number", x: 0, y: 0, fields: { number: 0.6 } },
  ];
  const wires: Wire[] = [];
  if (wired)
    for (const input of kind.inputs) if (!skip.includes(input.key)) wires.push({ from: input.width === 1 ? [4, "out"] : [3, "uv"], to: [2, input.key] });
  let last: [number, string] | null = null;
  for (const output of kind.outputs) {
    if (!last) {
      last = [2, output.key];
      continue;
    }
    const id = nodes.length + 1;
    nodes.push({ id, type: "add", x: 0, y: 0 });
    wires.push({ from: last, to: [id, "a"] }, { from: [2, output.key], to: [id, "b"] });
    last = [id, "out"];
  }
  if (last) wires.push({ from: last, to: [1, "color"] });
  return { kind: "image", nodes: nodes.filter((n) => n.id <= 2 || wires.some((w) => w.from[0] === n.id)), wires };
}

export function* sampleSheets(): Generator<[string, Sheet]> {
  for (const [type, kind] of Object.entries(KINDS)) {
    if (type === "output") {
      yield ["output", { kind: "image", nodes: [{ id: 1, type: "output", x: 0, y: 0, pins: { color: [0.2, 0.4, 0.6] } }], wires: [] }];
      continue;
    }
    const base: GraphNode["fields"] = type === "texture" ? { image: PICTURE } : {};
    const choices = (kind.fields ?? []).filter((f) => f.options);
    let sets = [base];
    for (const field of choices) sets = sets.flatMap((set) => (field.options ?? []).map(([value]) => ({ ...set, [field.key]: value })));
    for (const set of sets) {
      const name = [type, ...choices.map((f) => String(set?.[f.key]))].join("-");
      yield [name, show(type, set, false)];
      // Simplex noise takes no tiling.
      if (kind.inputs.length) yield [`${name}-wired`, show(type, set, true, set?.basis === "simplex" ? ["tiling"] : [])];
    }
  }
}

/** The samples and the graph a new shader starts from. */
export function* every(): Generator<[string, Sheet]> {
  yield* sampleSheets();
  yield ["starter", starterGraph().passes[0]];
}
