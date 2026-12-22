import { test } from "node:test";
import assert from "node:assert/strict";
import { BrailleBuffer } from "../src/core/braille-buffer.ts";
import { renderShader, BAYER_4X4, wavesShader, fragmentGLSL } from "../src/core/shader.ts";
import { noise2D, fbm2D, vec3, mat3 } from "../src/core/math.ts";

test("Bayer matrix is a permutation of thresholds in (0,1)", () => {
  const flat = BAYER_4X4.flat();
  assert.equal(flat.length, 16);
  assert.equal(new Set(flat).size, 16);
  for (const v of flat) assert.ok(v > 0 && v < 1);
});

test("dithering: mid-gray lights about half the subpixels", () => {
  const buf = new BrailleBuffer(20, 10);
  renderShader(buf, () => [0.5, 0.5, 0.5], 0);
  let lit = 0;
  for (let y = 0; y < buf.height; y++)
    for (let x = 0; x < buf.width; x++) if (buf.getPixel(x, y)) lit++;
  const ratio = lit / (buf.width * buf.height);
  assert.ok(ratio > 0.4 && ratio < 0.6, `ratio ${ratio}`);
});

test("dithering off: mid-gray is all-or-nothing", () => {
  const buf = new BrailleBuffer(10, 5);
  renderShader(buf, () => [0.6, 0.6, 0.6], 0, { dither: 0 });
  let lit = 0;
  for (let y = 0; y < buf.height; y++)
    for (let x = 0; x < buf.width; x++) if (buf.getPixel(x, y)) lit++;
  assert.equal(lit, buf.width * buf.height);
});

test("black shader lights nothing, white lights everything", () => {
  const buf = new BrailleBuffer(6, 3);
  renderShader(buf, () => [0, 0, 0], 0);
  assert.equal(buf.toString().replaceAll("\n", ""), "⠀".repeat(18));
  renderShader(buf, () => [1, 1, 1], 0);
  assert.equal(buf.toString().replaceAll("\n", ""), "⣿".repeat(18));
});

test("waves shader output stays in [0,1] and animates", () => {
  for (let i = 0; i <= 10; i++)
    for (let j = 0; j <= 10; j++) {
      const [r, g, b] = wavesShader(i / 10, j / 10, 1.23);
      for (const c of [r, g, b]) assert.ok(c >= 0 && c <= 1);
    }
  assert.notDeepEqual(wavesShader(0.3, 0.4, 0), wavesShader(0.3, 0.4, 2));
});

test("fragmentGLSL wraps body with version, uniforms, flipped v", () => {
  const src = fragmentGLSL("vec3 shade(vec2 uv, float t){ return vec3(uv, 0.5); }");
  assert.ok(src.startsWith("#version 300 es"));
  assert.ok(src.includes("uniform float u_time"));
  assert.ok(src.includes("1.0 - v_uv.y"));
});

test("Perlin noise deterministic, bounded, continuous", () => {
  assert.equal(noise2D(3.7, 9.1), noise2D(3.7, 9.1));
  for (let i = 0; i < 200; i++) {
    const v = noise2D(i * 0.37, i * 0.91);
    assert.ok(v >= -1.01 && v <= 1.01, `${v}`);
  }
  assert.ok(Math.abs(noise2D(5.001, 5) - noise2D(5, 5)) < 0.01);
  assert.ok(Math.abs(fbm2D(2.2, 3.3)) <= 1.01);
});

test("vec3 cross/rotate and mat3 compose", () => {
  assert.deepEqual(vec3.cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  const rotated = vec3.rotateZ([1, 0, 0], Math.PI / 2);
  assert.ok(Math.abs(rotated[0]) < 1e-12 && Math.abs(rotated[1] - 1) < 1e-12);
  const m = mat3.multiply(mat3.translate(10, 20), mat3.scale(2, 3));
  assert.deepEqual(mat3.apply(m, [1, 1]), [12, 23]);
});
