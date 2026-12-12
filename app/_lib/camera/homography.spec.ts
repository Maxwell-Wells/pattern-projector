import {
  applyH,
  composeH,
  fitHomography,
  invertH,
  residuals,
} from "./homography";

const H = [1.2, 0.1, 30, -0.05, 0.9, 12, 1e-4, 2e-4, 1];
const pts = [
  { x: 0, y: 0 },
  { x: 600, y: 0 },
  { x: 600, y: 400 },
  { x: 0, y: 400 },
  { x: 300, y: 200 },
  { x: 100, y: 350 },
];

describe("homography", () => {
  it("recovers a known homography from exact correspondences", () => {
    const dst = pts.map((p) => applyH(H, p));
    const h = fitHomography(pts, dst);
    for (const p of pts) {
      const a = applyH(h, p);
      const b = applyH(H, p);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6);
    }
  });

  it("works with exactly four points", () => {
    const four = pts.slice(0, 4);
    const h = fitHomography(four, four.map((p) => applyH(H, p)));
    const q = applyH(h, { x: 300, y: 200 });
    const e = applyH(H, { x: 300, y: 200 });
    expect(Math.hypot(q.x - e.x, q.y - e.y)).toBeLessThan(1e-6);
  });

  it("inverts and composes", () => {
    const inv = invertH(H);
    const p = applyH(inv, applyH(H, { x: 123, y: 45 }));
    expect(p.x).toBeCloseTo(123, 6);
    expect(p.y).toBeCloseTo(45, 6);
    const c = composeH(inv, H);
    expect(applyH(c, { x: 7, y: 9 }).x).toBeCloseTo(7, 6);
  });

  it("averages out noise with more than four points", () => {
    let seed = 3;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    };
    const many = [];
    for (let i = 0; i < 40; i++) many.push({ x: rnd() * 1200 + 600, y: rnd() * 800 + 400 });
    const noisy = many.map((p) => {
      const q = applyH(H, p);
      return { x: q.x + rnd() * 0.6, y: q.y + rnd() * 0.6 };
    });
    const h = fitHomography(many, noisy);
    const r = residuals(h, many, noisy);
    expect(Math.max(...r)).toBeLessThan(0.6);
  });

  it("rejects too few points", () => {
    expect(() => fitHomography(pts.slice(0, 3), pts.slice(0, 3))).toThrow();
  });
});
