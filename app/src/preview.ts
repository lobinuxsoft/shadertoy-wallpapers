// WebGL2 renderer for a single-pass Shadertoy image shader.

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const HEADER = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform int iFrame;
uniform vec4 iMouse;
uniform vec4 iDate;
out vec4 shadertoy_out;
`;

const FOOTER = `
void main() {
  vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
  mainImage(color, gl_FragCoord.xy);
  shadertoy_out = vec4(color.rgb, 1.0);
}`;

export class Preview {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  private frame = 0;
  private start = 0;
  private last = 0;
  private raf = 0;
  private mouse = [0, 0, 0, 0];

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2");
    if (!gl) throw new Error("Este equipo no tiene WebGL2.");
    this.gl = gl;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    canvas.addEventListener("pointermove", (e) => this.onPointer(e, false));
    canvas.addEventListener("pointerdown", (e) => this.onPointer(e, true));
    canvas.addEventListener("pointerup", () => {
      this.mouse[2] = -Math.abs(this.mouse[2]);
      this.mouse[3] = -Math.abs(this.mouse[3]);
    });
  }

  /** Returns the compile log on failure, null on success. */
  load(code: string): string | null {
    this.stop();
    const gl = this.gl;
    const vs = this.compile(gl.VERTEX_SHADER, VERTEX);
    const fs = this.compile(gl.FRAGMENT_SHADER, HEADER + code + FOOTER);
    if (typeof vs === "string") return vs;
    if (typeof fs === "string") return fs;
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
    if (this.program) gl.deleteProgram(this.program);
    this.program = program;
    this.frame = 0;
    this.start = this.last = performance.now();
    this.raf = requestAnimationFrame(this.draw);
    return null;
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  dispose() {
    this.stop();
    if (this.program) this.gl.deleteProgram(this.program);
    this.program = null;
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
    const program = this.program;
    if (!program) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(this.canvas.clientWidth * dpr);
    const height = Math.round(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const d = new Date();
    const seconds = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000;
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.uniform3f(gl.getUniformLocation(program, "iResolution"), width, height, 1);
    gl.uniform1f(gl.getUniformLocation(program, "iTime"), (now - this.start) / 1000);
    gl.uniform1f(gl.getUniformLocation(program, "iTimeDelta"), (now - this.last) / 1000);
    gl.uniform1i(gl.getUniformLocation(program, "iFrame"), this.frame++);
    gl.uniform4fv(gl.getUniformLocation(program, "iMouse"), this.mouse);
    gl.uniform4f(gl.getUniformLocation(program, "iDate"), d.getFullYear(), d.getMonth(), d.getDate(), seconds);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.last = now;
    this.raf = requestAnimationFrame(this.draw);
  };
}
