/** Small vector/matrix helpers and deterministic Perlin noise. No dependencies. */

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
/** Row-major 3x3 matrix, suitable for 2D affine transforms in homogeneous coordinates. */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const vec2 = {
  add: (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]],
  sub: (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]],
  scale: (a: Vec2, s: number): Vec2 => [a[0] * s, a[1] * s],
  dot: (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1],
  length: (a: Vec2): number => Math.hypot(a[0], a[1]),
  normalize: (a: Vec2): Vec2 => {
    const l = Math.hypot(a[0], a[1]) || 1;
    return [a[0] / l, a[1] / l];
  },
  rotate: (a: Vec2, rad: number): Vec2 => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [a[0] * c - a[1] * s, a[0] * s + a[1] * c];
  },
};

export const vec3 = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  length: (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  rotateX: (a: Vec3, rad: number): Vec3 => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [a[0], a[1] * c - a[2] * s, a[1] * s + a[2] * c];
  },
  rotateY: (a: Vec3, rad: number): Vec3 => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [a[0] * c + a[2] * s, a[1], -a[0] * s + a[2] * c];
  },
  rotateZ: (a: Vec3, rad: number): Vec3 => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [a[0] * c - a[1] * s, a[0] * s + a[1] * c, a[2]];
  },
};

export const mat3 = {
  identity: (): Mat3 => [1, 0, 0, 0, 1, 0, 0, 0, 1],
  translate: (x: number, y: number): Mat3 => [1, 0, x, 0, 1, y, 0, 0, 1],
  scale: (x: number, y: number): Mat3 => [x, 0, 0, 0, y, 0, 0, 0, 1],
  rotate: (rad: number): Mat3 => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  },
  multiply: (a: Mat3, b: Mat3): Mat3 => {
    const o = new Array<number>(9);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++)
        o[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!;
    return o as unknown as Mat3;
  },
  apply: (m: Mat3, p: Vec2): Vec2 => [
    m[0] * p[0] + m[1] * p[1] + m[2],
    m[3] * p[0] + m[4] * p[1] + m[5],
  ],
};

// Improved Perlin noise (Ken Perlin's reference permutation), deterministic.
const PERM = new Uint8Array(512);
{
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let seed = 0x9e3779b9;
  const rand = (): number => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = p[i]!; p[i] = p[j]!; p[j] = t;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]!;
}
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h: number, x: number, y: number): number => {
  switch (h & 7) {
    case 0: return x + y;
    case 1: return x - y;
    case 2: return -x + y;
    case 3: return -x - y;
    case 4: return x;
    case 5: return -x;
    case 6: return y;
    default: return -y;
  }
};

/** 2D Perlin noise in roughly [-1, 1]. Same input always yields same output. */
export function noise2D(x: number, y: number): number {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
  x -= Math.floor(x); y -= Math.floor(y);
  const u = fade(x), v = fade(y);
  const aa = PERM[PERM[X]! + Y]!, ab = PERM[PERM[X]! + Y + 1]!;
  const ba = PERM[PERM[X + 1]! + Y]!, bb = PERM[PERM[X + 1]! + Y + 1]!;
  return lerp(
    lerp(grad(aa, x, y), grad(ba, x - 1, y), u),
    lerp(grad(ab, x, y - 1), grad(bb, x - 1, y - 1), u),
    v,
  ) * Math.SQRT1_2;
}

/** Fractal Brownian motion over noise2D. */
export function fbm2D(x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, y * freq);
    norm += amp;
    amp *= 0.5; freq *= 2;
  }
  return sum / norm;
}
