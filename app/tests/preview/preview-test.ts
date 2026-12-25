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

/** Whether this WebKitGTK can play the fixture video at all (headless setups often cannot). */
const canPlayVideo = async () => {
  const video = document.createElement("video");
  video.muted = true;
  video.src = `${mediaDir}/fixturevideo.webm`;
  return new Promise<boolean>((resolve) => {
    video.addEventListener("loadeddata", () => resolve(true), { once: true });
    video.addEventListener("error", () => resolve(false), { once: true });
    setTimeout(() => resolve(false), 5000);
  });
};

const run = async () => {
  const preview = new Preview(canvas);
  const error = await preview.load(program, loadMedia);
  if (error) {
    document.title = "DONE:" + JSON.stringify({ error });
    return;
  }
  let seen = 0;
  const tick = async () => {
    seen++;
    if (seen < frames) {
      requestAnimationFrame(() => void tick());
      return;
    }
    preview.stop();
    const probes: Record<string, number[]> = {};
    const extra = JSON.parse(params.get("probes") ?? "[]") as [string, number, number][];
    for (const [name, fx, fy] of extra) probes[name] = pixel(fx, fy);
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
    const video = extra.some(([name]) => name === "video") ? await canPlayVideo() : null;
    document.title = "DONE:" + JSON.stringify({ frames: seen, probes, video });
  };
  requestAnimationFrame(() => void tick());
};

run().catch((e) => (document.title = "DONE:" + JSON.stringify({ error: String(e) })));
