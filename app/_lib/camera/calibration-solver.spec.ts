import { solveCalibration } from "./calibration-solver";
import { detectMarkers, markerLayout } from "./markers";
import { markerCorrespondences } from "./drift";
import { renderMarkerScene } from "./synthetic";
import { applyH, composeH, invertH } from "./homography";
import { dotGrid } from "./dots";

const layout = { matWidthMm: 600, matHeightMm: 400, markerSizeMm: 50, insetMm: 12 };
const T2C = [1.2, 0.08, 110, -0.04, 1.18, 35, 3e-5, 2e-5, 1];
// projector px = H(table mm): a keystoned, rotated-ish mapping
const T2P = [2.0, 0.05, 90, -0.03, 1.9, 60, 2e-5, 1.5e-5, 1];
const SW = 1280;
const SH = 800;

function setup() {
  const placed = markerLayout(layout).map((c, id) => ({
    id,
    x: c[0].x,
    y: c[0].y,
    sizeMm: 50,
  }));
  const img = renderMarkerScene(960, 600, T2C, placed, { noise: 4 });
  const markers = detectMarkers(img);
  const ref = markerCorrespondences(markers, layout);
  const p2c = composeH(T2C, invertH(T2P));
  const proj = dotGrid(SW, SH, 4, 4, 0.08);
  const dots = proj.map((p) => ({ projector: p, camera: applyH(p2c, p) }));
  return { markers, ref, dots };
}

describe("solveCalibration", () => {
  it("recovers the calibration corners from markers and dots", () => {
    const { markers, ref, dots } = setup();
    expect(markers).toHaveLength(4);
    const r = solveCalibration({
      reference: ref,
      referenceIsMarkers: true,
      dots,
      matWidthMm: 600,
      matHeightMm: 400,
      screenWidth: SW,
      screenHeight: SH,
    });
    const truth = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 400 },
      { x: 0, y: 400 },
    ].map((p) => applyH(T2P, p));
    r.corners.forEach((c, i) => {
      expect(Math.hypot(c.x - truth[i].x, c.y - truth[i].y)).toBeLessThan(1.5); // px (~0.7 mm)
    });
    expect(r.accuracy.estimatedErrorMm).toBeLessThan(0.8);
    expect(r.accuracy.referenceMaxMm).not.toBeNull();
    expect(r.accuracy.warnings).not.toContain("clickReference");
  });

  it("reports a worse error when the camera data is corrupted", () => {
    const { ref, dots } = setup();
    dots[5] = { ...dots[5], camera: { x: dots[5].camera.x + 6, y: dots[5].camera.y - 4 } };
    const r = solveCalibration({
      reference: ref,
      referenceIsMarkers: true,
      dots,
      matWidthMm: 600,
      matHeightMm: 400,
      screenWidth: SW,
      screenHeight: SH,
    });
    expect(r.accuracy.looMaxMm).toBeGreaterThan(2);
    expect(r.accuracy.estimatedErrorMm).toBeGreaterThan(2);
  });

  it("flags click-based references as unverified", () => {
    const { dots } = setup();
    const corners = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 400 },
      { x: 0, y: 400 },
    ];
    const r = solveCalibration({
      reference: { camera: corners.map((p) => applyH(T2C, p)), tableMm: corners },
      referenceIsMarkers: false,
      dots,
      matWidthMm: 600,
      matHeightMm: 400,
      screenWidth: SW,
      screenHeight: SH,
    });
    expect(r.accuracy.warnings).toContain("clickReference");
    expect(r.accuracy.referenceRmsMm).toBeNull();
  });

  it("needs enough dots", () => {
    const { ref, dots } = setup();
    expect(() =>
      solveCalibration({
        reference: ref,
        referenceIsMarkers: true,
        dots: dots.slice(0, 4),
        matWidthMm: 600,
        matHeightMm: 400,
        screenWidth: SW,
        screenHeight: SH,
      }),
    ).toThrow();
  });
});
