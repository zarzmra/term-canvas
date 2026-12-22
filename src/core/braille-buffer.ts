/**
 * Braille subpixel framebuffer.
 *
 * Each terminal cell maps a 2x4 matrix of subpixels onto one Unicode Braille
 * character (U+2800..U+28FF). Bit layout, per the Unicode standard:
 *
 *        col 0   col 1
 * row 0   0x01    0x08
 * row 1   0x02    0x10
 * row 2   0x04    0x20
 * row 3   0x40    0x80
 *
 * Color is stored per cell (one RGB triple) and emitted as ANSI TrueColor.
 * Rendering is differential: only cells whose bits or color changed since the
 * previous frame are written to stdout, addressed with absolute cursor moves.
 */

export type RGB = readonly [number, number, number];

/** Bit mask for subpixel (dx in 0..1, dy in 0..3), indexed [dy][dx]. */
export const BRAILLE_BITS: readonly (readonly [number, number])[] = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
];

const clampByte = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

export class BrailleBuffer {
  readonly cols: number;
  readonly rows: number;
  /** Subpixel dimensions: cols*2 by rows*4. */
  readonly width: number;
  readonly height: number;
  private bits: Uint8Array;
  private colors: Uint8Array; // RGB per cell
  private prevBits: Uint8Array;
  private prevColors: Uint8Array;
  private hasPrev = false;

  constructor(cols: number, rows: number) {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0)
      throw new RangeError(`BrailleBuffer: cols and rows must be positive integers, got ${cols}x${rows}`);
    this.cols = cols;
    this.rows = rows;
    this.width = cols * 2;
    this.height = rows * 4;
    this.bits = new Uint8Array(cols * rows);
    this.colors = new Uint8Array(cols * rows * 3);
    this.prevBits = new Uint8Array(cols * rows);
    this.prevColors = new Uint8Array(cols * rows * 3);
  }

  clear(): void {
    this.bits.fill(0);
    this.colors.fill(0);
  }

  /** Force the next diff to repaint every cell. */
  invalidate(): void {
    this.hasPrev = false;
  }

  setPixel(x: number, y: number, color?: RGB): void {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const cell = (y >> 2) * this.cols + (x >> 1);
    this.bits[cell]! |= BRAILLE_BITS[y & 3]![x & 1]!;
    if (color) this.setCellColor(x >> 1, y >> 2, color);
  }

  unsetPixel(x: number, y: number): void {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const cell = (y >> 2) * this.cols + (x >> 1);
    this.bits[cell]! &= ~BRAILLE_BITS[y & 3]![x & 1]!;
  }

  getPixel(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const cell = (y >> 2) * this.cols + (x >> 1);
    return (this.bits[cell]! & BRAILLE_BITS[y & 3]![x & 1]!) !== 0;
  }

  setCellColor(col: number, row: number, color: RGB): void {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return;
    const i = (row * this.cols + col) * 3;
    this.colors[i] = clampByte(color[0]);
    this.colors[i + 1] = clampByte(color[1]);
    this.colors[i + 2] = clampByte(color[2]);
  }

  cellBits(col: number, row: number): number {
    return this.bits[row * this.cols + col] ?? 0;
  }

  cellChar(col: number, row: number): string {
    return String.fromCharCode(0x2800 + this.cellBits(col, row));
  }

  /** Plain-text frame (no ANSI), rows joined by newlines. */
  toString(): string {
    const lines: string[] = [];
    for (let r = 0; r < this.rows; r++) {
      let line = "";
      for (let c = 0; c < this.cols; c++) line += this.cellChar(c, r);
      lines.push(line);
    }
    return lines.join("\n");
  }

  /** Full ANSI TrueColor frame, cursor-home first. */
  toANSI(): string {
    let out = "\x1b[H";
    let last = "";
    for (let r = 0; r < this.rows; r++) {
      if (r > 0) out += "\r\n";
      for (let c = 0; c < this.cols; c++) {
        const i = (r * this.cols + c) * 3;
        const esc = `\x1b[38;2;${this.colors[i]};${this.colors[i + 1]};${this.colors[i + 2]}m`;
        if (esc !== last) { out += esc; last = esc; }
        out += this.cellChar(c, r);
      }
    }
    return out + "\x1b[0m";
  }

  /**
   * Differential frame: absolute cursor moves + TrueColor escapes only for
   * cells that changed since the last diff/full render. Consecutive changed
   * cells in a row are emitted as one run. Returns "" when nothing changed.
   */
  diffANSI(): string {
    let out = "";
    let lastColor = "";
    for (let r = 0; r < this.rows; r++) {
      let c = 0;
      while (c < this.cols) {
        if (!this.cellChanged(c, r)) { c++; continue; }
        out += `\x1b[${r + 1};${c + 1}H`;
        while (c < this.cols && this.cellChanged(c, r)) {
          const i = (r * this.cols + c) * 3;
          const esc = `\x1b[38;2;${this.colors[i]};${this.colors[i + 1]};${this.colors[i + 2]}m`;
          if (esc !== lastColor) { out += esc; lastColor = esc; }
          out += this.cellChar(c, r);
          c++;
        }
      }
    }
    this.prevBits.set(this.bits);
    this.prevColors.set(this.colors);
    this.hasPrev = true;
    return out ? out + "\x1b[0m" : "";
  }

  /** Number of cells that differ from the previous frame. */
  changedCells(): number {
    let n = 0;
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++)
        if (this.cellChanged(c, r)) n++;
    return n;
  }

  private cellChanged(col: number, row: number): boolean {
    if (!this.hasPrev) return true;
    const cell = row * this.cols + col;
    if (this.bits[cell] !== this.prevBits[cell]) return true;
    const i = cell * 3;
    return (
      this.colors[i] !== this.prevColors[i] ||
      this.colors[i + 1] !== this.prevColors[i + 1] ||
      this.colors[i + 2] !== this.prevColors[i + 2]
    );
  }
}
