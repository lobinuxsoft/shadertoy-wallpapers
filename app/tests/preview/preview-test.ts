// Runs the app's WebGL preview on a fixture and reports a few pixels through document.title,
// for tests/preview/run_preview_test.py. Built with tests/preview/vite.config.ts.

import type { Program } from "../../src/api";
import { Preview } from "../../src/preview";

const params = new URLSearchParams(location.search);
const frames = Number(params.get("frames") ?? "60");
const program = JSON.parse(params.get("program") ?? "{}") as Program;
const mediaDir = params.get("media") ?? "";

const canvas = document.querySelector("canvas") as HTMLCanvasElement;
// Created first so the preview reuses it, and kept readable after each frame.
const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext;

const loadMedia = async (path: string) => {
  const name = path.split("/").pop() ?? "";
  const response = await fetch(`${mediaDir}/${name}`);
  return response.arrayBuffer();
};

const pixel = (fx: number, fy: number) => {
  const out = new Uint8Array(4);
  gl.readPixels(Math.floor(fx * canvas.width), Math.floor(fy * canvas.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return Array.from(out.slice(0, 3));
};

const run = async () => {
  const preview = new Preview(canvas);
  const error = await preview.load(program, loadMedia);
  if (error) {
    document.title = "DONE:" + JSON.stringify({ error });
    return;
  }
  let seen = 0;
  const tick = () => {
    seen++;
    if (seen < frames) {
      requestAnimationFrame(tick);
      return;
    }
    preview.stop();
    const probes: Record<string, number[]> = {};
    for (const [name, fx] of [["buffer", 0.12], ["texture", 0.37], ["ref", 0.87]] as const) {
      probes[`${name} top`] = pixel(fx, 0.9);
      probes[`${name} bottom`] = pixel(fx, 0.1);
    }
    for (let face = 0; face < 6; face++) {
      const fx = 0.5 + (face + 0.5) / 24;
      probes[`cube ${face} top`] = pixel(fx, 0.9);
      probes[`cube ${face} bottom`] = pixel(fx, 0.1);
      probes[`cube ${face} middle`] = pixel(fx, 0.5);
    }
    document.title = "DONE:" + JSON.stringify({ frames: seen, probes });
  };
  requestAnimationFrame(tick);
};

run().catch((e) => (document.title = "DONE:" + JSON.stringify({ error: String(e) })));
