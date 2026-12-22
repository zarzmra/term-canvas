/**
 * Browser renderer: the same shader math on GPU (WebGL2 fragment shader)
 * with a Canvas2D ImageData fallback when WebGL2 is unavailable.
 */
import { VERTEX_GLSL, WAVES_GLSL, type ShaderFn } from "./core/shader.ts";

export interface WebRenderer {
  /** Draw one frame at `time` seconds. */
  render(time: number): void;
  /** Resize the backing store (device pixels). */
  resize(width: number, height: number): void;
  /** Which backend is active. */
  readonly backend: "webgl2" | "canvas2d";
  dispose(): void;
}

export interface WebRendererOptions {
  /** GLSL fragment program (see fragmentGLSL). Defaults to waves. */
  fragment?: string;
  /** CPU shader used by the Canvas2D fallback. Required for fallback pixels. */
  cpuShader?: ShaderFn;
}

export function createWebRenderer(
  canvas: HTMLCanvasElement, options: WebRendererOptions = {},
): WebRenderer {
  const gl = canvas.getContext("webgl2");
  if (gl) {
    const compile = (type: number, src: string): WebGLShader => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
        throw new Error(`term-canvas: shader compile failed: ${gl.getShaderInfoLog(sh)}`);
      return sh;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_GLSL));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, options.fragment ?? WAVES_GLSL));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(`term-canvas: program link failed: ${gl.getProgramInfoLog(program)}`);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const timeLoc = gl.getUniformLocation(program, "u_time");
    return {
      backend: "webgl2",
      render(time: number): void {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(program);
        gl.uniform1f(timeLoc, time);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      resize(width: number, height: number): void {
        canvas.width = Math.max(1, Math.round(width));
        canvas.height = Math.max(1, Math.round(height));
      },
      dispose(): void {
        gl.deleteProgram(program);
        gl.deleteBuffer(vbo);
        gl.deleteVertexArray(vao);
      },
    };
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("term-canvas: neither WebGL2 nor Canvas2D available");
  const cpu = options.cpuShader;
  return {
    backend: "canvas2d",
    render(time: number): void {
      const { width, height } = canvas;
      const img = ctx.createImageData(width, height);
      const data = img.data;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const [r, g, b] = cpu ? cpu(x / width, y / height, time) : [0, 0, 0];
          const i = (y * width + x) * 4;
          data[i] = Math.max(0, Math.min(255, r * 255));
          data[i + 1] = Math.max(0, Math.min(255, g * 255));
          data[i + 2] = Math.max(0, Math.min(255, b * 255));
          data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    resize(width: number, height: number): void {
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
    },
    dispose(): void { /* nothing held */ },
  };
}
