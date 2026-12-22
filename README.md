# term-canvas

![term-canvas: a continuous cubic Bezier sampled into a 2x4 Braille subpixel matrix](assets/banner.svg)

A zero-dependency 2D/shader engine in pure TypeScript with two outputs from
the same scene: a **Unicode Braille + ANSI TrueColor terminal rasterizer**
and an **HTML5 Canvas / WebGL2 renderer** for the browser. Every algorithm
is implemented from scratch — no `canvas`, `three`, `chalk`, or `blessed`.

- Each terminal cell is a 2x4 matrix of subpixels (U+2800–U+28FF), so a
  100x30 terminal is a 200x120 pixel framebuffer.
- Differential rendering: only cells that changed since the last frame are
  written to stdout, addressed with absolute cursor moves. No flicker.
- Fragment shaders as `(u, v, time) => [r, g, b]`, with Bayer 4x4 ordered
  dithering on the terminal and an equivalent GLSL program on the GPU.
- Bresenham lines, midpoint circles, adaptive De Casteljau Beziers,
  scanline polygon fill, Perlin/fBm noise, vec2/vec3/mat3 helpers.

## Install

```sh
npm install @zarzmra/term-canvas
```

## Quick start

```ts
import { BrailleBuffer, renderShader, wavesShader } from "@zarzmra/term-canvas";

const buffer = new BrailleBuffer(100, 30); // cells; 200x120 subpixels
const start = performance.now();

setInterval(() => {
  renderShader(buffer, wavesShader, (performance.now() - start) / 1000);
  process.stdout.write(buffer.diffANSI()); // only changed cells
}, 1000 / 60);
```

Vector drawing uses a `plot` callback, so primitives compose with any target:

```ts
import { BrailleBuffer, cubicBezier, circle, fillPolygon } from "@zarzmra/term-canvas";

const buffer = new BrailleBuffer(80, 24);
const plot = (x: number, y: number) => buffer.setPixel(x, y, [120, 255, 170]);

cubicBezier(plot, [4, 80], [60, 4], [100, 92], [156, 30], 0.35);
circle(plot, 80, 48, 20);
fillPolygon(plot, [[10, 90], [40, 60], [70, 90]]);
process.stdout.write(buffer.toANSI());
```

Browser (WebGL2, Canvas2D fallback):

```ts
import { createWebRenderer } from "@zarzmra/term-canvas/web";
import { WAVES_GLSL, wavesShader } from "@zarzmra/term-canvas/shaders";

const renderer = createWebRenderer(document.querySelector("canvas")!, {
  fragment: WAVES_GLSL,
  cpuShader: wavesShader, // used only if WebGL2 is unavailable
});
requestAnimationFrame(function frame(now) {
  renderer.render(now / 1000);
  requestAnimationFrame(frame);
});
```

## CLI

```sh
npx @zarzmra/term-canvas --demo waves    # also: cube | bezier | plasma
npx @zarzmra/term-canvas --demo cube --headless --frames 120 --cols 100 --rows 30
```

Interactive mode detects the TTY size, hides the cursor, restores the
terminal on Ctrl+C, and shows a live FPS/heap counter. Headless mode renders
a fixed number of frames and prints JSON stats, for CI.

## How it works

**Braille bit mapping.** Unicode Braille patterns encode a 2x4 dot matrix.
The bit for subpixel `(dx, dy)` is not row-major; the layout is:

```
        col 0   col 1
row 0   0x01    0x08
row 1   0x02    0x10
row 2   0x04    0x20
row 3   0x40    0x80
```

The character is `U+2800 + bits`. Color is one RGB triple per cell, emitted
as `\x1b[38;2;R;G;Bm` (ANSI TrueColor).

**Differential frames.** The buffer keeps the previous frame's bits and
colors. `diffANSI()` walks rows, finds runs of changed cells, and emits one
absolute cursor move (`\x1b[row;colH`) plus the run. A mostly-static scene
costs a few hundred bytes per frame instead of a full repaint; see the
benchmark table. Shader colors are quantized to 32 levels per channel so
neighboring cells share escapes and sub-perceptual shifts do not dirty cells.

**Bayer dithering.** A subpixel is 1-bit, so shader luminance is thresholded
against a Bayer 4x4 ordered-dither matrix. Mid-gray lights half the
subpixels in a regular pattern the eye reads as gray; the cell color carries
the average RGB of its lit subpixels.

**Adaptive Beziers.** Cubic curves subdivide by De Casteljau at t=0.5 until
the control polygon's flatness bound is within tolerance, then chords are
drawn with Bresenham. A straight curve costs one segment; a tight curve
costs exactly as many as it needs.

## Benchmarks

Measured on the build machine, Node v24.22.1, render + diff per frame,
300–600 frames per row (`npm run bench` reproduces):

| Scene | Size (cells) | FPS | ms/frame | diff bytes/frame | full repaint bytes/frame |
|---|---|---:|---:|---:|---:|
| waves shader | 100x30 | 156 | 6.40 | 17,331 | 44,813 |
| plasma shader | 100x30 | 107 | 9.39 | 15,142 | 50,796 |
| waves shader | 160x45 | 75 | 13.34 | 41,037 | 90,282 |
| bezier scene | 100x30 | 1,504 | 0.67 | 179 | 9,679 |

Bundle (minified, zero runtime dependencies): ESM entry 5.08 KB plus a
4.32 KB shared chunk, CJS 9.37 KB, CLI 9.30 KB, `@zarzmra/term-canvas/web` 1.69 KB.

Shader scenes change most cells every frame, so diffing saves ~60% of bytes
there and ~98% on vector scenes. All scenes clear 60 FPS at 100x30 on CPU;
the WebGL path is GPU-bound and effectively free.

## API

`@zarzmra/term-canvas` exports `BrailleBuffer`, `BRAILLE_BITS`, rasterizers (`line`,
`circle`, `fillCircle`, `rect`, `fillRect`, `cubicBezier`, `quadBezier`,
`cubicPoint`, `polygon`, `fillPolygon`), math (`vec2`, `vec3`, `mat3`,
`noise2D`, `fbm2D`, `clamp`, `lerp`, `smoothstep`), and shader tools
(`renderShader`, `BAYER_4X4`, `wavesShader`, `plasmaShader`,
`gradientShader`, `fragmentGLSL`, `VERTEX_GLSL`, `WAVES_GLSL`,
`PLASMA_GLSL`). `@zarzmra/term-canvas/shaders` re-exports the shader tools alone;
`@zarzmra/term-canvas/web` exports `createWebRenderer`.

## Playground

`playground/index.html` is a single static file (deployable to Cloudflare
Pages, works from `file://`): the same shader on Canvas and as a live
Braille preview, with resolution, dithering, and speed controls and a live
shader editor. `playground/main.ts` holds the TypeScript source of the same
logic.

## Development

```sh
npm test        # node:test suite
npm run build   # tsup: ESM + CJS + d.ts, CLI bundle
npm run bench   # benchmarks above
npm run banner  # regenerate assets/banner.svg
```

## License

This project is available under the **PolyForm Noncommercial License
1.0.0**. You are free to use it, study it, and send Pull Requests for
personal, educational, or research projects. For commercial use or
enterprise licensing, contact the author directly. See [LICENSE](LICENSE).
