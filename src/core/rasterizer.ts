/**
 * Classic rasterization algorithms, from scratch. Every primitive takes a
 * `plot(x, y)` callback in subpixel coordinates, so the same code drives the
 * Braille buffer, a canvas, or a test collector.
 */
import type { Vec2 } from "./math.ts";

export type Plot = (x: number, y: number) => void;

/** Bresenham line, all octants, integer arithmetic. Endpoints inclusive. */
export function line(plot: Plot, x0: number, y0: number, x1: number, y1: number): void {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    plot(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

/** Midpoint circle algorithm, 8-way symmetry. */
export function circle(plot: Plot, cx: number, cy: number, r: number): void {
  cx = Math.round(cx); cy = Math.round(cy); r = Math.round(r);
  if (r < 0) return;
  let x = r, y = 0, err = 1 - r;
  while (x >= y) {
    plot(cx + x, cy + y); plot(cx - x, cy + y); plot(cx + x, cy - y); plot(cx - x, cy - y);
    plot(cx + y, cy + x); plot(cx - y, cy + x); plot(cx + y, cy - x); plot(cx - y, cy - x);
    y++;
    if (err < 0) err += 2 * y + 1;
    else { x--; err += 2 * (y - x) + 1; }
  }
}

/** Filled circle via horizontal spans of the midpoint outline. */
export function fillCircle(plot: Plot, cx: number, cy: number, r: number): void {
  cx = Math.round(cx); cy = Math.round(cy); r = Math.round(r);
  for (let y = -r; y <= r; y++) {
    const span = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
    for (let x = -span; x <= span; x++) plot(cx + x, cy + y);
  }
}

export function rect(plot: Plot, x: number, y: number, w: number, h: number): void {
  line(plot, x, y, x + w - 1, y);
  line(plot, x + w - 1, y, x + w - 1, y + h - 1);
  line(plot, x + w - 1, y + h - 1, x, y + h - 1);
  line(plot, x, y + h - 1, x, y);
}

export function fillRect(plot: Plot, x: number, y: number, w: number, h: number): void {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) plot(x + i, y + j);
}

const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const flatness = (p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2): number => {
  // Max distance of control points from the chord, squared-ish (cheap bound).
  const ux = 3 * p1[0] - 2 * p0[0] - p3[0], uy = 3 * p1[1] - 2 * p0[1] - p3[1];
  const vx = 3 * p2[0] - 2 * p3[0] - p0[0], vy = 3 * p2[1] - 2 * p3[1] - p0[1];
  return Math.max(ux * ux, vx * vx) + Math.max(uy * uy, vy * vy);
};

/**
 * Cubic Bezier by adaptive De Casteljau subdivision: split at t=0.5 until
 * the control polygon is flat within `tolerance` subpixels, then draw chords
 * with Bresenham. Returns the polyline points (also plotted).
 */
export function cubicBezier(
  plot: Plot, p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, tolerance = 0.5,
): Vec2[] {
  const pts: Vec2[] = [p0];
  const tol2 = 16 * tolerance * tolerance;
  const subdivide = (a: Vec2, b: Vec2, c: Vec2, d: Vec2, depth: number): void => {
    if (depth >= 16 || flatness(a, b, c, d) <= tol2) { pts.push(d); return; }
    const ab = mid(a, b), bc = mid(b, c), cd = mid(c, d);
    const abc = mid(ab, bc), bcd = mid(bc, cd);
    const m = mid(abc, bcd);
    subdivide(a, ab, abc, m, depth + 1);
    subdivide(m, bcd, cd, d, depth + 1);
  };
  subdivide(p0, p1, p2, p3, 0);
  for (let i = 1; i < pts.length; i++)
    line(plot, pts[i - 1]![0], pts[i - 1]![1], pts[i]![0], pts[i]![1]);
  return pts;
}

/** Quadratic Bezier, degree-elevated to cubic and subdivided the same way. */
export function quadBezier(plot: Plot, p0: Vec2, p1: Vec2, p2: Vec2, tolerance = 0.5): Vec2[] {
  const c1: Vec2 = [p0[0] + (2 / 3) * (p1[0] - p0[0]), p0[1] + (2 / 3) * (p1[1] - p0[1])];
  const c2: Vec2 = [p2[0] + (2 / 3) * (p1[0] - p2[0]), p2[1] + (2 / 3) * (p1[1] - p2[1])];
  return cubicBezier(plot, p0, c1, c2, p2, tolerance);
}

/** Point on a cubic Bezier at t, via De Casteljau evaluation. */
export function cubicPoint(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const l = (a: Vec2, b: Vec2): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const ab = l(p0, p1), bc = l(p1, p2), cd = l(p2, p3);
  return l(l(ab, bc), l(bc, cd));
}

/** Polygon outline. */
export function polygon(plot: Plot, points: readonly Vec2[]): void {
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    line(plot, a[0], a[1], b[0], b[1]);
  }
}

/**
 * Scanline polygon fill (even-odd): for each row, intersect all edges,
 * sort crossings, fill between pairs.
 */
export function fillPolygon(plot: Plot, points: readonly Vec2[]): void {
  if (points.length < 3) return;
  let minY = Infinity, maxY = -Infinity;
  for (const p of points) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  const y0 = Math.ceil(minY), y1 = Math.floor(maxY);
  for (let y = y0; y <= y1; y++) {
    const crossings: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!, b = points[(i + 1) % points.length]!;
      if (a[1] === b[1]) continue;
      const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
      if (y < lo || y >= hi) continue;
      crossings.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    crossings.sort((m, n) => m - n);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const xa = Math.round(crossings[i]!), xb = Math.round(crossings[i + 1]!);
      for (let x = xa; x <= xb; x++) plot(x, y);
    }
  }
}
