import {
  checkMarkerDrift,
  fitRigid2D,
  makeDriftReference,
  markerCorrespondences,
  projectorCornerErrors,
} from "./drift";
import { detectMarkers, markerLayout } from "./markers";
import { renderMarkerScene } from "./synthetic";
import { applyH, fitHomography } from "./homography";

const layout = { matWidthMm: 600, matHeightMm: 400, markerSizeMm: 50, insetMm: 12 };
const T2C = [1.2, 0.08, 110, -0.04, 1.18, 35, 3e-5, 2e-5, 1];

function scene(dx: number, dy: number, skipId = -1) {
  const placed = markerLayout(layout)
    .map((c, id) => ({ id, x: c[0].x + dx, y: c[0].y + dy, sizeMm: 50 }))
    .filter((m) => m.id !== skipId);
  return detectMarkers(renderMarkerScene(960, 600, T2C, placed, { noise: 3 }));
}

function reference() {
  const markers = scene(0, 0);
  const c = markerCorrespondences(markers, layout);
  return makeDriftReference(markers, layout, fitHomography(c.camera, c.tableMm), 960, 600);
}

describe("drift", () => {
  it("is ok when nothing moved", () => {
    const ref = reference();
    const r = checkMarkerDrift(ref, scene(0, 0));
    expect(r.status).toBe("ok");
    expect(r.maxShiftMm).toBeLessThan(0.3);
  });

  it("measures a 2.5 mm shift", () => {
    const ref = reference();
    const r = checkMarkerDrift(ref, scene(2.5, 0));
    expect(r.status).toBe("warn");
    expect(r.maxShiftMm).toBeGreaterThan(2.1);
    expect(r.maxShiftMm).toBeLessThan(2.9);
    expect(r.rigid?.txMm).toBeGreaterThan(2);
    expect(Math.abs(r.rigid?.rotationDeg ?? 9)).toBeLessThan(0.2);
  });

  it("warns when a marker is missing", () => {
    const ref = reference();
    const r = checkMarkerDrift(ref, scene(0, 0, 3));
    expect(r.missing).toEqual([3]);
    expect(r.status).toBe("warn");
  });

  it("is unknown with no markers", () => {
    expect(checkMarkerDrift(reference(), []).status).toBe("unknown");
  });

  it("fits rigid motion", () => {
    const a = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }];
    const th = 0.05;
    const b = a.map((p) => ({
      x: Math.cos(th) * p.x - Math.sin(th) * p.y + 3,
      y: Math.sin(th) * p.x + Math.cos(th) * p.y - 2,
    }));
    const r = fitRigid2D(a, b);
    expect(r.theta).toBeCloseTo(th, 6);
    expect(r.tx).toBeCloseTo(3, 6);
    expect(r.rms).toBeLessThan(1e-9);
  });

  it("measures projector corner error", () => {
    const expected = [{ x: 0, y: 0 }, { x: 600, y: 0 }];
    const cam = [applyH(T2C, { x: 1, y: 0 }), applyH(T2C, { x: 600, y: 3 })];
    // use exact inverse so the camera map is exact
    const inv = fitHomography(
      [applyH(T2C, { x: 0, y: 0 }), applyH(T2C, { x: 600, y: 0 }), applyH(T2C, { x: 600, y: 400 }), applyH(T2C, { x: 0, y: 400 })],
      [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 400 }, { x: 0, y: 400 }],
    );
    const e = projectorCornerErrors(inv, cam, expected);
    expect(e.errorsMm[0]).toBeCloseTo(1, 1);
    expect(e.maxMm).toBeCloseTo(3, 1);
  });
});
