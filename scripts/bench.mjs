// Real benchmarks against the built bundle. Run: npm run build && npm run bench
import { statSync } from "node:fs";
import { BrailleBuffer, renderShader, wavesShader, plasmaShader, cubicBezier } from "../dist/index.js";

function bench(name, cols, rows, frames, draw) {
  const buf = new BrailleBuffer(cols, rows);
  let diffBytes = 0, fullBytes = 0;
  const start = performance.now();
  for (let f = 0; f < frames; f++) {
    draw(buf, f / 60);
    diffBytes += Buffer.byteLength(buf.diffANSI());
    fullBytes += Buffer.byteLength(buf.toANSI());
  }
  const ms = performance.now() - start;
  return {
    name, size: `${cols}x${rows}`,
    fps: Math.round((frames / ms) * 1000),
    msPerFrame: Number((ms / frames).toFixed(3)),
    diffBytesPerFrame: Math.round(diffBytes / frames),
    fullBytesPerFrame: Math.round(fullBytes / frames),
  };
}

const results = [
  bench("waves shader", 100, 30, 300, (b, t) => renderShader(b, wavesShader, t)),
  bench("plasma shader", 100, 30, 300, (b, t) => renderShader(b, plasmaShader, t)),
  bench("waves shader", 160, 45, 300, (b, t) => renderShader(b, wavesShader, t)),
  bench("bezier scene", 100, 30, 600, (b, t) => {
    b.clear();
    const w = b.width, h = b.height;
    cubicBezier((x, y) => b.setPixel(x, y, [120, 255, 170]),
      [w * 0.06, h * 0.75 + Math.sin(t * 1.4) * h * 0.12],
      [w * 0.35, h * 0.08], [w * 0.65, h * 0.92],
      [w * 0.94, h * 0.3 + Math.cos(t * 1.4) * h * 0.12], 0.35);
  }),
];
console.table(results);
for (const f of ["dist/index.js", "dist/index.cjs", "dist/shaders.js", "dist/web.js", "dist/cli.js"]) {
  try { console.log(f, (statSync(new URL(`../${f}`, import.meta.url)).size / 1024).toFixed(2), "KB"); }
  catch { /* not built */ }
}
const chunk = statSync(new URL("../dist/index.js", import.meta.url)).size;
console.log("node", process.version, "heapMB", (process.memoryUsage().heapUsed / 1048576).toFixed(1), "indexBytes", chunk);
