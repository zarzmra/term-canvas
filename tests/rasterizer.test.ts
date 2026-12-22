import { test } from "node:test";
import assert from "node:assert/strict";
import {
  line, circle, fillCircle, cubicBezier, quadBezier, cubicPoint, fillPolygon,
} from "../src/core/rasterizer.ts";

const collect = (): { pts: [number, number][]; plot: (x: number, y: number) => void } => {
  const pts: [number, number][] = [];
  return { pts, plot: (x, y) => pts.push([x, y]) };
};

test("Bresenham horizontal, vertical, diagonal", () => {
  let c = collect(); line(c.plot, 0, 0, 4, 0);
  assert.deepEqual(c.pts, [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]);
  c = collect(); line(c.plot, 2, 3, 2, 0);
  assert.deepEqual(c.pts, [[2, 3], [2, 2], [2, 1], [2, 0]]);
  c = collect(); line(c.plot, 0, 0, 3, 3);
  assert.deepEqual(c.pts, [[0, 0], [1, 1], [2, 2], [3, 3]]);
});

test("Bresenham shallow slope stays within 1px of the true line", () => {
  const c = collect(); line(c.plot, 0, 0, 10, 3);
  assert.equal(c.pts.length, 11);
  for (const [x, y] of c.pts) assert.ok(Math.abs(y - (x * 3) / 10) <= 0.51, `${x},${y}`);
  assert.deepEqual(c.pts[0], [0, 0]);
  assert.deepEqual(c.pts.at(-1), [10, 3]);
});

test("Bresenham single point and reversed direction", () => {
  const c = collect(); line(c.plot, 5, 5, 5, 5);
  assert.deepEqual(c.pts, [[5, 5]]);
  const d = collect(); line(d.plot, 4, 4, 0, 0);
  assert.deepEqual(d.pts, [[4, 4], [3, 3], [2, 2], [1, 1], [0, 0]]);
});

test("midpoint circle hits cardinal points and is symmetric", () => {
  const c = collect(); circle(c.plot, 10, 10, 5);
  const set = new Set(c.pts.map(([x, y]) => `${x},${y}`));
  for (const p of ["15,10", "5,10", "10,15", "10,5"]) assert.ok(set.has(p), p);
  for (const [x, y] of c.pts) {
    const dist = Math.hypot(x - 10, y - 10);
    assert.ok(dist > 4.2 && dist < 5.8, `${x},${y} dist ${dist}`);
    assert.ok(set.has(`${20 - x},${y}`), `mirror x of ${x},${y}`);
    assert.ok(set.has(`${x},${20 - y}`), `mirror y of ${x},${y}`);
  }
});

test("fillCircle covers center and stays inside radius", () => {
  const c = collect(); fillCircle(c.plot, 0, 0, 3);
  const set = new Set(c.pts.map(([x, y]) => `${x},${y}`));
  assert.ok(set.has("0,0") && set.has("3,0") && set.has("0,-3"));
  for (const [x, y] of c.pts) assert.ok(x * x + y * y <= 10);
});

test("cubic Bezier endpoints exact, subdivision adapts to curvature", () => {
  const straight = collect();
  const straightPts = cubicBezier(straight.plot, [0, 0], [10, 0], [20, 0], [30, 0]);
  assert.deepEqual(straightPts[0], [0, 0]);
  assert.deepEqual(straightPts.at(-1), [30, 0]);
  assert.equal(straightPts.length, 2); // flat: no subdivision

  const curved = collect();
  const curvedPts = cubicBezier(curved.plot, [0, 0], [0, 40], [40, 40], [40, 0], 0.25);
  assert.ok(curvedPts.length > 8);
  assert.deepEqual(curvedPts.at(-1), [40, 0]);
});

test("De Casteljau evaluation matches Bernstein form", () => {
  const p0: [number, number] = [0, 0], p1: [number, number] = [10, 30];
  const p2: [number, number] = [40, -10], p3: [number, number] = [50, 20];
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const got = cubicPoint(p0, p1, p2, p3, t);
    const u = 1 - t;
    const ex = u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0];
    const ey = u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1];
    assert.ok(Math.abs(got[0] - ex) < 1e-9 && Math.abs(got[1] - ey) < 1e-9);
  }
});

test("quad Bezier passes through its midpoint formula", () => {
  const c = collect();
  const pts = quadBezier(c.plot, [0, 0], [20, 40], [40, 0], 0.1);
  // Midpoint of quad at t=0.5 is 0.25*p0 + 0.5*p1 + 0.25*p2 = (20, 20).
  const near = pts.some(([x, y]) => Math.abs(x - 20) < 1.5 && Math.abs(y - 20) < 1.5);
  assert.ok(near);
});

test("scanline fill: triangle interior filled, exterior empty", () => {
  const c = collect();
  fillPolygon(c.plot, [[0, 0], [10, 0], [0, 10]]);
  const set = new Set(c.pts.map(([x, y]) => `${x},${y}`));
  assert.ok(set.has("1,1") && set.has("2,2") && set.has("0,5"));
  assert.ok(!set.has("9,9") && !set.has("8,5"));
});

test("scanline fill: concave polygon even-odd", () => {
  const c = collect();
  // Arrow/chevron shape with a notch at (5,5).
  fillPolygon(c.plot, [[0, 0], [10, 0], [10, 10], [5, 5], [0, 10]]);
  const set = new Set(c.pts.map(([x, y]) => `${x},${y}`));
  assert.ok(set.has("5,1")); // top bar filled
  assert.ok(!set.has("5,8")); // notch empty
});
