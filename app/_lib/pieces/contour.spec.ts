import { describe, expect, it } from "@jest/globals";
import {
  Mask,
  createMask,
  detectOutline,
  dilate,
  fillHoles,
  floodFill,
  inkMask,
  isConnected,
  traceOuterContour,
} from "./contour";
import { area, bounds } from "./geometry";

function fromRows(rows: string[]): Mask {
  const m = createMask(rows[0].length, rows.length);
  rows.forEach((r, y) =>
    [...r].forEach((c, x) => (m.data[y * m.width + x] = c === "#" ? 1 : 0)),
  );
  return m;
}

/** Draw a w×h canvas with rectangle outlines (1px ink) */
function drawRects(
  w: number,
  h: number,
  rects: [number, number, number, number][],
  gaps: [number, number][] = [],
): Mask {
  const m = createMask(w, h);
  for (const [x0, y0, x1, y1] of rects) {
    for (let x = x0; x <= x1; x++) {
      m.data[y0 * w + x] = 1;
      m.data[y1 * w + x] = 1;
    }
    for (let y = y0; y <= y1; y++) {
      m.data[y * w + x0] = 1;
      m.data[y * w + x1] = 1;
    }
  }
  for (const [x, y] of gaps) m.data[y * w + x] = 0;
  return m;
}

describe("masks", () => {
  it("thresholds luminance into ink", () => {
    const rgba = new Uint8ClampedArray([
      0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0,
    ]);
    expect(Array.from(inkMask(rgba, 3, 1).data)).toEqual([1, 0, 0]);
  });

  it("dilates with a square kernel", () => {
    const m = fromRows([".....", ".....", "..#..", ".....", "....."]);
    const d = dilate(m, 1);
    expect(d.data.reduce((a, b) => a + b, 0)).toBe(9);
    expect(dilate(m, 0).data).toEqual(m.data);
  });

  it("flood fills and reports border contact", () => {
    const m = fromRows(["#####", "#...#", "#...#", "#####"]);
    const inside = floodFill(m, 2, 1);
    expect(inside.area).toBe(6);
    expect(inside.touchesBorder).toBe(false);
    const open = floodFill(fromRows(["#.###", "#...#", "#####"]), 2, 1);
    expect(open.touchesBorder).toBe(true);
    expect(floodFill(m, 0, 0).area).toBe(0);
  });

  it("fills holes", () => {
    const m = fromRows(["#####", "#...#", "#####"]);
    expect(fillHoles(m).data.every((v) => v === 1)).toBe(true);
  });
});

describe("traceOuterContour", () => {
  it("traces a single pixel", () => {
    expect(traceOuterContour(fromRows(["...", ".#.", "..."]))).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 1, y: 2 },
    ]);
  });

  it("traces an L shape clockwise", () => {
    const c = traceOuterContour(fromRows(["#..", "#..", "###"]));
    expect(c).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 0, y: 3 },
    ]);
    expect(area(c)).toBe(5);
  });

  it("does not jump across diagonal pixels", () => {
    const c = traceOuterContour(fromRows(["#.", ".#"]));
    expect(area(c)).toBe(1);
  });

  it("returns nothing for an empty mask", () => {
    expect(traceOuterContour(createMask(3, 3))).toEqual([]);
  });
});

describe("detectOutline", () => {
  it("finds a closed rectangle, on the outer edge of its line", () => {
    const ink = drawRects(60, 50, [[10, 10, 40, 30]]);
    const r = detectOutline(ink, 20, 20, { gapClose: 1, maxLineWidth: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.outline).toHaveLength(4);
    expect(bounds(r.outline)).toEqual({ x: 10, y: 10, width: 31, height: 21 });
  });

  it("closes small gaps in dashed lines", () => {
    const ink = drawRects(
      60,
      50,
      [[10, 10, 40, 30]],
      [
        [25, 10],
        [26, 10],
      ],
    );
    expect(detectOutline(ink, 20, 20, { gapClose: 0 }).ok).toBe(false);
    const r = detectOutline(ink, 20, 20, { gapClose: 2 });
    expect(r.ok).toBe(true);
  });

  it("ignores marks inside the piece and returns the outer contour of a ring between sizes", () => {
    // Two nested size lines; click between them → the larger size's outline.
    const ink = drawRects(80, 80, [
      [10, 10, 70, 70],
      [25, 25, 55, 55],
    ]);
    const r = detectOutline(ink, 15, 40, { gapClose: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(bounds(r.outline)).toEqual({ x: 10, y: 10, width: 61, height: 61 });
  });

  it("reports failures", () => {
    const ink = drawRects(60, 50, [[10, 10, 40, 30]]);
    expect(detectOutline(ink, 10, 20)).toEqual({ ok: false, reason: "onLine" });
    expect(detectOutline(ink, 50, 45)).toEqual({ ok: false, reason: "open" });
    const tiny = drawRects(60, 50, [[10, 10, 13, 13]]);
    expect(detectOutline(tiny, 11, 11, { gapClose: 0, minArea: 10 })).toEqual({
      ok: false,
      reason: "tooSmall",
    });
  });
});

describe("isConnected", () => {
  it("detects separate components", () => {
    expect(isConnected(fromRows(["##.", "...", "..#"]))).toBe(false);
    expect(isConnected(fromRows(["##.", ".#.", ".##"]))).toBe(true);
    expect(isConnected(createMask(2, 2))).toBe(true);
  });
});
