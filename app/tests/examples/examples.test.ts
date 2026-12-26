// The shaders that come with the app, read from their folders as the app does. With EXAMPLES_OUT
// set, each one is left there as the app would save it, for run.sh to compile.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readExample } from "../../src/examples/read.ts";
import type { ExampleInfo } from "../../src/examples/read.ts";
import { generate } from "../../src/graph/generate.ts";
import { parseGraph } from "../../src/graph/model.ts";

const ROOT = join(import.meta.dirname, "../../src/examples");
const read = (...path: string[]) => readFileSync(join(ROOT, ...path), "utf8");
const FILES = /^(example\.json|graph\.json|thumb\.jpg|(common|image|buffer-[a-d]|cube-a|volume-a)\.glsl)$/;

const examples = readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name: folder }) => {
    const files = readdirSync(join(ROOT, folder));
    const info = JSON.parse(read(folder, "example.json")) as ExampleInfo;
    const graph: unknown = files.includes("graph.json") ? JSON.parse(read(folder, "graph.json")) : undefined;
    const code = Object.fromEntries(files.filter((f) => f.endsWith(".glsl")).map((f) => [f.slice(0, -5), read(folder, f)]));
    return { folder, files, info, graph, code };
  });

for (const { folder, files, info, graph, code } of examples)
  test(folder, () => {
    assert.match(info.id, /^local-[0-9a-f]{12}$/);
    for (const key of ["name", "author", "description", "group"] as const) assert.ok(info[key]?.trim(), `it has no ${key}`);
    assert.equal(typeof info.order, "number");
    assert.deepEqual(files.filter((f) => !FILES.test(f)), [], "files the app does not read");
    assert.ok(existsSync(join(ROOT, folder, "thumb.jpg")), "it has no picture: THUMBS=1 app/tests/examples/run.sh makes it");

    const shader = readExample(info, graph, code);
    assert.equal(shader.program.passes.at(-1)?.kind, "image");
    if (graph) {
      assert.deepEqual(Object.keys(code), [], "it is either nodes or code");
      const { passes } = parseGraph(graph);
      assert.deepEqual(generate(passes[0]).problems, []);
      // Whatever the app would drop when opening it was written wrong.
      const plain = (value: unknown) => JSON.stringify(value).replace(/,"(fields|pins)":\{\}/g, "");
      assert.equal(plain(passes), plain((graph as { passes: unknown }).passes));
    } else {
      const passes = Object.keys(code).filter((file) => file !== "common");
      assert.deepEqual(Object.keys(info.channels ?? {}).filter((pass) => !passes.includes(pass)), [], "channels of a pass that is not there");
      const made = new Set(shader.program.passes.map((p) => p.buffer ?? p.kind));
      for (const input of shader.program.passes.flatMap((p) => p.inputs)) {
        const source = { buffer: input.buffer, cubebuffer: "cubemap", volumebuffer: "volume" }[input.kind as string];
        assert.ok(!source || made.has(source as never), `it reads ${source}, which no pass draws`);
      }
    }
    const out = process.env.EXAMPLES_OUT;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, `${folder}.json`), JSON.stringify(shader));
    }
  });

test("each example goes by its own id, and has its own place", () => {
  for (const key of [(i: ExampleInfo) => i.id, (i: ExampleInfo) => `${i.group} ${i.order}`]) {
    const all = examples.map((e) => key(e.info));
    assert.deepEqual(all.filter((k, i) => all.indexOf(k) !== i), []);
  }
});
