// SPDX-License-Identifier: GPL-3.0-or-later
//
// Plays a Shadertoy-style JSON (Image, Buffer A and Common are enough for this page) on a canvas.
// The app's own preview, app/src/preview.ts, covers every input; this one stays small.

const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const HEADER = `#version 300 es
precision highp float; precision highp int;
uniform vec3 iResolution; uniform float iTime, iTimeDelta; uniform int iFrame; uniform vec4 iMouse;
uniform vec3 iChannelResolution[4]; uniform sampler2D iChannel0; out vec4 shadertoy_out;
`;

export class Player {
  constructor(canvas, scale = 1) {
    this.canvas = canvas;
    this.scale = scale;
    this.gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
    if (!this.gl) throw new Error("sin WebGL2");
    this.float = !!this.gl.getExtension("EXT_color_buffer_float") && !!this.gl.getExtension("OES_texture_float_linear");
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.draw = this.draw.bind(this);
  }

  compile(common, code) {
    const gl = this.gl;
    const program = gl.createProgram();
    const source = `${HEADER}${common}\n${code}
void main() { vec4 c = vec4(0.0, 0.0, 0.0, 1.0); mainImage(c, gl_FragCoord.xy); shadertoy_out = c; }`;
    for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const names = ["iResolution", "iTime", "iTimeDelta", "iFrame", "iMouse", "iChannel0"];
    return { program, at: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)])) };
  }

  load(shader) {
    const code = (type) => shader.renderpass.find((p) => p.type === type)?.code ?? "";
    const image = this.compile(code("common"), code("image"));
    const buffer = code("buffer") ? this.compile(code("common"), code("buffer")) : null;
    this.image = image;
    this.buffer = buffer;
    this.dropTargets();
    this.time = this.frame = 0;
    this.last = 0;
  }

  dropTargets() {
    this.targets?.forEach((t) => {
      this.gl.deleteTexture(t.texture);
      this.gl.deleteFramebuffer(t.framebuffer);
    });
    this.targets = null;
  }

  makeTargets(width, height) {
    const gl = this.gl;
    this.targets = [0, 1].map(() => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      const [internal, type] = this.float ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA8, gl.UNSIGNED_BYTE];
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, gl.RGBA, type, null);
      for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return { texture, framebuffer };
    });
  }

  pass({ program, at }, framebuffer, texture, dt) {
    const gl = this.gl;
    const { width, height } = this.canvas;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform3f(at.iResolution, width, height, 1);
    gl.uniform1f(at.iTime, this.time);
    gl.uniform1f(at.iTimeDelta, dt);
    gl.uniform1i(at.iFrame, this.frame);
    gl.uniform4f(at.iMouse, 0, 0, 0, 0);
    gl.uniform1i(at.iChannel0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  render(dt) {
    const { clientWidth, clientHeight } = this.canvas;
    const width = Math.max(1, Math.round(clientWidth * this.scale));
    const height = Math.max(1, Math.round(clientHeight * this.scale));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.dropTargets();
      this.frame = 0;
    }
    let texture = null;
    if (this.buffer) {
      if (!this.targets) this.makeTargets(width, height);
      const [from, to] = this.targets;
      this.pass(this.buffer, to.framebuffer, from.texture, dt);
      texture = to.texture;
      this.targets = [to, from];
    }
    this.pass(this.image, null, texture, dt);
    this.time += dt;
    this.frame += 1;
  }

  // 30 frames a second, the plugin's default too.
  draw(now) {
    this.raf = requestAnimationFrame(this.draw);
    const elapsed = this.last ? (now - this.last) / 1000 : 1 / 30;
    if (elapsed < 1 / 32) return;
    this.last = now;
    this.render(Math.min(elapsed, 0.1));
  }

  play() {
    if (!this.raf && this.image) this.raf = requestAnimationFrame(this.draw);
  }

  pause() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.last = 0;
  }
}
