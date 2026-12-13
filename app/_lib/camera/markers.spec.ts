import { MARKER_CODES, MARKER_COUNT, detectMarkers, markerLayout } from "./markers";
import { renderMarkerScene } from "./synthetic";
import { applyH } from "./homography";

// table mm -> image px, mild perspective
const T2I = [1.2, 0.12, 120, -0.05, 1.15, 40, 3e-5, 2e-5, 1];
const layout = { matWidthMm: 560, matHeightMm: 380, markerSizeMm: 50, insetMm: 12 };

function place(quarterTurns: number[] = [0, 0, 0, 0]) {
  const l = markerLayout(layout);
  return l.map((c, id) => ({
    id,
    x: c[0].x,
    y: c[0].y,
    sizeMm: layout.markerSizeMm,
    quarterTurns: quarterTurns[id],
  }));
}

describe("markers", () => {
  it("has distinct codes", () => {
    expect(new Set(MARKER_CODES).size).toBe(MARKER_COUNT);
  });

  it("detects all four markers with sub-pixel corners", () => {
    const img = renderMarkerScene(960, 600, T2I, place(), { noise: 6 });
    const found = detectMarkers(img);
    expect(found.map((m) => m.id)).toEqual([0, 1, 2, 3]);
    const truth = markerLayout(layout);
    for (const m of found) {
      for (let i = 0; i < 4; i++) {
        const t = applyH(T2I, truth[m.id][i]);
        expect(Math.hypot(m.corners[i].x - t.x, m.corners[i].y - t.y)).toBeLessThan(0.5);
      }
    }
  });

  it.each([1, 2, 3])("recovers orientation of a marker rotated by %i quarter turns", (k) => {
    const turns = [0, 0, 0, 0];
    turns[2] = k;
    const img = renderMarkerScene(960, 600, T2I, place(turns));
    const m = detectMarkers(img).find((d) => d.id === 2);
    expect(m).toBeDefined();
    const truth = markerLayout(layout)[2];
    // marker-frame TL now sits where physical corner index k is
    for (let i = 0; i < 4; i++) {
      const t = applyH(T2I, truth[(i + k) % 4]);
      expect(Math.hypot((m as any).corners[i].x - t.x, (m as any).corners[i].y - t.y)).toBeLessThan(0.6);
    }
  });

  it("ignores a plain dark square", () => {
    const img = renderMarkerScene(400, 300, [1, 0, 0, 0, 1, 0, 0, 0, 1], []);
    for (let y = 100; y < 180; y++) for (let x = 100; x < 180; x++) img.data[y * 400 + x] = 20;
    expect(detectMarkers(img)).toEqual([]);
  });
});
