// WebGL2 preview of a Shadertoy shader with all its passes: buffers A to D (each one able to
// read itself from the previous frame), then the image pass. Reads the same description the
// Plasma plugin gets (app/src-tauri/src/description.rs).

import type { Input, Pass, Program } from "./api";

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp samplerCube;
uniform vec3 iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform float iFrameRate;
uniform int iFrame;
uniform vec4 iMouse;
uniform vec4 iDate;
uniform vec3 iChannelResolution[4];
uniform float iChannelTime[4];
const float iSampleRate = 44100.0;
#define texture2D texture
#define texture2DLod textureLod
#define texture2DProj textureProj
#define textureCube texture
#define textureCubeLod textureLod
out vec4 shadertoy_out;
`;

/** Media loader: Shadertoy path in, file bytes out (the app's `media` command). */
export type LoadMedia = (path: string) => Promise<ArrayBuffer>;

interface BufferTarget {
  textures: [WebGLTexture, WebGLTexture];
  framebuffers: [WebGLFramebuffer, WebGLFramebuffer];
  /** Which of the two textures holds the newest picture. */
  latest: 0 | 1;
  /** Some reader asks for mipmaps, so they are rebuilt after each render. */
  mipmaps: boolean;
}

interface CompiledPass {
  pass: Pass;
  label: string;
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
}

interface Picture {
  texture: WebGLTexture;
  width: number;
  height: number;
  cube: boolean;
}

const label = (pass: Pass) => (pass.kind === "buffer" ? `Buffer ${pass.buffer}` : "Image");

export class Preview {
  private gl: WebGL2RenderingContext;
  private quad: WebGLBuffer | null;
  private passes: CompiledPass[] = [];
  private buffers = new Map<string, BufferTarget>();
  private pictures = new Map<string, Picture>();
  private bufferFormat: { internal: number; type: number };
  private size = [0, 0];
  private frame = 0;
  private start = 0;
  private last = 0;
  private raf = 0;
  private generation = 0;
  private mouse = [0, 0, 0, 0];

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error("Este equipo no tiene WebGL2.");
    this.gl = gl;
    // Shadertoy's buffers hold floats; without float render targets they fall back to 8 bits,
    // which works for most shaders and breaks the ones that store state.
    if (gl.getExtension("EXT_color_buffer_float")) {
      this.bufferFormat = gl.getExtension("OES_texture_float_linear")
        ? { internal: gl.RGBA32F, type: gl.FLOAT }
        : { internal: gl.RGBA16F, type: gl.HALF_FLOAT };
    } else {
      this.bufferFormat = { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE };
    }
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    canvas.addEventListener("pointermove", (e) => this.onPointer(e, false));
    canvas.addEventListener("pointerdown", (e) => this.onPointer(e, true));
    canvas.addEventListener("pointerup", () => {
      this.mouse[2] = -Math.abs(this.mouse[2]);
      this.mouse[3] = -Math.abs(this.mouse[3]);
    });
  }

  /** Compiles every pass and loads its pictures. Resolves to the error log, or null. */
  async load(program: Program, loadMedia: LoadMedia): Promise<string | null> {
    const generation = ++this.generation;
    this.stop();
    this.release();

    const compiled: CompiledPass[] = [];
    for (const pass of program.passes) {
      const result = this.link(program.common ?? "", pass);
      if (typeof result === "string") {
        compiled.forEach((c) => this.gl.deleteProgram(c.program));
        return `${label(pass)}: ${result}`;
      }
      compiled.push(result);
    }

    try {
      await this.loadPictures(program, loadMedia, generation);
    } catch (e) {
      compiled.forEach((c) => this.gl.deleteProgram(c.program));
      return generation === this.generation ? `no se pudo cargar una textura: ${e}` : null;
    }
    if (generation !== this.generation) {
      compiled.forEach((c) => this.gl.deleteProgram(c.program));
      return null;
    }

    this.passes = compiled;
    this.size = [0, 0];
    this.frame = 0;
    this.start = this.last = performance.now();
    this.raf = requestAnimationFrame(this.draw);
    return null;
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  /** Stops drawing and drops the current shader, e.g. for one that cannot be previewed. */
  clear() {
    this.generation++;
    this.stop();
    this.release();
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  dispose() {
    this.clear();
    if (this.quad) this.gl.deleteBuffer(this.quad);
    this.quad = null;
  }

  private release() {
    const gl = this.gl;
    this.passes.forEach((p) => gl.deleteProgram(p.program));
    this.passes = [];
    this.buffers.forEach((b) => {
      b.textures.forEach((t) => gl.deleteTexture(t));
      b.framebuffers.forEach((f) => gl.deleteFramebuffer(f));
    });
    this.buffers.clear();
    this.pictures.forEach((p) => gl.deleteTexture(p.texture));
    this.pictures.clear();
  }

  private source(common: string, pass: Pass): string {
    const samplers = pass.inputs
      .map((i) => `uniform ${i.kind === "cubemap" ? "samplerCube" : "sampler2D"} iChannel${i.channel};`)
      .join("\n");
    // `#version` may only appear first; the header owns it.
    const strip = (code: string) => code.replace(/^[ \t]*#version.*$/gm, "");
    const output = pass.kind === "image" ? "vec4(color.rgb, 1.0)" : "color";
    return `${HEADER}${samplers}
${strip(common)}
#line 1
${strip(pass.code ?? "")}

void main() {
  vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
  mainImage(color, gl_FragCoord.xy);
  shadertoy_out = ${output};
}`;
  }

  private link(common: string, pass: Pass): CompiledPass | string {
    const gl = this.gl;
    const vs = this.compile(gl.VERTEX_SHADER, VERTEX);
    if (typeof vs === "string") return vs;
    const fs = this.compile(gl.FRAGMENT_SHADER, this.source(common, pass));
    if (typeof fs === "string") {
      gl.deleteShader(vs);
      return fs;
    }
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, "position");
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? "error de enlace";
      gl.deleteProgram(program);
      return log;
    }
    return { pass, label: label(pass), program, uniforms: new Map() };
  }

  private compile(type: number, source: string): WebGLShader | string {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) return "no se pudo crear el shader";
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    const log = gl.getShaderInfoLog(shader) ?? "error de compilación";
    gl.deleteShader(shader);
    return log;
  }

  private async loadPictures(program: Program, loadMedia: LoadMedia, generation: number) {
    const wanted = new Map<string, Input>();
    for (const input of program.passes.flatMap((p) => p.inputs)) {
      if (input.kind === "buffer" || !input.media?.length) continue;
      wanted.set(this.pictureKey(input), input);
    }
    await Promise.all(
      [...wanted].map(async ([key, input]) => {
        const images = await Promise.all((input.media ?? []).map((path) => decode(loadMedia, path)));
        if (generation !== this.generation) return;
        this.pictures.set(key, this.upload(input, images));
      }),
    );
  }

  /** vflip changes the upload, so the same file read both ways needs two textures. */
  private pictureKey(input: Input) {
    return `${input.kind}:${input.vflip}:${(input.media ?? []).join(",")}`;
  }

  private upload(input: Input, images: HTMLImageElement[]): Picture {
    const gl = this.gl;
    const texture = gl.createTexture();
    const cube = input.kind === "cubemap";
    const target = cube ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D;
    gl.bindTexture(target, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, input.vflip);
    images.forEach((image, face) => {
      const slot = cube ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + face : gl.TEXTURE_2D;
      gl.texImage2D(slot, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(target);
    return { texture, width: images[0]?.naturalWidth ?? 0, height: images[0]?.naturalHeight ?? 0, cube };
  }

  private createTarget(width: number, height: number): BufferTarget {
    const gl = this.gl;
    const make = () => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, this.bufferFormat.internal, width, height, 0, gl.RGBA, this.bufferFormat.type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      // Shadertoy starts every buffer at zero.
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { texture, framebuffer };
    };
    const a = make();
    const b = make();
    return { textures: [a.texture, b.texture], framebuffers: [a.framebuffer, b.framebuffer], latest: 0, mipmaps: false };
  }

  /** Buffers follow the canvas size; a new size starts them over, like a fresh run. */
  private resize(width: number, height: number) {
    const gl = this.gl;
    this.buffers.forEach((b) => {
      b.textures.forEach((t) => gl.deleteTexture(t));
      b.framebuffers.forEach((f) => gl.deleteFramebuffer(f));
    });
    this.buffers.clear();
    const readers = this.passes.flatMap((p) => p.pass.inputs).filter((i) => i.kind === "buffer");
    for (const { pass } of this.passes) {
      if (pass.kind !== "buffer" || !pass.buffer) continue;
      const target = this.createTarget(width, height);
      target.mipmaps = readers.some((i) => i.buffer === pass.buffer && i.filter === "mipmap");
      this.buffers.set(pass.buffer, target);
    }
    this.size = [width, height];
    this.frame = 0;
  }

  private bindInput(unit: number, input: Input): [number, number] {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    let target: number = gl.TEXTURE_2D;
    let resolution: [number, number] = [0, 0];
    if (input.kind === "buffer") {
      const buffer = input.buffer ? this.buffers.get(input.buffer) : undefined;
      if (!buffer) return resolution;
      // A buffer reading itself gets last frame: `latest` only moves after it is drawn.
      gl.bindTexture(gl.TEXTURE_2D, buffer.textures[buffer.latest]);
      resolution = [this.size[0], this.size[1]];
    } else {
      const picture = this.pictures.get(this.pictureKey(input));
      if (!picture) return resolution;
      target = picture.cube ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D;
      gl.bindTexture(target, picture.texture);
      resolution = [picture.width, picture.height];
    }
    const mipmap = input.filter === "mipmap";
    // RGBA32F is only chosen when the GPU can filter it, so every format here can.
    const linear = input.filter !== "nearest";
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(
      target,
      gl.TEXTURE_MIN_FILTER,
      mipmap && linear ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST,
    );
    const wrap = input.wrap === "repeat" && input.kind !== "cubemap" ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
    return resolution;
  }

  private uniform(pass: CompiledPass, name: string) {
    let location = pass.uniforms.get(name);
    if (location === undefined) {
      location = this.gl.getUniformLocation(pass.program, name);
      pass.uniforms.set(name, location);
    }
    return location;
  }

  private onPointer(e: PointerEvent, down: boolean) {
    const rect = this.canvas.getBoundingClientRect();
    const scale = this.canvas.width / rect.width;
    const x = (e.clientX - rect.left) * scale;
    const y = (rect.bottom - e.clientY) * scale;
    if (down) this.mouse = [x, y, x, y];
    else if (e.buttons & 1) this.mouse = [x, y, this.mouse[2], this.mouse[3]];
  }

  private draw = (now: number) => {
    const gl = this.gl;
    if (this.passes.length === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (this.size[0] !== width || this.size[1] !== height) this.resize(width, height);

    const d = new Date();
    const seconds = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000;
    const delta = (now - this.last) / 1000;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);

    for (const compiled of this.passes) {
      const { pass } = compiled;
      const buffer = pass.kind === "buffer" && pass.buffer ? this.buffers.get(pass.buffer) : undefined;
      const write = buffer ? ((1 - buffer.latest) as 0 | 1) : 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer ? buffer.framebuffers[write] : null);
      gl.useProgram(compiled.program);

      const resolutions = new Float32Array(12);
      for (const input of pass.inputs) {
        const unit = input.channel;
        const [w, h] = this.bindInput(unit, input);
        resolutions.set([w, h, 1], input.channel * 3);
        gl.uniform1i(this.uniform(compiled, `iChannel${input.channel}`), unit);
      }
      gl.uniform3fv(this.uniform(compiled, "iChannelResolution"), resolutions);
      gl.uniform1fv(this.uniform(compiled, "iChannelTime"), new Float32Array(4));
      gl.uniform3f(this.uniform(compiled, "iResolution"), width, height, 1);
      gl.uniform1f(this.uniform(compiled, "iTime"), (now - this.start) / 1000);
      gl.uniform1f(this.uniform(compiled, "iTimeDelta"), delta);
      gl.uniform1f(this.uniform(compiled, "iFrameRate"), delta > 0 ? 1 / delta : 60);
      gl.uniform1i(this.uniform(compiled, "iFrame"), this.frame);
      gl.uniform4fv(this.uniform(compiled, "iMouse"), this.mouse);
      gl.uniform4f(this.uniform(compiled, "iDate"), d.getFullYear(), d.getMonth(), d.getDate(), seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (buffer) {
        buffer.latest = write;
        if (buffer.mipmaps) {
          gl.bindTexture(gl.TEXTURE_2D, buffer.textures[write]);
          gl.generateMipmap(gl.TEXTURE_2D);
        }
      }
    }

    this.frame++;
    this.last = now;
    this.raf = requestAnimationFrame(this.draw);
  };
}

async function decode(loadMedia: LoadMedia, path: string): Promise<HTMLImageElement> {
  const bytes = await loadMedia(path);
  const type = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
