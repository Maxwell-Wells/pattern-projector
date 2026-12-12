import { runRectify, runTrace, DEFAULT_TRACE } from "./pipeline";
import { createRgba } from "./raster";
import { applyHomography, invertHomography } from "./homography";
import { pathLength } from "./vectorize";

const H_TRUE = [4, 0.3, 100, -0.2, 3.8, 60, 0.0002, 0.0001, 1];
const W = 1400;
const H = 1100;

/** Photo of a table with a 3 mm-wide black outline of a 200x150 mm rectangle at (50,40). */
function photo() {
  const img = createRgba(W, H);
  img.data.fill(255);
  const inv = invertHomography(H_TRUE);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const w = applyHomography(inv, { x: x + 0.5, y: y + 0.5 });
      const dx = Math.min(Math.abs(w.x - 50), Math.abs(w.x - 250));
      const dy = Math.min(Math.abs(w.y - 40), Math.abs(w.y - 190));
      const inX = w.x > 48 && w.x < 252;
      const inY = w.y > 38 && w.y < 192;
      if ((inX && inY) && (dx < 1.5 || dy < 1.5)) {
        const i = (y * W + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 15;
      }
    }
  }
  return img;
}

test("photo -> rectified raster -> traced outline has the real size", () => {
  const references = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const world = { x: 20 + i * 140, y: 10 + j * 100 };
      references.push({ image: applyHomography(H_TRUE, world), world });
    }
  }
  const out = runRectify(
    [{ image: photo(), references, lines: [], lensMode: "none" }],
    150,
  )!;
  expect(out).not.toBeNull();
  expect(out.calibrations[0].rmsMm).toBeLessThan(1e-3);
  const paths = runTrace(out.image, out.dpi, out.bounds, DEFAULT_TRACE);
  const loops = paths.filter((p) => p.closed);
  expect(loops.length).toBeGreaterThanOrEqual(1);
  const biggest = loops.sort((a, b) => pathLength(b) - pathLength(a))[0];
  const xs = biggest.points.map((p) => p.x);
  const ys = biggest.points.map((p) => p.y);
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(197);
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(203);
  expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(147);
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(153);
  expect(Math.min(...xs)).toBeCloseTo(50, -0.3);
});
