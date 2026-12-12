import { describe, expect, it } from "@jest/globals";
import { computeTileLayout, locateTileInLayout } from "./tile-layout";
import { LineDirection } from "./interfaces/stitch-settings";

const size = { width: 100, height: 200 };
const base = {
  lineCount: 1,
  lineDirection: LineDirection.Row,
  edgeInsets: { horizontal: 10, vertical: 0 },
};

describe("locateTileInLayout", () => {
  it("finds the page and page coordinates in a row of tiles", () => {
    const layout = computeTileLayout([1, 2], () => size, base);
    expect(locateTileInLayout({ x: 20, y: 30 }, layout)).toEqual({
      page: 1,
      x: 20,
      y: 30,
    });
    // Overlap: the later tile is on top.
    const hit = locateTileInLayout({ x: 95, y: 30 }, layout);
    expect(hit?.page).toBe(2);
    expect(hit?.x).toBeCloseTo(5);
    expect(locateTileInLayout({ x: 500, y: 30 }, layout)).toBeNull();
  });

  it("scales layout points to CSS pixels", () => {
    const layout = computeTileLayout([1, 2], () => size, base);
    const hit = locateTileInLayout({ x: 2 * 150, y: 2 * 10 }, layout, 2);
    expect(hit?.page).toBe(2);
    expect(hit?.x).toBeCloseTo(2 * 60);
    expect(hit?.y).toBeCloseTo(20);
  });

  it("undoes a page's fine offset and rotation", () => {
    const layout = computeTileLayout([1], () => size, {
      ...base,
      pageOffsets: { "1": { x: 10, y: 0, rotation: 90 } },
    });
    // Centre of the moved page.
    const centre = locateTileInLayout({ x: 60, y: 100 }, layout);
    expect(centre?.x).toBeCloseTo(50);
    expect(centre?.y).toBeCloseTo(100);
    // Rotated 90° clockwise about the centre: screen right is page up.
    const p = locateTileInLayout({ x: 100, y: 100 }, layout);
    expect(p?.x).toBeCloseTo(50);
    expect(p?.y).toBeCloseTo(60);
  });
});
