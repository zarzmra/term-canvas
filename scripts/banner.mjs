// Generates assets/banner.svg: a continuous cubic Bezier (left) sampled into
// a 2x4 Braille subpixel matrix (right), drawn as dot grid + cell outlines.
import { writeFileSync } from "node:fs";

const W = 960, H = 320;
const p0 = [60, 240], p1 = [220, 40], p2 = [420, 300], p3 = [560, 110];
const cubic = (t) => {
  const u = 1 - t;
  return [
    u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
    u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
  ];
};
const path = Array.from({ length: 101 }, (_, i) => cubic(i / 100))
  .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");

// Braille sampling of the same curve: cells of 2x4 subpixels over the right half.
const cols = 26, rows = 9, cellW = 13, cellH = 26, ox = 610, oy = 45;
const subW = cellW / 2, subH = cellH / 4;
const lit = new Set();
for (let i = 0; i <= 400; i++) {
  const t = i / 400;
  const u = 1 - t;
  // Map curve space (60..560, 40..300) into the braille grid.
  const cx = u ** 3 * 0 + 3 * u * u * t * 0.32 + 3 * u * t * t * 0.72 + t ** 3 * 1;
  const cy = u ** 3 * 0.77 + 3 * u * u * t * 0.0 + 3 * u * t * t * 1.0 + t ** 3 * 0.27;
  const px = Math.round(cx * (cols * 2 - 1)), py = Math.round(cy * (rows * 4 - 1));
  lit.add(`${px},${py}`);
}
let cells = "", dotsOn = "", dotsOff = "";
for (let r = 0; r < rows; r++)
  for (let c = 0; c < cols; c++)
    cells += `<rect x="${ox + c * cellW}" y="${oy + r * cellH}" width="${cellW}" height="${cellH}"/>`;
for (let y = 0; y < rows * 4; y++)
  for (let x = 0; x < cols * 2; x++) {
    const on = lit.has(`${x},${y}`);
    const seg = `M${(ox + x * subW + subW / 2).toFixed(1)} ${(oy + y * subH + subH / 2).toFixed(1)}h.01`;
    if (on) dotsOn += seg; else dotsOff += seg;
  }
const anchors = [p0, p1, p2, p3]
  .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#09090B" stroke="#FF8A8A" stroke-width="2"/>`).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#09090B"/>
<path d="M${p0} L${p1} M${p2} L${p3}" stroke="#3A3A40" stroke-width="1" stroke-dasharray="4 4" fill="none"/>
<path d="${path}" stroke="#F5F5F2" stroke-width="2.5" fill="none" stroke-linecap="round"/>
${anchors}
<g fill="none" stroke="#232327" stroke-width="1">${cells}</g>
<path d="${dotsOff}" stroke="#2A2A2E" stroke-width="2.2" stroke-linecap="round"/>
<path d="${dotsOn}" stroke="#7EE2B8" stroke-width="5.2" stroke-linecap="round"/>
<text x="60" y="300" font-family="ui-monospace,Menlo,monospace" font-size="15" fill="#9A9A95">cubic Bezier, continuous</text>
<text x="${ox}" y="300" font-family="ui-monospace,Menlo,monospace" font-size="15" fill="#9A9A95">2x4 Braille subpixels, U+2800</text>
<text x="60" y="42" font-family="ui-monospace,Menlo,monospace" font-size="26" font-weight="600" fill="#F5F5F2">term-canvas</text>
</svg>
`;
writeFileSync(new URL("../assets/banner.svg", import.meta.url), svg);
console.log(`banner.svg ${svg.length} bytes`);
