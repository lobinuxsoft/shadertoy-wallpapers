// WebGL2 preview of a Shadertoy shader with all its passes and inputs: buffers A to D (each
// one able to read itself from the previous frame), Volume A, Cube A, then the image pass; textures,
// cubemaps, volumes, videos and the keyboard. Reads the same description the Plasma plugin
// gets (app/src-tauri/src/description.rs).

import type { Input, Pass, Program } from "./api";

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp samplerCube;
precision highp sampler3D;
uniform vec3 iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform float iFrameRate;
uniform int iFrame;
uniform vec4 iMouse;
uniform vec4 iDate;
uniform vec3 iChannelResolution[4];
uniform float iChannelTime[4];
uniform int shadertoy_face;
uniform int shadertoy_slice;
const float iSampleRate = 44100.0;
#define texture2D texture
#define texture2DLod textureLod
#define texture2DProj textureProj
#define textureCube texture
#define textureCubeLod textureLod
out vec4 shadertoy_out;
`;

/** Shadertoy draws Cube A at 1024 x 1024 per face; the plugin does the same. */
const CUBE_FACE = 1024;
/**
 * Voxels on each side of Volume A. Shadertoy does not publish its own size; shaders read it
 * from iResolution / iChannelResolution. The plugin uses the same (`volumeSize`).
 */
const VOLUME_SIZE = 64;

/** Media loader: Shadertoy path in, file bytes out (the app's `media` command). */
export type LoadMedia = (path: string) => Promise<ArrayBuffer>;

interface Target {
  textures: [WebGLTexture, WebGLTexture];
  /** One framebuffer per texture, six (one per face) for Cube A, one per slice for Volume A. */
  framebuffers: [WebGLFramebuffer[], WebGLFramebuffer[]];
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
  target: number;
  width: number;
  height: number;
  depth?: number;
  /** A playing video, re-uploaded every frame. */
  video?: HTMLVideoElement;
  url?: string;
}

const label = (pass: Pass) =>
  pass.kind === "buffer"
    ? `Buffer ${pass.buffer}`
    : pass.kind === "cubemap"
      ? "Cube A"
      : pass.kind === "volume"
        ? "Volume A"
        : "Image";

const samplerType = (input: Input) =>
  input.kind === "cubemap" || input.kind === "cubebuffer"
    ? "samplerCube"
    : input.kind === "volume" || input.kind === "volumebuffer"
      ? "sampler3D"
      : "sampler2D";

/** Milliseconds a shader runs before its picture is taken: many start from black. */
const PICTURE_AFTER = 2000;

/** What the inputs a wallpaper cannot have hold: no key down, silence, no camera. */
const BLANK_SIZES: Record<string, [number, number]> = { keyboard: [256, 3], audio: [512, 2], blank: [1, 1] };

export class Preview {
  private gl: WebGL2RenderingContext;
  private quad: WebGLBuffer | null;
  private passes: CompiledPass[] = [];
  private buffers = new Map<string, Target>();
  private cube: Target | null = null;
  private volume: Target | null = null;
  /** Media the last load could not read; their channels read black. */
  missing: string[] = [];
  private pictures = new Map<string, Picture>();
  private blanks = new Map<string, WebGLTexture>();
  private bufferFormat: { internal: number; type: number };
  private size = [0, 0];
  private frame = 0;
  private start = 0;
  private last = 0;
  private raf = 0;
  private generation = 0;
  /** Waiting for a frame to copy; see `picture`. */
  private wanted: ((picture: string | null) => void) | null = null;
  private mouse = [0, 0, 0, 0];
  /** Shadertoy's keyboard texture: row 0 keys held, row 1 pressed this frame, row 2 toggles. */
  private keys = new Uint8Array(256 * 3);
  /** The shader on show reads the keyboard, so arrows and space are its own while it has the focus. */
  private playing = false;

  constructor(private canvas: HTMLCanvasElement) {
    // WebKit says why it could not make a context only through this event.
    let why = "";
    const onError = (e: Event) => (why = (e as WebGLContextEvent).statusMessage || why);
    canvas.addEventListener("webglcontextcreationerror", onError);
    const gl = canvas.getContext("webgl2", { antialias: false, preserveDrawingBuffer: false });
    canvas.removeEventListener("webglcontextcreationerror", onError);
    if (!gl) {
      const webgl1 = !!document.createElement("canvas").getContext("webgl");
      const parts = [why, webgl1 ? "WebGL 1 sí anda" : "tampoco hay WebGL 1"].filter((p) => p);
      throw new Error(`WebKit no dio WebGL2 (${parts.join("; ")})`);
    }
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
    window.addEventListener("keydown", (e) => this.onKey(e, true));
    window.addEventListener("keyup", (e) => this.onKey(e, false));
    // A key let go in another window never tells this one.
    window.addEventListener("blur", () => this.keys.fill(0, 0, 256));
  }

  /**
   * Compiles every pass and loads its media. Resolves to the error log, or null. With `live`, as
   * the editor changes a shader, time goes on from where it was, and one that does not compile
   * leaves the last good one drawing.
   */
  async load(program: Program, loadMedia: LoadMedia, live = false): Promise<string | null> {
    const generation = ++this.generation;
    live &&= this.passes.length > 0;
    if (!live) {
      this.stop();
      this.release();
    }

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
      return generation === this.generation ? `no se pudo cargar una entrada: ${e}` : null;
    }
    if (generation !== this.generation) {
      compiled.forEach((c) => this.gl.deleteProgram(c.program));
      return null;
    }

    if (live) {
      this.passes.forEach((p) => this.gl.deleteProgram(p.program));
      this.passes = compiled;
      const wanted = new Set(program.passes.flatMap((p) => p.inputs).map((i) => this.pictureKey(i)));
      this.pictures.forEach((picture, key) => {
        if (!wanted.has(key)) this.dropPicture(key, picture);
      });
      // Buffers start over, as they hold what the shader before them drew.
      if (this.buffers.size || this.cube || this.volume || compiled.some((c) => c.pass.kind !== "image")) this.size = [0, 0];
      return null;
    }
    this.passes = compiled;
    this.size = [0, 0];
    this.frame = 0;
    this.keys.fill(0);
    this.start = this.last = performance.now();
    this.raf = requestAnimationFrame(this.draw);
    this.playing = program.passes.some((p) => p.inputs.some((i) => i.kind === "keyboard"));
    if (this.playing) {
      // The focus goes to the picture, so the keys play at once instead of pressing the button that opened it.
      this.canvas.tabIndex = 0;
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "")) this.canvas.focus({ preventScroll: true });
    } else this.canvas.removeAttribute("tabindex");
    return null;
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.wanted?.(null);
    this.wanted = null;
  }

  /**
   * A small JPEG (data URL) of what the shader shows a couple of seconds in, or null if another
   * shader comes first. Copied right after a frame is drawn: later the canvas may be empty.
   */
  picture(): Promise<string | null> {
    this.wanted?.(null);
    return new Promise((resolve) => (this.wanted = resolve));
  }

  private copyPicture() {
    const small = document.createElement("canvas");
    small.width = 240;
    small.height = 135;
    small.getContext("2d")?.drawImage(this.canvas, 0, 0, small.width, small.height);
    return small.toDataURL("image/jpeg", 0.8);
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
    this.blanks.forEach((t) => this.gl.deleteTexture(t));
    this.blanks.clear();
    if (this.quad) this.gl.deleteBuffer(this.quad);
    this.quad = null;
  }

  private dropTarget(target: Target | null) {
    if (!target) return;
    const gl = this.gl;
    target.textures.forEach((t) => gl.deleteTexture(t));
    target.framebuffers.flat().forEach((f) => gl.deleteFramebuffer(f));
  }

  private release() {
    const gl = this.gl;
    this.playing = false;
    this.passes.forEach((p) => gl.deleteProgram(p.program));
    this.passes = [];
    this.buffers.forEach((b) => this.dropTarget(b));
    this.buffers.clear();
    this.dropTarget(this.cube);
    this.cube = null;
    this.dropTarget(this.volume);
    this.volume = null;
    this.pictures.forEach((picture, key) => this.dropPicture(key, picture));
  }

  private dropPicture(key: string, picture: Picture) {
    this.gl.deleteTexture(picture.texture);
    if (picture.video) {
      picture.video.pause();
      picture.video.removeAttribute("src");
    }
    if (picture.url) URL.revokeObjectURL(picture.url);
    this.pictures.delete(key);
  }

  private source(common: string, pass: Pass): string {
    // All four channels are declared, as on Shadertoy: code may read one with nothing connected.
    const samplers = [0, 1, 2, 3]
      .map((c) => {
        const input = pass.inputs.find((i) => i.channel === c);
        return `uniform ${input ? samplerType(input) : "sampler2D"} iChannel${c};`;
      })
      .join("\n");
    // `#version` may only appear first and `#extension` before any code; the header owns both.
    const strip = (code: string) => code.replace(/^[ \t]*#(version|extension)\b.*$/gm, "");
    let main: string;
    if (pass.kind === "cubemap") {
      // Same face directions as OpenGL's cubemap lookup (and the plugin's Cube A).
      main = `void main() {
  vec2 st = gl_FragCoord.xy / iResolution.xy;
  vec2 c = st * 2.0 - 1.0;
  vec3 dir;
  if (shadertoy_face == 0) dir = vec3(1.0, -c.y, -c.x);
  else if (shadertoy_face == 1) dir = vec3(-1.0, -c.y, c.x);
  else if (shadertoy_face == 2) dir = vec3(c.x, 1.0, c.y);
  else if (shadertoy_face == 3) dir = vec3(c.x, -1.0, -c.y);
  else if (shadertoy_face == 4) dir = vec3(c.x, -c.y, 1.0);
  else dir = vec3(-c.x, -c.y, -1.0);
  vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
  mainCubemap(color, gl_FragCoord.xy, vec3(0.0), normalize(dir));
  shadertoy_out = color;
}`;
    } else if (pass.kind === "volume") {
      // One draw per slice of the 3D texture; fragCoord.z is the slice's middle.
      main = `void main() {
  vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
  mainVolume(color, vec3(gl_FragCoord.xy, float(shadertoy_slice) + 0.5));
  shadertoy_out = color;
}`;
    } else {
      const output = pass.kind === "image" ? "vec4(color.rgb, 1.0)" : "color";
      main = `void main() {
  vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
  mainImage(color, gl_FragCoord.xy);
  shadertoy_out = ${output};
}`;
    }
    return `${HEADER}${samplers}
${strip(common)}
#line 1
${strip(pass.code ?? "")}

${main}`;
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
      // One that is already there stays: a live change does not load the same picture again.
      if (!input.media?.length || this.pictures.has(this.pictureKey(input))) continue;
      wanted.set(this.pictureKey(input), input);
    }
    this.missing = [];
    await Promise.all(
      [...wanted].map(async ([key, input]) => {
        let picture: Picture;
        try {
          picture = await this.loadPicture(input, loadMedia);
        } catch (e) {
          // One picture that can't be had leaves its channel black, as Shadertoy does while a
          // texture loads; the rest of the shader still draws.
          if (generation === this.generation) this.missing.push(`${(input.media ?? [])[0]} (${e})`);
          return;
        }
        if (generation !== this.generation) {
          this.gl.deleteTexture(picture.texture);
          picture.video?.pause();
          return;
        }
        this.pictures.set(key, picture);
      }),
    );
  }

  /** vflip changes the upload, so the same file read both ways needs two textures. */
  private pictureKey(input: Input) {
    return `${input.kind}:${input.vflip}:${(input.media ?? []).join(",")}`;
  }

  private async loadPicture(input: Input, loadMedia: LoadMedia): Promise<Picture> {
    const gl = this.gl;
    const paths = input.media ?? [];
    if (input.kind === "volume") return this.uploadVolume(await loadMedia(paths[0]));
    if (input.kind === "video") {
      const bytes = await loadMedia(paths[0]);
      const url = URL.createObjectURL(new Blob([bytes], { type: mediaType(paths[0]) }));
      const video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.src = url;
      // Waits for the first frame's size, but never forever: a video that cannot play stays
      // black instead of holding up the whole preview.
      await new Promise<void>((resolve) => {
        video.addEventListener("loadeddata", () => resolve(), { once: true });
        video.addEventListener("error", () => resolve(), { once: true });
        setTimeout(resolve, 5000);
      });
      video.play().catch(() => {});
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return { texture, target: gl.TEXTURE_2D, width: video.videoWidth, height: video.videoHeight, video, url };
    }
    const images = await Promise.all(paths.map((path) => decode(loadMedia, path)));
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
    return { texture, target, width: images[0]?.naturalWidth ?? 0, height: images[0]?.naturalHeight ?? 0 };
  }

  /** Shadertoy's `.bin` volume: 20-byte header (see the app's media.rs), voxels x fastest. */
  private uploadVolume(buffer: ArrayBuffer): Picture {
    const gl = this.gl;
    const view = new DataView(buffer);
    const [x, y, z] = [view.getUint32(4, true), view.getUint32(8, true), view.getUint32(12, true)];
    const channels = view.getUint8(16);
    const float = view.getUint16(18, true) === 10;
    const formats = float
      ? [gl.R32F, gl.RG32F, gl.RGB32F, gl.RGBA32F]
      : [gl.R8, gl.RG8, gl.RGB8, gl.RGBA8];
    const layouts = [gl.RED, gl.RG, gl.RGB, gl.RGBA];
    const data = float ? new Float32Array(buffer, 20) : new Uint8Array(buffer, 20);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, formats[channels - 1], x, y, z, 0, layouts[channels - 1], float ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (!float) gl.generateMipmap(gl.TEXTURE_3D);
    return { texture, target: gl.TEXTURE_3D, width: x, height: y, depth: z };
  }

  private blank(kind: string): WebGLTexture {
    let texture = this.blanks.get(kind);
    if (!texture) {
      const gl = this.gl;
      const [w, h] = BLANK_SIZES[kind];
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(w * h));
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      this.blanks.set(kind, texture);
    }
    return texture;
  }

  /** `depth` makes a 3D texture with one framebuffer per slice (Volume A). */
  private createTarget(width: number, height: number, cube: boolean, depth = 0): Target {
    const gl = this.gl;
    const make = () => {
      const texture = gl.createTexture();
      const framebuffers: WebGLFramebuffer[] = [];
      const target = depth ? gl.TEXTURE_3D : cube ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D;
      gl.bindTexture(target, texture);
      const slots = depth
        ? Array.from({ length: depth }, (_, i) => i)
        : cube
          ? [0, 1, 2, 3, 4, 5].map((f) => gl.TEXTURE_CUBE_MAP_POSITIVE_X + f)
          : [gl.TEXTURE_2D];
      if (depth) {
        gl.texImage3D(target, 0, this.bufferFormat.internal, width, height, depth, 0, gl.RGBA, this.bufferFormat.type, null);
      } else {
        for (const slot of slots) {
          gl.texImage2D(slot, 0, this.bufferFormat.internal, width, height, 0, gl.RGBA, this.bufferFormat.type, null);
        }
      }
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      for (const slot of slots) {
        const framebuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        if (depth) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, slot);
        else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, slot, texture, 0);
        // Shadertoy starts every buffer at zero.
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        framebuffers.push(framebuffer);
      }
      return { texture, framebuffers };
    };
    const a = make();
    const b = make();
    return { textures: [a.texture, b.texture], framebuffers: [a.framebuffers, b.framebuffers], latest: 0, mipmaps: false };
  }

  /** Buffers follow the canvas size; a new size starts them over, like a fresh run. */
  private resize(width: number, height: number) {
    this.buffers.forEach((b) => this.dropTarget(b));
    this.buffers.clear();
    this.dropTarget(this.cube);
    this.cube = null;
    this.dropTarget(this.volume);
    this.volume = null;
    const readers = this.passes.flatMap((p) => p.pass.inputs);
    for (const { pass } of this.passes) {
      if (pass.kind === "buffer" && pass.buffer) {
        const target = this.createTarget(width, height, false);
        target.mipmaps = readers.some((i) => i.kind === "buffer" && i.buffer === pass.buffer && i.filter === "mipmap");
        this.buffers.set(pass.buffer, target);
      } else if (pass.kind === "cubemap") {
        this.cube = this.createTarget(CUBE_FACE, CUBE_FACE, true);
        this.cube.mipmaps = readers.some((i) => i.kind === "cubebuffer" && i.filter === "mipmap");
      } else if (pass.kind === "volume") {
        this.volume = this.createTarget(VOLUME_SIZE, VOLUME_SIZE, false, VOLUME_SIZE);
      }
    }
    this.size = [width, height];
    this.frame = 0;
  }

  private bindInput(unit: number, input: Input): [number, number, number] {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    let target: number = gl.TEXTURE_2D;
    let resolution: [number, number, number] = [0, 0, 0];
    if (input.kind === "buffer") {
      const buffer = input.buffer ? this.buffers.get(input.buffer) : undefined;
      if (!buffer) return resolution;
      // A buffer reading itself gets last frame: `latest` only moves after it is drawn.
      gl.bindTexture(gl.TEXTURE_2D, buffer.textures[buffer.latest]);
      resolution = [this.size[0], this.size[1], 1];
    } else if (input.kind === "cubebuffer") {
      if (!this.cube) return resolution;
      target = gl.TEXTURE_CUBE_MAP;
      gl.bindTexture(target, this.cube.textures[this.cube.latest]);
      resolution = [CUBE_FACE, CUBE_FACE, 1];
    } else if (input.kind === "volumebuffer") {
      if (!this.volume) return resolution;
      target = gl.TEXTURE_3D;
      gl.bindTexture(target, this.volume.textures[this.volume.latest]);
      resolution = [VOLUME_SIZE, VOLUME_SIZE, VOLUME_SIZE];
    } else if (input.kind in BLANK_SIZES) {
      gl.bindTexture(gl.TEXTURE_2D, this.blank(input.kind));
      if (input.kind === "keyboard") {
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RED, gl.UNSIGNED_BYTE, this.keys);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      }
      resolution = [...BLANK_SIZES[input.kind], 1];
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return resolution;
    } else {
      const picture = this.pictures.get(this.pictureKey(input));
      if (!picture) {
        // Not the texture this unit last held: that one may be the pass's own output.
        if (input.kind === "cubemap") gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
        else if (input.kind === "volume") gl.bindTexture(gl.TEXTURE_3D, null);
        else gl.bindTexture(gl.TEXTURE_2D, this.blank("blank"));
        return resolution;
      }
      target = picture.target;
      gl.bindTexture(target, picture.texture);
      if (picture.video && picture.video.readyState >= 2) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, input.vflip);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture.video);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        if (input.filter === "mipmap") gl.generateMipmap(gl.TEXTURE_2D);
        picture.width = picture.video.videoWidth;
        picture.height = picture.video.videoHeight;
      }
      resolution = [picture.width, picture.height, picture.depth ?? 1];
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
    const cube = target === gl.TEXTURE_CUBE_MAP;
    const wrap = input.wrap === "repeat" && !cube ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
    if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrap);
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

  /** Keys only reach the preview when no text field has the focus. */
  private onKey(e: KeyboardEvent, down: boolean) {
    const target = e.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    const code = e.keyCode & 255;
    const button = !!target?.closest("button, a");
    if (this.playing && down) {
      // Space and Enter press the button that has the focus; they are not a move in a game too.
      if (button && (code === 32 || code === 13)) return;
      // Otherwise the page would scroll with every move.
      if ((code === 32 || (code >= 37 && code <= 40)) && !e.ctrlKey && !e.altKey && !e.metaKey) e.preventDefault();
    }
    if (down && !this.keys[code]) {
      this.keys[256 + code] = 255;
      this.keys[512 + code] ^= 255;
    }
    this.keys[code] = down ? 255 : 0;
  }

  private setUniforms(compiled: CompiledPass, now: number, delta: number, resolution: [number, number, number?]) {
    const gl = this.gl;
    const d = new Date();
    const seconds = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000;
    gl.uniform3f(this.uniform(compiled, "iResolution"), resolution[0], resolution[1], resolution[2] ?? 1);
    gl.uniform1f(this.uniform(compiled, "iTime"), (now - this.start) / 1000);
    gl.uniform1f(this.uniform(compiled, "iTimeDelta"), delta);
    gl.uniform1f(this.uniform(compiled, "iFrameRate"), delta > 0 ? 1 / delta : 60);
    gl.uniform1i(this.uniform(compiled, "iFrame"), this.frame);
    gl.uniform4fv(this.uniform(compiled, "iMouse"), this.mouse);
    gl.uniform4f(this.uniform(compiled, "iDate"), d.getFullYear(), d.getMonth(), d.getDate(), seconds);
    gl.uniform1fv(this.uniform(compiled, "iChannelTime"), new Float32Array(4));
  }

  private bindInputs(compiled: CompiledPass) {
    const gl = this.gl;
    const resolutions = new Float32Array(12);
    for (const input of compiled.pass.inputs) {
      resolutions.set(this.bindInput(input.channel, input), input.channel * 3);
      gl.uniform1i(this.uniform(compiled, `iChannel${input.channel}`), input.channel);
    }
    // A channel with nothing connected reads black, not whatever texture its unit last held.
    for (let channel = 0; channel < 4; channel++) {
      if (compiled.pass.inputs.some((i) => i.channel === channel)) continue;
      gl.activeTexture(gl.TEXTURE0 + channel);
      gl.bindTexture(gl.TEXTURE_2D, this.blank("blank"));
      gl.uniform1i(this.uniform(compiled, `iChannel${channel}`), channel);
    }
    gl.uniform3fv(this.uniform(compiled, "iChannelResolution"), resolutions);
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

    const delta = (now - this.last) / 1000;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND);

    for (const compiled of this.passes) {
      const { pass } = compiled;
      gl.useProgram(compiled.program);
      this.bindInputs(compiled);
      if (pass.kind === "volume" && this.volume) {
        const volume = this.volume;
        const write = (1 - volume.latest) as 0 | 1;
        this.setUniforms(compiled, now, delta, [VOLUME_SIZE, VOLUME_SIZE, VOLUME_SIZE]);
        gl.viewport(0, 0, VOLUME_SIZE, VOLUME_SIZE);
        for (let slice = 0; slice < VOLUME_SIZE; slice++) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, volume.framebuffers[write][slice]);
          gl.uniform1i(this.uniform(compiled, "shadertoy_slice"), slice);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        volume.latest = write;
        continue;
      }
      if (pass.kind === "cubemap" && this.cube) {
        const cube = this.cube;
        const write = (1 - cube.latest) as 0 | 1;
        this.setUniforms(compiled, now, delta, [CUBE_FACE, CUBE_FACE]);
        gl.viewport(0, 0, CUBE_FACE, CUBE_FACE);
        for (let face = 0; face < 6; face++) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, cube.framebuffers[write][face]);
          gl.uniform1i(this.uniform(compiled, "shadertoy_face"), face);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        cube.latest = write;
        if (cube.mipmaps) {
          gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube.textures[write]);
          gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
        }
        continue;
      }
      const buffer = pass.kind === "buffer" && pass.buffer ? this.buffers.get(pass.buffer) : undefined;
      const write = buffer ? ((1 - buffer.latest) as 0 | 1) : 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer ? buffer.framebuffers[write][0] : null);
      gl.viewport(0, 0, width, height);
      this.setUniforms(compiled, now, delta, [width, height]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (buffer) {
        buffer.latest = write;
        if (buffer.mipmaps) {
          gl.bindTexture(gl.TEXTURE_2D, buffer.textures[write]);
          gl.generateMipmap(gl.TEXTURE_2D);
        }
      }
    }

    if (this.wanted && now - this.start > PICTURE_AFTER) {
      this.wanted(this.copyPicture());
      this.wanted = null;
    }

    // "Pressed this frame" lasts one frame, as on Shadertoy.
    this.keys.fill(0, 256, 512);
    this.frame++;
    this.last = now;
    this.raf = requestAnimationFrame(this.draw);
  };
}

function mediaType(path: string) {
  if (/\.png$/i.test(path)) return "image/png";
  if (/\.webp$/i.test(path)) return "image/webp";
  if (/\.webm$/i.test(path)) return "video/webm";
  if (/\.ogv$/i.test(path)) return "video/ogg";
  if (/\.(mp4|m4v)$/i.test(path)) return "video/mp4";
  return "image/jpeg";
}

async function decode(loadMedia: LoadMedia, path: string): Promise<HTMLImageElement> {
  const bytes = await loadMedia(path);
  const url = URL.createObjectURL(new Blob([bytes], { type: mediaType(path) }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
