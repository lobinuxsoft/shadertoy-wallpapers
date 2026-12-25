// SPDX-License-Identifier: GPL-3.0-or-later
//
// Joins the passes in docs/shaders/src/<name>/ into docs/shaders/<name>.json, the same shape as
// Shadertoy's Export file: the app imports it and the page's own player reads it.
// Run it after editing a shader: node docs/build-shaders.mjs

import { existsSync, readFileSync, writeFileSync } from "node:fs";

const AUTHOR = "Shadertoy Wallpapers";
const NAMES = {
  olas: ["Olas al atardecer", "Los colores del ícono de la app, en movimiento. Una sola pasada."],
  tinta: ["Tinta viva", "Tinta arrastrada por remolinos: Buffer A se lee a sí mismo en cada cuadro."],
  aurora: ["Aurora sobre la laguna", "Cortinas de luz sobre la sierra y su reflejo en el agua. Una sola pasada."],
  planeta: ["Planeta con anillos", "Una esfera y un disco que se hacen sombra. Una sola pasada."],
  reflejo: ["Reflejo", "Cualquier imagen tuya, con el agua a sus pies. Lee la imagen en iChannel0."],
};
const BUFFER_A = 257;
const here = new URL("./shaders/", import.meta.url);

for (const [name, [title, description]] of Object.entries(NAMES)) {
  const read = (file) => {
    const url = new URL(`src/${name}/${file}.glsl`, here);
    return existsSync(url) ? readFileSync(url, "utf8") : null;
  };
  const sampler = { filter: "linear", wrap: "clamp", vflip: "true", srgb: "false", internal: "byte" };
  const fromA = [{ id: BUFFER_A, src: "/media/previz/buffer00.png", ctype: "buffer", channel: 0, sampler, published: 1 }];
  const common = read("common");
  const bufferA = read("bufferA");
  const renderpass = [
    { inputs: bufferA ? fromA : [], outputs: [{ id: 37, channel: 0 }], code: read("image"), name: "Image", description: "", type: "image" },
  ];
  if (bufferA) renderpass.push({ inputs: fromA, outputs: [{ id: BUFFER_A, channel: 0 }], code: bufferA, name: "Buffer A", description: "", type: "buffer" });
  if (common) renderpass.push({ inputs: [], outputs: [], code: common, name: "Common", description: "", type: "common" });
  const info = { id: "", name: title, username: AUTHOR, description, tags: [] };
  writeFileSync(new URL(`${name}.json`, here), JSON.stringify({ ver: "0.1", info, renderpass }, null, 1) + "\n");
}
