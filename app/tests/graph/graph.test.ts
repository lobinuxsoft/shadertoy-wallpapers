// The editor's graph and the GLSL it becomes, without a window. Run by run.sh, which also hands
// the shaders written here to qsb.

import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { arrange } from "../../src/graph/arrange.ts";
import { blame, generate } from "../../src/graph/generate.ts";
import { HELPERS } from "../../src/graph/helpers.ts";
import { History } from "../../src/graph/history.ts";
import * as model from "../../src/graph/model.ts";
import type { Sheet } from "../../src/graph/model.ts";
import { CATEGORIES, float, KINDS } from "../../src/graph/nodes.ts";
import { starterGraph } from "../../src/graph/starter.ts";
import { every, sampleSheets } from "./samples.ts";

const sheetOf = (...nodes: [type: string, extra?: Partial<model.GraphNode>][]): Sheet => ({
  kind: "image",
  nodes: [{ id: 1, type: "output", x: 0, y: 0 }, ...nodes.map(([type, extra], i) => ({ id: i + 2, type, x: 0, y: 0, ...extra }))],
  wires: [],
});
const join = (sheet: Sheet, from: model.End, to: model.End) => {
  const next = model.connect(sheet, from, to);
  assert.ok(next, "the wire does not loop");
  return next;
};
const errors = (sheet: Sheet) => generate(sheet).problems.filter((p) => p.error);

test("every node says what it is, and its texts are in place", () => {
  for (const [type, kind] of Object.entries(KINDS)) {
    assert.ok(kind.title && kind.about.endsWith("."), type);
    assert.ok(type === "output" || CATEGORIES.some(([c]) => c === kind.category), `${type} is in no menu`);
    assert.equal(new Set(kind.inputs.map((i) => i.key)).size, kind.inputs.length, `${type} repeats an input`);
    assert.equal(new Set(kind.outputs.map((o) => o.key)).size, kind.outputs.length, `${type} repeats an output`);
    for (const pin of kind.inputs) {
      assert.ok(pin.about.endsWith("."), `${type}.${pin.key}`);
      assert.ok((pin.value === undefined) !== (pin.here === undefined), `${type}.${pin.key} reads one thing unwired`);
      if (pin.value) assert.equal(pin.value.length, pin.width || 1, `${type}.${pin.key}`);
    }
    for (const field of kind.fields ?? [])
      if (field.kind === "choice") assert.ok(field.options?.some(([v]) => v === field.value), `${type}.${field.key}`);
  }
});

test("a graph writes a mainImage with only what it uses", () => {
  const { code, problems } = generate(sheetOf(["voronoi"], ["texture"]));
  assert.deepEqual(problems, [], "a node that feeds nothing has no say");
  assert.match(code, /void mainImage\(out vec4 fragColor, in vec2 fragCoord\)/);
  assert.match(code, /vec4 color = vec4\(0\.0, 0\.0, 0\.0, 0\.0\);/);
  assert.doesNotMatch(code, /graph_/, "no helper nobody asked for");
});

test("a node read twice is written once, after what it reads", () => {
  let sheet = sheetOf(["time"], ["sine"], ["add"]);
  sheet = join(sheet, [2, "time"], [3, "value"]);
  sheet = join(sheet, [3, "out"], [4, "a"]);
  sheet = join(sheet, [3, "out"], [4, "b"]);
  sheet = join(sheet, [4, "out"], [1, "color"]);
  const { code } = generate(sheet);
  assert.equal(code.match(/sin\(vec4/g)?.length, 1);
  assert.match(code, /vec4 n4 = n3 \+ n3;/);
  assert.ok(code.indexOf("n2 =") < code.indexOf("n3 =") && code.indexOf("n3 =") < code.indexOf("n4 ="));
});

test("an unwired pin reads what is typed on it, or its own value", () => {
  let sheet = join(sheetOf(["multiply"]), [2, "out"], [1, "color"]);
  assert.match(generate(sheet).code, /vec4\(0\.0\) \* vec4\(1\.0\)/);
  sheet = model.setPin(sheet, 2, "b", [2.5]);
  assert.match(generate(sheet).code, /vec4\(0\.0\) \* vec4\(2\.5\)/);
  assert.deepEqual(model.setPin(sheet, 2, "b", [1]).nodes[1].pins, {}, "back at its own value it is not stored");
});

test("only what is wired costs: noise in 3D, its colour and Voronoi's border", () => {
  const noise = join(sheetOf(["time"], ["fractalNoise"]), [3, "value"], [1, "color"]);
  assert.doesNotMatch(generate(noise).code, /fractal3|graph_hash3|warp/);
  assert.match(generate(join(noise, [2, "time"], [3, "phase"])).code, /graph_gradient_fractal3\(/);
  assert.equal(generate(noise).code.match(/ graph_gradient_fractal\(/g)?.length, 2, "its definition and one call");
  assert.equal(generate(join(noise, [3, "color"], [1, "color"])).code.match(/[ (]graph_gradient_fractal\(/g)?.length, 4);
  const cells = sheetOf(["voronoi"]);
  assert.match(generate(join(cells, [2, "f1"], [1, "color"])).code, /, 0, false, /);
  assert.match(generate(join(cells, [2, "edge"], [1, "color"])).code, /, 0, true, /);
});

test("pictures share a channel, and a fifth one is an error on its own node", () => {
  const image = (n: number, wrap = "repeat") => ["texture", { fields: { image: `/local/${n}.png`, wrap } }] as [string, Partial<model.GraphNode>];
  let sheet = sheetOf(image(1), image(1), image(1, "clamp"), image(2), image(3), image(4), ["add"], ["add"], ["add"], ["add"], ["add"]);
  sheet = join(sheet, [2, "rgba"], [8, "a"]);
  for (let i = 0; i < 5; i++) {
    sheet = join(sheet, [3 + i, "rgba"], [8 + i, "b"]);
    sheet = join(sheet, [8 + i, "out"], i < 4 ? [9 + i, "a"] : [1, "color"]);
  }
  const { inputs, problems, code } = generate(sheet);
  assert.deepEqual(inputs.map((i) => [i.channel, i.media?.[0], i.wrap]), [
    [0, "/local/1.png", "repeat"],
    [1, "/local/1.png", "clamp"],
    [2, "/local/2.png", "repeat"],
    [3, "/local/3.png", "repeat"],
  ]);
  assert.deepEqual(problems.map((p) => [p.node, p.error]), [[7, true]]);
  assert.match(code, /graph_cover\(uv_screen, iResolution\.xy, iChannelResolution\[0\]\.xy\)/);
});

test("a texture without a picture only tells", () => {
  const { problems, inputs } = generate(join(sheetOf(["texture"]), [2, "rgba"], [1, "color"]));
  assert.deepEqual([problems.length, problems[0].node, problems[0].error, inputs.length], [1, 2, false, 0]);
});

test("what cannot be written names the node", () => {
  const noise = join(sheetOf(["fractalNoise", { fields: { basis: "simplex" }, pins: { tiling: [4, 4] } }]), [2, "value"], [1, "color"]);
  assert.deepEqual(errors(noise).map((p) => p.node), [2]);
  const order = join(sheetOf(["swizzle", { fields: { pattern: "xq" } }]), [2, "out"], [1, "color"]);
  assert.deepEqual(errors(order).map((p) => p.node), [2]);
});

test("a compiler's error goes to the node of that line", () => {
  const sheet = join(join(sheetOf(["time"], ["sine"]), [2, "time"], [3, "value"]), [3, "out"], [1, "color"]);
  const { code, lines } = generate(sheet);
  const line = code.split("\n").findIndex((l) => l.includes("n3 =")) + 1;
  assert.deepEqual(blame(`ERROR: 0:${line}: 'n3' : wrong\nERROR: 0:${line}: again\n`, lines), [{ node: 3, text: "'n3' : wrong", error: true }]);
  assert.deepEqual(blame("link failed\n", lines), [{ text: "link failed", error: true }]);
});

test("numbers read as floats", () => {
  assert.deepEqual([1, -2, 0.5, 1e-7, 1e21, NaN].map(float), ["1.0", "-2.0", "0.5", "1e-7", "1e+21", "0.0"]);
});

test("wires: one per input, and never in a circle", () => {
  const sheet = join(sheetOf(["add"], ["add"]), [2, "out"], [3, "a"]);
  assert.equal(model.connect(sheet, [3, "out"], [2, "a"]), null);
  assert.equal(model.connect(sheet, [2, "out"], [2, "a"]), null);
  const both = join(join(sheet, [2, "out"], [1, "color"]), [3, "out"], [1, "color"]);
  assert.deepEqual(both.wires.filter((w) => w.to[0] === 1).map((w) => w.from[0]), [3]);
});

test("removing takes the wires along and leaves the output", () => {
  const sheet = join(sheetOf(["time"]), [2, "time"], [1, "color"]);
  const left = model.removeNodes(sheet, [1, 2]);
  assert.deepEqual([left.nodes.map((n) => n.type), left.wires], [["output"], []]);
  assert.equal(model.removeNodes(sheet, [1]), sheet, "nothing changed");
});

test("copy and paste keeps values and the wires inside, with new ids", () => {
  let sheet = sheetOf(["time", { x: 10, y: 20 }], ["sine", { x: 110, y: 70 }], ["number", { fields: { number: 3 } }]);
  sheet = join(join(sheet, [2, "time"], [3, "value"]), [3, "out"], [1, "color"]);
  const clip = model.copy(sheet, [1, 2, 3]);
  assert.ok(clip);
  const [pasted, ids] = model.paste(sheet, clip, 500, 500);
  assert.deepEqual(ids, [5, 6]);
  assert.deepEqual(pasted.nodes.slice(-2).map((n) => [n.type, n.x, n.y]), [["time", 500, 500], ["sine", 600, 550]]);
  assert.deepEqual(pasted.wires.slice(-1), [{ from: [5, "time"], to: [6, "value"] }]);
  assert.equal(pasted.nodes.filter((n) => n.type === "output").length, 1);
  assert.equal(model.copy(sheet, [1]), null);
});

test("undo joins one drag into one step", () => {
  const history = new History(0);
  history.push(1);
  history.push(2, "drag");
  history.push(3, "drag");
  history.seal();
  history.push(4, "drag");
  assert.deepEqual([history.undo(), history.undo(), history.undo(), history.undo()], [3, 1, 0, 0]);
  assert.deepEqual([history.redo(), history.redo()], [1, 3]);
  history.push(9);
  assert.equal(history.canRedo, false);
});

test("a saved graph opens the same", () => {
  for (const [name, sheet] of every()) {
    const read = model.parseGraph(JSON.parse(JSON.stringify({ version: model.VERSION, passes: [sheet] })));
    assert.equal(generate(read.passes[0]).code, generate(sheet).code, name);
  }
});

test("a graph from a newer app or a broken file is refused, not opened half", () => {
  const good = starterGraph();
  const bend = (edit: (g: any) => void) => {
    const graph = structuredClone(good);
    edit(graph);
    return () => model.parseGraph(graph);
  };
  assert.throws(bend((g) => (g.version = 2)), /versión más nueva/);
  assert.throws(bend((g) => (g.passes[0].nodes[1].type = "warpDrive")), /versión más nueva/);
  assert.throws(bend((g) => (g.passes[0].nodes[1].type = "constructor")), /versión más nueva/);
  assert.throws(bend((g) => g.passes.unshift({ kind: "buffer", buffer: "A", nodes: [], wires: [] })), /versión más nueva/);
  assert.throws(bend((g) => (g.passes[0].nodes[1].id = 1)), /dañado/);
  assert.throws(bend((g) => (g.passes[0].nodes[1].x = null)), /dañado/);
  assert.throws(bend((g) => g.passes[0].nodes.shift()), /dañado/);
  for (const junk of [null, 3, "x", [], {}, { version: 1 }, { version: 1, passes: [] }]) assert.throws(() => model.parseGraph(junk), /dañado/);
  const odd = structuredClone(good) as any;
  odd.passes[0].wires.push({ from: [99, "out"], to: [1, "color"] }, { from: [2, "nope"], to: [1, "color"] }, { from: [5, "out"], to: [4, "low"] });
  odd.passes[0].nodes[2].pins = { scale: ["1); discard; //"], octaves: [Infinity], phase: [1, 2] };
  odd.passes[0].nodes[2].fields = { basis: 4 };
  const read = model.parseGraph(odd);
  assert.equal(read.passes[0].wires.length, good.passes[0].wires.length, "wires to nowhere or in a circle are dropped");
  assert.deepEqual([read.passes[0].nodes[2].pins, read.passes[0].nodes[2].fields], [{}, {}]);
});

test("ids the app's cache accepts", () => {
  assert.match(model.newShaderId(), /^local-[0-9a-f]{12}$/);
});

test("arrange puts every node after what it reads, without overlaps", () => {
  for (const [name, sheet] of every()) {
    const placed = arrange(sheet);
    for (const { from, to } of placed.wires) {
      const [a, b] = [model.nodeById(placed, from[0]), model.nodeById(placed, to[0])];
      assert.ok(a && b && a.x < b.x, name);
    }
    assert.equal(new Set(placed.nodes.map((n) => `${n.x},${n.y}`)).size, placed.nodes.length, name);
  }
});

test("the samples reach every node, every choice and every helper", () => {
  const sheets = [...sampleSheets()];
  const nodes = sheets.flatMap(([, sheet]) => sheet.nodes);
  for (const [type, kind] of Object.entries(KINDS)) {
    assert.ok(nodes.some((n) => n.type === type), `no sample has ${type}`);
    for (const field of kind.fields ?? [])
      for (const [value] of field.options ?? [])
        assert.ok(nodes.some((n) => n.type === type && (n.fields?.[field.key] ?? field.value) === value), `no sample has ${type} ${value}`);
  }
  const all = sheets.map(([, sheet]) => generate(sheet).code).join("\n");
  for (const [name, helper] of Object.entries(HELPERS)) assert.ok(all.includes(helper.code), `no sample uses ${name}`);
  for (const [name, sheet] of sheets) assert.deepEqual(errors(sheet), [], name);
});

// What qsb, the preview and the driver compile next.
const out = process.env.GRAPH_OUT;
if (out) {
  mkdirSync(out, { recursive: true });
  for (const [name, sheet] of every()) {
    const { code, inputs } = generate(sheet);
    writeFileSync(`${out}/${name}.frag`, code);
    writeFileSync(`${out}/${name}.json`, JSON.stringify({ version: 1, passes: [{ kind: "image", code, inputs }] }));
  }
}
