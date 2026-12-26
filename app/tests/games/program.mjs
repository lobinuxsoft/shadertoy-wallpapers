// Prints an example's folder (app/src/examples/<name>) as the program the preview draws.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const folder = process.argv[2];
const { channels } = JSON.parse(readFileSync(join(folder, "example.json"), "utf8"));
const code = (file) => (existsSync(join(folder, `${file}.glsl`)) ? readFileSync(join(folder, `${file}.glsl`), "utf8") : null);
const input = (value, channel) => {
  const { from, ...sampler } = typeof value === "string" ? { from: value } : value;
  const base = { channel, filter: "linear", wrap: "clamp", vflip: true, ...sampler };
  return from === "keyboard" ? { ...base, kind: "keyboard", filter: "nearest" } : { ...base, kind: "buffer", buffer: from };
};
const passes = [];
for (const file of ["buffer-a", "buffer-b", "buffer-c", "buffer-d", "image"]) {
  const text = code(file);
  if (text === null) continue;
  const inputs = (channels[file] ?? []).flatMap((value, channel) => (value ? [input(value, channel)] : []));
  passes.push({ ...(file === "image" ? { kind: "image" } : { kind: "buffer", buffer: file.slice(-1).toUpperCase() }), code: text, inputs });
}
process.stdout.write(JSON.stringify({ version: 1, common: code("common"), passes }));
