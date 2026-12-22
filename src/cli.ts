import { BrailleBuffer, type RGB } from "./core/braille-buffer.ts";
import { cubicBezier, line, circle } from "./core/rasterizer.ts";
import { renderShader, wavesShader, plasmaShader } from "./core/shader.ts";
import { vec3, type Vec3 } from "./core/math.ts";

type Demo = "waves" | "cube" | "bezier" | "plasma";
const DEMOS: Demo[] = ["waves", "cube", "bezier", "plasma"];

function drawCube(buf: BrailleBuffer, t: number): void {
  buf.clear();
  const verts: Vec3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) verts.push([x, y, z]);
  const edges: [number, number][] = [
    [0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3],
    [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7],
  ];
  const cx = buf.width / 2, cy = buf.height / 2;
  const scale = Math.min(buf.width, buf.height * 2) * 0.32;
  const project = (v: Vec3): [number, number] => {
    const r = vec3.rotateX(vec3.rotateY(v, t * 0.9), t * 0.6);
    const f = 3.2 / (3.2 + r[2]);
    return [cx + r[0] * scale * f, cy + r[1] * scale * 0.5 * f];
  };
  const color: RGB = [140, 220, 255];
  for (const [a, b] of edges) {
    const pa = project(verts[a]!), pb = project(verts[b]!);
    line((x, y) => buf.setPixel(x, y, color), pa[0], pa[1], pb[0], pb[1]);
  }
  for (const v of verts) {
    const p = project(v);
    circle((x, y) => buf.setPixel(x, y, [255, 190, 90]), p[0], p[1], 2);
  }
}

function drawBezier(buf: BrailleBuffer, t: number): void {
  buf.clear();
  const w = buf.width, h = buf.height;
  const wave = (phase: number, amp: number): number => Math.sin(t * 1.4 + phase) * amp;
  const p0: [number, number] = [w * 0.06, h * 0.75 + wave(0, h * 0.12)];
  const p1: [number, number] = [w * 0.35, h * 0.08 + wave(1.6, h * 0.18)];
  const p2: [number, number] = [w * 0.65, h * 0.92 + wave(3.1, h * 0.18)];
  const p3: [number, number] = [w * 0.94, h * 0.3 + wave(4.7, h * 0.12)];
  const faint: RGB = [90, 90, 110];
  line((x, y) => buf.setPixel(x, y, faint), p0[0], p0[1], p1[0], p1[1]);
  line((x, y) => buf.setPixel(x, y, faint), p2[0], p2[1], p3[0], p3[1]);
  cubicBezier((x, y) => buf.setPixel(x, y, [120, 255, 170]), p0, p1, p2, p3, 0.35);
  for (const p of [p0, p1, p2, p3])
    circle((x, y) => buf.setPixel(x, y, [255, 120, 140]), p[0], p[1], 2);
}

function drawFrame(buf: BrailleBuffer, demo: Demo, t: number): void {
  if (demo === "waves") renderShader(buf, wavesShader, t);
  else if (demo === "plasma") renderShader(buf, plasmaShader, t);
  else if (demo === "cube") drawCube(buf, t);
  else drawBezier(buf, t);
}

interface Args { demo: Demo; headless: boolean; frames: number; cols: number; rows: number; help: boolean }

function parseArgs(argv: string[]): Args {
  const args: Args = { demo: "waves", headless: false, frames: 120, cols: 0, rows: 0, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--demo") {
      const v = argv[++i] as Demo;
      if (!DEMOS.includes(v)) throw new Error(`--demo must be one of ${DEMOS.join("|")}`);
      args.demo = v;
    } else if (a === "--headless") args.headless = true;
    else if (a === "--frames") args.frames = Math.max(1, Number(argv[++i]) || 120);
    else if (a === "--cols") args.cols = Math.max(10, Number(argv[++i]) || 0);
    else if (a === "--rows") args.rows = Math.max(5, Number(argv[++i]) || 0);
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return args;
}

const HELP = `term-canvas — Braille + ANSI TrueColor terminal renderer

Usage:
  term-canvas --demo [waves|cube|bezier|plasma]
  term-canvas --demo waves --headless --frames 120 --cols 100 --rows 30

Options:
  --demo <name>   Demo scene (default: waves)
  --headless      Render N frames without a TTY, print JSON stats, exit
  --frames <n>    Headless frame count (default: 120)
  --cols <n>      Terminal columns (default: TTY width or 100)
  --rows <n>      Terminal rows (default: TTY height or 30)
  -h, --help      This help
`;

function main(): void {
  let args: Args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n${HELP}`);
    process.exitCode = 2;
    return;
  }
  if (args.help) { process.stdout.write(HELP); return; }

  const isTTY = Boolean(process.stdout.isTTY);
  const cols = args.cols || process.stdout.columns || 100;
  const rows = Math.max(5, (args.rows || process.stdout.rows || 30) - (args.headless ? 0 : 1));
  const buf = new BrailleBuffer(cols, rows);

  if (args.headless || !isTTY) {
    // CI/headless: fixed timestep, measure render+diff cost and byte output.
    let bytes = 0, changed = 0;
    const start = performance.now();
    for (let f = 0; f < args.frames; f++) {
      drawFrame(buf, args.demo, f / 60);
      changed += buf.changedCells();
      bytes += Buffer.byteLength(buf.diffANSI(), "utf8");
    }
    const ms = performance.now() - start;
    process.stdout.write(JSON.stringify({
      demo: args.demo, cols, rows, frames: args.frames,
      fps: Math.round((args.frames / ms) * 1000),
      msPerFrame: Number((ms / args.frames).toFixed(3)),
      bytesPerFrame: Math.round(bytes / args.frames),
      changedCellsPerFrame: Math.round(changed / args.frames),
      heapMB: Number((process.memoryUsage().heapUsed / 1048576).toFixed(2)),
    }) + "\n");
    return;
  }

  const out = process.stdout;
  out.write("\x1b[?25l\x1b[2J"); // hide cursor, clear
  let frames = 0, fps = 0, lastFpsAt = performance.now(), running = true;
  const started = performance.now();
  const restore = (): void => {
    if (!running) return;
    running = false;
    clearInterval(timer);
    out.write(`\x1b[0m\x1b[${rows + 1};1H\x1b[?25h\n`);
  };
  process.on("SIGINT", () => { restore(); process.exit(0); });
  process.on("SIGTERM", () => { restore(); process.exit(0); });

  const timer = setInterval(() => {
    const now = performance.now();
    const t = (now - started) / 1000;
    drawFrame(buf, args.demo, t);
    let frame = buf.diffANSI();
    frames++;
    if (now - lastFpsAt >= 500) {
      fps = Math.round((frames * 1000) / (now - lastFpsAt));
      frames = 0; lastFpsAt = now;
    }
    const heap = (process.memoryUsage().heapUsed / 1048576).toFixed(1);
    frame += `\x1b[${rows + 1};1H\x1b[2K\x1b[38;2;150;150;160mterm-canvas ${args.demo}  ${fps} fps  heap ${heap} MB  Ctrl+C to exit\x1b[0m`;
    out.write(frame);
  }, 1000 / 60);
}

main();
