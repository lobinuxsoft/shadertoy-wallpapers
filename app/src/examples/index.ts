import { readExample } from "./read.ts";
import type { Example, ExampleInfo } from "./read.ts";

const infos = import.meta.glob<ExampleInfo>("./*/example.json", { eager: true, import: "default" });
const graphs = import.meta.glob<unknown>("./*/graph.json", { eager: true, import: "default" });
const codes = import.meta.glob<string>("./*/*.glsl", { eager: true, query: "?raw", import: "default" });
const pictures = import.meta.glob<string>("./*/thumb.jpg", { eager: true, query: "?url", import: "default" });

/** The headings, in the order they are listed; one that is not here goes last. */
const GROUPS = ["Hechos con nodos", "Hechos con código", "Juegos"];
const place = (group: string) => (GROUPS.indexOf(group) + 1 || GROUPS.length + 1);

/** The shaders that come with the app, as they are listed. */
export const EXAMPLES: Example[] = Object.entries(infos)
  .map(([path, info]) => {
    const folder = path.slice(0, -"example.json".length);
    const code: Record<string, string> = {};
    for (const [file, text] of Object.entries(codes)) if (file.startsWith(folder)) code[file.slice(folder.length, -".glsl".length)] = text;
    return {
      group: info.group,
      order: info.order,
      shader: readExample(info, graphs[`${folder}graph.json`], code),
      picture: pictures[`${folder}thumb.jpg`] ?? "",
    };
  })
  .sort((a, b) => place(a.group) - place(b.group) || a.order - b.order);

export const EXAMPLE_GROUPS = [...new Set(EXAMPLES.map((e) => e.group))];
export const exampleOf = (id: string | undefined) => EXAMPLES.find((e) => e.shader.id === id);
