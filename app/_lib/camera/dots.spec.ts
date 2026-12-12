import { detectDot, dotGrid } from "./dots";
import { addDot, cloneGray } from "./synthetic";
import { makeGray } from "./gray";

function noisy(seed: number) {
  const g = makeGray(320, 240);
  let s = seed;
  for (let i = 0; i < g.data.length; i++) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    g.data[i] = 60 + (s / 4294967296) * 6;
  }
  return g;
}

describe("detectDot", () => {
  it("finds a dot centroid to well under a pixel", () => {
    const dark = noisy(1);
    const frame = cloneGray(noisy(2));
    addDot(frame, { x: 101.37, y: 77.81 }, 5, 140);
    const r = detectDot(frame, dark);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Math.abs(r.dot.centroid.x - 101.37)).toBeLessThan(0.15);
      expect(Math.abs(r.dot.centroid.y - 77.81)).toBeLessThan(0.15);
    }
  });

  it("reports none for an unchanged frame", () => {
    const r = detectDot(noisy(5), noisy(6));
    expect(r.ok).toBe(false);
  });

  it("flags two competing blobs as ambiguous", () => {
    const dark = noisy(1);
    const frame = cloneGray(noisy(2));
    addDot(frame, { x: 60, y: 60 }, 5, 120);
    addDot(frame, { x: 220, y: 150 }, 5, 120);
    const r = detectDot(frame, dark);
    expect(r).toEqual({ ok: false, reason: "ambiguous" });
  });

  it("builds an inset grid", () => {
    const g = dotGrid(1000, 800, 4, 4, 0.1);
    expect(g).toHaveLength(16);
    expect(g[0]).toEqual({ x: 100, y: 80 });
    expect(g[15].x).toBeCloseTo(900, 6);
    expect(g[15].y).toBeCloseTo(720, 6);
  });
});
