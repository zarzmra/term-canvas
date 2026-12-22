/**
 * Playground source (TypeScript). The deployable playground/index.html is a
 * single static file with the same logic inlined so it works from file://
 * and Cloudflare Pages without a build step; keep both in sync.
 */
import { BrailleBuffer } from "../src/core/braille-buffer.ts";
import { renderShader, wavesShader, type ShaderFn } from "../src/core/shader.ts";

export interface PlaygroundState {
  cols: number;
  dither: number;
  speed: number;
  shader: ShaderFn;
}

export function renderBraillePreview(state: PlaygroundState, time: number): string {
  const rows = Math.max(8, Math.round(state.cols * 0.32));
  const buffer = new BrailleBuffer(state.cols, rows);
  renderShader(buffer, state.shader, time, { dither: state.dither });
  return buffer.toString();
}

export const DEFAULT_SHADER: ShaderFn = wavesShader;
