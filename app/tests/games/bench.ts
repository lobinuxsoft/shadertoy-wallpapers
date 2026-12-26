// Plays a shader game in the app's own WebGL preview with a clock of its own: a script presses keys,
// moves time by exact steps and reads the game's state back from Buffer A, so a rule can be checked
// at 15 FPS or at 60 without waiting for either. Driven by run_games_test.py.

import type { Program } from "../../src/api";
import { Preview } from "../../src/preview";

const canvas = document.querySelector("canvas") as HTMLCanvasElement;
const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext;

// The preview asks for the next frame and for the time as usual; both answer from here.
let now = 1000;
let next: FrameRequestCallback | null = null;
window.requestAnimationFrame = (callback) => {
  next = callback;
  return 1;
};
window.cancelAnimationFrame = () => {
  next = null;
};
performance.now = () => now;

/** What the preview keeps to itself and a test needs: its buffers, to read the state. */
interface Inside {
  buffers: Map<string, { textures: WebGLTexture[]; framebuffers: WebGLFramebuffer[][]; latest: 0 | 1 }>;
}

const send = (message: unknown) =>
  (window as unknown as { webkit: { messageHandlers: { bench: { postMessage(m: string): void } } } }).webkit.messageHandlers.bench.postMessage(
    JSON.stringify(message),
  );

class Bench {
  private preview = new Preview(canvas);

  size(width: number, height: number) {
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }

  async load(program: Program) {
    const error = await this.preview.load(program, async () => new ArrayBuffer(0));
    if (error) throw new Error(error);
  }

  /** Runs `frames` frames, `dt` seconds apart. */
  step(dt: number, frames = 1) {
    for (let i = 0; i < frames; i++) {
      now += dt * 1000;
      const draw = next;
      next = null;
      draw?.(now);
    }
  }

  key(code: number, down: boolean) {
    const event = new KeyboardEvent(down ? "keydown" : "keyup", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "keyCode", { value: code });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event;
  }

  /** Presses a key for a few frames and lets it go. */
  tap(code: number, dt: number, frames = 1) {
    this.key(code, true);
    this.step(dt, frames);
    this.key(code, false);
    this.step(dt, 1);
  }

  /** A rectangle of a buffer's texels, four floats each, rows from the bottom. */
  texels(buffer: string, x: number, y: number, width: number, height: number): Float32Array {
    const target = (this.preview as unknown as Inside).buffers.get(buffer);
    if (!target) throw new Error(`no buffer ${buffer}`);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffers[target.latest][0]);
    const out = new Float32Array(width * height * 4);
    gl.readPixels(x, y, width, height, gl.RGBA, gl.FLOAT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }

  /** Writes texels into a buffer, to set up a board without playing up to it. */
  poke(buffer: string, x: number, y: number, width: number, values: number[]) {
    const target = (this.preview as unknown as Inside).buffers.get(buffer);
    if (!target) throw new Error(`no buffer ${buffer}`);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target.textures[target.latest]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, values.length / 4 / width, gl.RGBA, gl.FLOAT, new Float32Array(values));
  }

  texel(buffer: string, x: number, y: number) {
    return Array.from(this.texels(buffer, x, y, 1, 1));
  }

  shot(name: string, type = "image/png") {
    send({ shot: name, data: canvas.toDataURL(type, 0.95) });
  }

  log(...parts: unknown[]) {
    send({ log: parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join(" ") });
  }

  finish() {
    gl.finish();
  }
}

/** Runs one script (the body of an async function that gets `bench` and `program`). */
(window as unknown as Record<string, unknown>).run = async (program: Program, script: string) => {
  try {
    const bench = new Bench();
    const body = new Function("bench", "program", `return (async () => { ${script}\n })();`);
    send({ done: (await body(bench, program)) ?? null });
  } catch (e) {
    send({ error: e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e) });
  }
};
send({ ready: true });
