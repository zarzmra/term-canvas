/**
 * Fragment shaders on CPU (terminal) and GPU (WebGL) from one definition.
 *
 * A shader is `(u, v, time) => [r, g, b]` with u,v in [0,1] (v down) and
 * channels in [0,1]. On the terminal each subpixel is 1-bit, so luminance is
 * thresholded against a Bayer 4x4 ordered-dither matrix to fake smooth
 * gradients; the cell color carries the true RGB average of its lit
 * subpixels. The same math ships as GLSL for the WebGL renderer.
 */
import { BrailleBuffer, type RGB } from "./braille-buffer.ts";
import { clamp, fbm2D } from "./math.ts";

export type ShaderFn = (u: number, v: number, time: number) => readonly [number, number, number];

/** Bayer 4x4 ordered dither thresholds, normalized to (0,1). */
export const BAYER_4X4: readonly (readonly number[])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((n) => (n + 0.5) / 16));

export interface ShaderRenderOptions {
  /** 0 = hard threshold at 0.5 luminance, 1 = full Bayer dithering. Default 1. */
  dither?: number;
  /** Luminance gamma before thresholding. Default 1. */
  gamma?: number;
}

/** Render a shader into a Braille buffer at `time` seconds. */
export function renderShader(
  buffer: BrailleBuffer, shader: ShaderFn, time: number, options: ShaderRenderOptions = {},
): void {
  const dither = clamp(options.dither ?? 1, 0, 1);
  const gamma = options.gamma ?? 1;
  const { width, height, cols, rows } = buffer;
  buffer.clear();
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let rSum = 0, gSum = 0, bSum = 0, lit = 0;
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const x = cx * 2 + dx, y = cy * 4 + dy;
          const [r, g, b] = shader(x / Math.max(1, width - 1), y / Math.max(1, height - 1), time);
          const lum = Math.pow(clamp(0.2126 * r + 0.7152 * g + 0.0722 * b, 0, 1), gamma);
          const threshold = 0.5 + (BAYER_4X4[y & 3]![x & 3]! - 0.5) * dither;
          if (lum > threshold) {
            buffer.setPixel(x, y);
            rSum += clamp(r, 0, 1); gSum += clamp(g, 0, 1); bSum += clamp(b, 0, 1);
            lit++;
          }
        }
      }
      if (lit > 0) {
        const boost = Math.min(8 / Math.max(lit, 4), 1.6); // keep sparse cells vivid
        // Quantize to 32 levels/channel: neighboring cells share ANSI escapes
        // and small frame-to-frame shifts stop dirtying cells in the diff.
        const q = (sum: number): number =>
          Math.min(255, Math.round(((sum / lit) * 255 * boost) / 8) * 8);
        const color: RGB = [q(rSum), q(gSum), q(bSum)];
        buffer.setCellColor(cx, cy, color);
      }
    }
  }
}

// --- Preset shaders (CPU) -------------------------------------------------

export const wavesShader: ShaderFn = (u, v, t) => {
  const x = u * 6.2831, y = v * 6.2831;
  const w = Math.sin(x * 2 + t * 1.7) + Math.sin(y * 3 - t * 1.3) + Math.sin((x + y) * 1.5 + t);
  const n = w / 3 * 0.5 + 0.5;
  return [n * 0.35, n * 0.75, 0.35 + n * 0.65];
};

export const plasmaShader: ShaderFn = (u, v, t) => {
  const n = fbm2D(u * 4 + t * 0.25, v * 4 - t * 0.18, 4) * 0.5 + 0.5;
  return [
    0.5 + 0.5 * Math.sin(6.2831 * (n + t * 0.05)),
    0.5 + 0.5 * Math.sin(6.2831 * (n + 0.33)),
    0.5 + 0.5 * Math.sin(6.2831 * (n + 0.67)),
  ];
};

export const gradientShader: ShaderFn = (u, v) => [u, v, 1 - u * v];

// --- GLSL equivalents ------------------------------------------------------

/** Vertex shader shared by every WebGL program in this library. */
export const VERTEX_GLSL = `#version 300 es
layout(location=0) in vec2 a_pos;
out vec2 v_uv;
void main(){ v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }`;

/** Wrap a GLSL fragment body `vec3 shade(vec2 uv, float time)` into a program. */
export function fragmentGLSL(body: string): string {
  return `#version 300 es
precision highp float;
in vec2 v_uv;
uniform float u_time;
out vec4 o_color;
${body}
void main(){ vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y); o_color = vec4(shade(uv, u_time), 1.0); }`;
}

export const WAVES_GLSL = fragmentGLSL(`
vec3 shade(vec2 uv, float t){
  float x = uv.x * 6.2831, y = uv.y * 6.2831;
  float w = sin(x*2.0 + t*1.7) + sin(y*3.0 - t*1.3) + sin((x+y)*1.5 + t);
  float n = w/3.0*0.5 + 0.5;
  return vec3(n*0.35, n*0.75, 0.35 + n*0.65);
}`);

export const PLASMA_GLSL = fragmentGLSL(`
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
             mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*noise(p); p*=2.0; a*=0.5; } return s; }
vec3 shade(vec2 uv, float t){
  float n = fbm(uv*4.0 + vec2(t*0.25, -t*0.18));
  return 0.5 + 0.5*cos(6.2831*(n + vec3(0.0, 0.33, 0.67) + t*0.05));
}`);
