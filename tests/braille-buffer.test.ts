import { test } from "node:test";
import assert from "node:assert/strict";
import { BrailleBuffer, BRAILLE_BITS } from "../src/core/braille-buffer.ts";

test("bit masks match the Unicode Braille layout", () => {
  assert.deepEqual(BRAILLE_BITS, [
    [0x01, 0x08],
    [0x02, 0x10],
    [0x04, 0x20],
    [0x40, 0x80],
  ]);
});

test("each subpixel sets exactly its bit and char", () => {
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const buf = new BrailleBuffer(1, 1);
      buf.setPixel(dx, dy);
      assert.equal(buf.cellBits(0, 0), BRAILLE_BITS[dy]![dx]);
      assert.equal(buf.cellChar(0, 0), String.fromCharCode(0x2800 + BRAILLE_BITS[dy]![dx]!));
      assert.equal(buf.getPixel(dx, dy), true);
    }
  }
});

test("full cell is U+28FF, empty cell is U+2800", () => {
  const buf = new BrailleBuffer(2, 1);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) buf.setPixel(x, y);
  assert.equal(buf.cellChar(0, 0), "⣿");
  assert.equal(buf.cellChar(1, 0), "⠀");
});

test("out-of-bounds pixels are ignored, unset works", () => {
  const buf = new BrailleBuffer(2, 2);
  buf.setPixel(-1, 0); buf.setPixel(99, 99); buf.setPixel(0, -5);
  assert.equal(buf.toString(), "⠀⠀\n⠀⠀");
  buf.setPixel(3, 7);
  assert.equal(buf.getPixel(3, 7), true);
  buf.unsetPixel(3, 7);
  assert.equal(buf.getPixel(3, 7), false);
});

test("ANSI output carries TrueColor escapes and reset", () => {
  const buf = new BrailleBuffer(1, 1);
  buf.setPixel(0, 0, [255, 128, 0]);
  const ansi = buf.toANSI();
  assert.ok(ansi.includes("\x1b[38;2;255;128;0m"));
  assert.ok(ansi.endsWith("\x1b[0m"));
});

test("diffing: first frame paints, identical frame emits nothing", () => {
  const buf = new BrailleBuffer(4, 2);
  buf.setPixel(0, 0, [255, 0, 0]);
  const first = buf.diffANSI();
  assert.ok(first.length > 0);
  assert.equal(buf.changedCells(), 0);
  assert.equal(buf.diffANSI(), "");
});

test("diffing: only changed cells are emitted, addressed absolutely", () => {
  const buf = new BrailleBuffer(10, 5);
  buf.diffANSI(); // baseline
  buf.setPixel(6, 8, [0, 255, 0]); // cell col 3, row 2
  assert.equal(buf.changedCells(), 1);
  const diff = buf.diffANSI();
  assert.ok(diff.includes("\x1b[3;4H"), diff);
  assert.ok(diff.includes("\x1b[38;2;0;255;0m"));
  // One cell + escapes, far smaller than a full 10x5 frame.
  assert.ok(Buffer.byteLength(diff) < 60);
});

test("diffing: color-only change is detected", () => {
  const buf = new BrailleBuffer(2, 1);
  buf.setPixel(0, 0, [255, 0, 0]);
  buf.diffANSI();
  buf.setCellColor(0, 0, [0, 0, 255]);
  assert.equal(buf.changedCells(), 1);
});

test("invalidate forces full repaint", () => {
  const buf = new BrailleBuffer(3, 1);
  buf.diffANSI();
  assert.equal(buf.diffANSI(), "");
  buf.invalidate();
  assert.ok(buf.diffANSI().length > 0);
});

test("invalid dimensions throw", () => {
  assert.throws(() => new BrailleBuffer(0, 4), RangeError);
  assert.throws(() => new BrailleBuffer(4, -1), RangeError);
  assert.throws(() => new BrailleBuffer(2.5, 4), RangeError);
});
