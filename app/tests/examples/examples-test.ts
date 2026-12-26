// Draws each example that comes with the app with the app's own preview, and hands its picture to
// run_examples_test.py.

import { EXAMPLES } from "../../src/examples/index.ts";
import { Preview } from "../../src/preview";

const canvas = document.querySelector("canvas")!;
const asked = new URLSearchParams(location.search);
const only = asked.get("only");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The canvas as it is, big, to look at. The preview draws again right before each frame ends. */
const frame = () =>
  new Promise<string>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const copy = document.createElement("canvas");
    [copy.width, copy.height] = [640, 360];
    copy.getContext("2d")!.drawImage(canvas, 0, 0, 640, 360);
    resolve(copy.toDataURL("image/jpeg", 0.9));
  })));

declare const webkit: { messageHandlers: { said: { postMessage: (text: string) => void } } };
const tell = (what: object) => webkit.messageHandlers.said.postMessage(JSON.stringify(what));

async function main() {
  const preview = new Preview(canvas);
  for (const { shader } of EXAMPLES) {
    if (only && !only.split(",").includes(shader.name)) continue;
    const log = await preview.load(shader.program, () => Promise.reject(new Error("an example brings no pictures")));
    if (log) {
      tell({ id: shader.id, name: shader.name, log });
      continue;
    }
    await pause(Number(asked.get("wait") ?? 0));
    const first = await preview.picture();
    const shot = await frame();
    await pause(1200);
    const later = await preview.picture();
    tell({ id: shader.id, name: shader.name, log: null, missing: preview.missing, first, later, shot });
  }
  preview.dispose();
  tell({ done: true });
}

main().catch((e) => tell({ done: true, log: String(e) }));
