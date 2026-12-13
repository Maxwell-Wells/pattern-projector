import { describe, expect, test } from "@jest/globals";
import { Matrix, inverse } from "ml-matrix";
import { getPerspectiveTransform, transformPoint } from "@/_lib/geometry";
import { Point } from "@/_lib/point";
import {
  MeshWarp,
  buildWarpMesh,
  meshIndices,
  moveControlPointOffsets,
  computeResidualReport,
  controlGridMatPoints,
  cornerIndices,
  emptyOffsets,
  formatError,
  makeProjection,
  offsetsFromScreenPoints,
  parseRefinedCalibration,
  projectSegment,
  pxToMm,
  resampleOffsets,
  screenPointsFromOffsets,
  shiftWarp,
  splineBasis,
  windowCalibration,
} from "@/_lib/warp";
import { CM, IN } from "@/_lib/unit";

const PD = 96;
const W = 24 * PD;
const H = 16 * PD;
const matCorners = [
  { x: 0, y: 0 },
  { x: W, y: 0 },
  { x: W, y: H },
  { x: 0, y: H },
];
// A keystoned projection of the 24" × 16" mat onto a 1920×1080 screen.
const H0 = getPerspectiveTransform(matCorners, [
  { x: 330, y: 120 },
  { x: 1600, y: 140 },
  { x: 1640, y: 980 },
  { x: 300, y: 950 },
]);

function barrel(k: number) {
  const c = { x: 960, y: 540 };
  const R = 1101;
  return (m: Point): Point => {
    const p = transformPoint(m, H0);
    const dx = (p.x - c.x) / R;
    const dy = (p.y - c.y) / R;
    const f = 1 + k * (dx * dx + dy * dy);
    return { x: c.x + (p.x - c.x) * f, y: c.y + (p.y - c.y) * f };
  };
}

function densePoints(nx = 48, ny = 32): Point[] {
  const pts: Point[] = [];
  for (let a = 0; a <= nx; a++) {
    for (let b = 0; b <= ny; b++) {
      pts.push({ x: (a * W) / nx, y: (b * H) / ny });
    }
  }
  return pts;
}

/** Fits the refined model to a ground-truth mat→screen map. */
function fit(truth: (m: Point) => Point, n: number) {
  const base = getPerspectiveTransform(matCorners, matCorners.map(truth));
  const screen = controlGridMatPoints(n, W, H).map(truth);
  const offsets = offsetsFromScreenPoints(screen, base, n, W, H);
  const warp = new MeshWarp(n, W, H, offsets);
  return { base, offsets, warp, projection: makeProjection(base, warp) };
}

/** Max error in mm on the mat: where a mat point really lands vs the model. */
function maxErrorMm(
  truth: (m: Point) => Point,
  toMat: (s: Point) => Point,
): number {
  let max = 0;
  for (const m of densePoints()) {
    const back = toMat(truth(m));
    max = Math.max(max, Math.hypot(back.x - m.x, back.y - m.y));
  }
  return pxToMm(max);
}

describe("splineBasis", () => {
  test.each([3, 4, 5])("is cardinal at the knots for n=%i", (n) => {
    for (let k = 0; k < n; k++) {
      const b = splineBasis(n, k / (n - 1));
      b.forEach((v, i) => expect(v).toBeCloseTo(i === k ? 1 : 0, 12));
    }
  });

  test.each([3, 4, 5])("is a partition of unity for n=%i", (n) => {
    for (const t of [-0.3, 0, 0.13, 0.5, 0.77, 1, 1.4]) {
      const sum = splineBasis(n, t).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 12);
    }
  });

  test("reproduces cubics exactly for n >= 4", () => {
    const f = (t: number) => 2 - 3 * t + 5 * t * t - 4 * t * t * t;
    for (const n of [4, 5]) {
      const ys = Array.from({ length: n }, (_, i) => f(i / (n - 1)));
      for (const t of [0.05, 0.3, 0.61, 0.99]) {
        const v = splineBasis(n, t).reduce((s, b, i) => s + b * ys[i], 0);
        expect(v).toBeCloseTo(f(t), 10);
      }
    }
  });

  test("extends linearly and continuously outside [0, 1]", () => {
    const ys = [0, 1, -2, 0.5, 3];
    const val = (t: number) =>
      splineBasis(5, t).reduce((s, b, i) => s + b * ys[i], 0);
    expect(val(1 + 1e-9)).toBeCloseTo(val(1), 6);
    expect(val(-1e-9)).toBeCloseTo(val(0), 6);
    // Linear: equal steps give equal differences.
    expect(val(1.5) - val(1.25)).toBeCloseTo(val(1.25) - val(1), 10);
    expect(val(-0.5) - val(-0.25)).toBeCloseTo(val(-0.25) - val(0), 10);
  });
});

describe("MeshWarp", () => {
  test("zero offsets give the identity", () => {
    const warp = new MeshWarp(4, W, H, emptyOffsets(4));
    expect(warp.isIdentity).toBe(true);
    for (const m of [
      { x: 0, y: 0 },
      { x: 123.4, y: 999 },
      { x: -50, y: 3000 },
    ]) {
      expect(warp.forward(m)).toEqual(m);
      expect(warp.inverse(m)).toEqual(m);
    }
  });

  test("identity warp projects exactly like the 4-corner homography", () => {
    const projection = makeProjection(
      H0,
      new MeshWarp(5, W, H, emptyOffsets(5)),
    );
    expect(projection.warp).toBeNull();
    for (const m of densePoints(6, 4)) {
      const a = projection.toScreen(m);
      const b = transformPoint(m, H0);
      expect(a.x).toBe(b.x);
      expect(a.y).toBe(b.y);
    }
  });

  test("passes exactly through the control points", () => {
    const n = 4;
    const offsets = controlGridMatPoints(n, W, H).map((m, i) =>
      cornerIndices(n).includes(i)
        ? { x: 0, y: 0 }
        : { x: Math.sin(i) * 7, y: Math.cos(i * 1.3) * 5 },
    );
    const warp = new MeshWarp(n, W, H, offsets);
    controlGridMatPoints(n, W, H).forEach((m, i) => {
      const f = warp.forward(m);
      expect(f.x - m.x).toBeCloseTo(offsets[i].x, 9);
      expect(f.y - m.y).toBeCloseTo(offsets[i].y, 9);
    });
  });

  test("round-trips forward and inverse, inside and outside the grid", () => {
    const n = 5;
    const offsets = controlGridMatPoints(n, W, H).map((m, i) =>
      cornerIndices(n).includes(i)
        ? { x: 0, y: 0 }
        : { x: 10 * Math.sin(m.x / 400), y: 8 * Math.cos(m.y / 300) },
    );
    const warp = new MeshWarp(n, W, H, offsets);
    expect(warp.isValid()).toBe(true);
    for (const m of [
      ...densePoints(12, 8),
      { x: -400, y: -300 },
      { x: W + 500, y: H + 200 },
    ]) {
      const back = warp.inverse(warp.forward(m));
      expect(Math.hypot(back.x - m.x, back.y - m.y)).toBeLessThan(1e-6);
      const q = { x: m.x + 3, y: m.y - 2 };
      const fwd = warp.forward(warp.inverse(q));
      expect(Math.hypot(fwd.x - q.x, fwd.y - q.y)).toBeLessThan(1e-6);
    }
  });

  test("full projection round-trips screen → mat → screen", () => {
    const { projection } = fit(barrel(-0.04), 5);
    for (const s of [
      { x: 400, y: 200 },
      { x: 960, y: 540 },
      { x: 1500, y: 900 },
    ]) {
      const back = projection.toScreen(projection.toMat(s));
      expect(Math.hypot(back.x - s.x, back.y - s.y)).toBeLessThan(1e-6);
    }
  });

  test("detects a folded grid", () => {
    const n = 3;
    const offsets = emptyOffsets(n);
    // Drag the centre point past its neighbour.
    offsets[4] = { x: W * 0.7, y: 0 };
    expect(new MeshWarp(n, W, H, offsets).isValid()).toBe(false);
  });

  test("validates its inputs", () => {
    expect(() => new MeshWarp(3, W, H, emptyOffsets(4))).toThrow();
    expect(() => new MeshWarp(3, 0, H, emptyOffsets(3))).toThrow();
  });
});

describe("pure homography", () => {
  test("a perfect projector leaves zero offsets and zero 4-corner error", () => {
    const truth = (m: Point) => transformPoint(m, H0);
    for (const n of [3, 4, 5]) {
      const { offsets, projection } = fit(truth, n);
      offsets.forEach((o) => {
        expect(Math.abs(o.x)).toBeLessThan(1e-6);
        expect(Math.abs(o.y)).toBeLessThan(1e-6);
      });
      expect(maxErrorMm(truth, projection.toMat)).toBeLessThan(1e-6);
      const report = computeResidualReport(offsets, n);
      expect(report.fourPoint.maxMm).toBeLessThan(1e-6);
      expect(report.refined.maxMm).toBeLessThan(1e-6);
      expect(report.flaggedCount).toBe(0);
    }
  });
});

describe("synthetic barrel distortion", () => {
  const truth = barrel(-0.04);

  test("the 4-corner model is off by millimetres", () => {
    const base = getPerspectiveTransform(matCorners, matCorners.map(truth));
    const inv = inverse(base);
    expect(maxErrorMm(truth, (s) => transformPoint(s, inv))).toBeGreaterThan(2);
  });

  test("a 5×5 refinement recovers it to under 0.1 mm everywhere on the mat", () => {
    const { projection, warp } = fit(truth, 5);
    expect(warp.isValid()).toBe(true);
    expect(maxErrorMm(truth, projection.toMat)).toBeLessThan(0.1);
  });

  test("a 4×4 refinement recovers it to under 0.1 mm", () => {
    const { projection } = fit(truth, 4);
    expect(maxErrorMm(truth, projection.toMat)).toBeLessThan(0.1);
  });

  test("a 3×3 refinement improves on the 4-corner model", () => {
    const base = getPerspectiveTransform(matCorners, matCorners.map(truth));
    const inv = inverse(base);
    const before = maxErrorMm(truth, (s) => transformPoint(s, inv));
    const { projection } = fit(truth, 3);
    expect(maxErrorMm(truth, projection.toMat)).toBeLessThan(before * 0.7);
  });

  test("the report shows the improvement", () => {
    const { offsets } = fit(truth, 5);
    const report = computeResidualReport(offsets, 5);
    expect(report.fourPoint.maxMm).toBeGreaterThan(1);
    expect(report.refined.maxMm).toBeLessThan(0.1);
    expect(report.refined.rmsMm).toBeLessThan(report.fourPoint.rmsMm);
    expect(report.flaggedCount).toBe(0);
    expect(report.points).toHaveLength(25);
    for (const c of cornerIndices(5)) {
      expect(report.points[c].refinedMm).toBeNull();
      expect(report.points[c].fourPointMm).toBe(0);
    }
  });
});

describe("table that isn't flat", () => {
  // A sag in the middle of the table moves the centre of the mat outwards.
  const sag = (m: Point): Point => {
    const u = m.x / W - 0.5;
    const v = m.y / H - 0.5;
    const bump = Math.cos(Math.PI * u) * Math.cos(Math.PI * v);
    return transformPoint(
      { x: m.x + 12 * bump * u, y: m.y + 12 * bump * v },
      H0,
    );
  };

  test("a 5×5 refinement corrects it to under 0.25 mm", () => {
    const { projection } = fit(sag, 5);
    expect(maxErrorMm(sag, projection.toMat)).toBeLessThan(0.25);
  });
});

describe("residual report", () => {
  test("flags a misplaced point", () => {
    const { offsets } = fit(barrel(-0.02), 5);
    const bad = offsets.map((o) => ({ ...o }));
    bad[12] = { x: bad[12].x + 10, y: bad[12].y }; // 10 px ≈ 2.6 mm
    const report = computeResidualReport(bad, 5);
    expect(report.points[12].flagged).toBe(true);
    expect(report.refined.maxIndex).toBe(12);
    expect(report.flaggedCount).toBeGreaterThanOrEqual(1);
  });

  test("reports 4-corner error as the offset length in mm", () => {
    const offsets = emptyOffsets(3);
    offsets[4] = { x: 96 / 25.4, y: 0 }; // 1 mm
    const report = computeResidualReport(offsets, 3, new Date(0));
    expect(report.points[4].fourPointMm).toBeCloseTo(1, 10);
    expect(report.fourPoint.maxMm).toBeCloseTo(1, 10);
    expect(report.fourPoint.maxIndex).toBe(4);
    expect(report.createdAt).toBe("1970-01-01T00:00:00.000Z");
  });
});

describe("conversions", () => {
  test("screen points ↔ offsets round-trip", () => {
    const { base, offsets } = fit(barrel(-0.03), 4);
    const screen = screenPointsFromOffsets(offsets, base, 4, W, H);
    const again = offsetsFromScreenPoints(screen, base, 4, W, H);
    again.forEach((o, i) => {
      expect(o.x).toBeCloseTo(offsets[i].x, 8);
      expect(o.y).toBeCloseTo(offsets[i].y, 8);
    });
  });

  test("offsets survive a change of the 4-corner calibration", () => {
    // Offsets are stored on the mat, so moving the corners carries them along.
    const { offsets } = fit(barrel(-0.03), 3);
    const moved = Matrix.from1DArray(3, 3, [1, 0, 25, 0, 1, -10, 0, 0, 1]).mmul(
      H0,
    );
    const screen = screenPointsFromOffsets(offsets, moved, 3, W, H);
    const again = offsetsFromScreenPoints(screen, moved, 3, W, H);
    again.forEach((o, i) => expect(o.x).toBeCloseTo(offsets[i].x, 8));
  });

  test("resampling keeps the shape of the correction", () => {
    const { offsets } = fit(barrel(-0.04), 5);
    const to3 = resampleOffsets(offsets, 5, 3);
    expect(to3).toHaveLength(9);
    expect(to3[4].x).toBeCloseTo(offsets[12].x, 9);
    expect(to3[4].y).toBeCloseTo(offsets[12].y, 9);
    expect(to3[0]).toEqual({ x: 0, y: 0 });
    expect(resampleOffsets(offsets, 5, 5)).toEqual(offsets);
  });

  test("projectSegment is a plain transform without a warp", () => {
    const toScreen = (p: Point) => transformPoint(p, H0);
    const seg = projectSegment({ x: 0, y: 0 }, { x: W, y: 0 }, toScreen, false);
    expect(seg).toHaveLength(2);
  });

  test("projectSegment follows a warp", () => {
    const { projection } = fit(barrel(-0.04), 5);
    const seg = projectSegment(
      { x: 0, y: H / 2 },
      { x: W, y: H / 2 },
      projection.toScreen,
      true,
    );
    expect(seg.length).toBeGreaterThan(10);
    seg.forEach((s) => {
      const m = projection.toMat(s);
      expect(Math.abs(m.y - H / 2)).toBeLessThan(1e-6);
    });
  });
});

describe("formatError", () => {
  test("metric", () => {
    expect(formatError(0.84, CM)).toBe("0.8 mm");
  });
  test("imperial fractions", () => {
    expect(formatError(0, IN)).toBe('0"');
    expect(formatError(0.1, IN)).toBe('<1/64"');
    expect(formatError(25.4 / 32, IN)).toBe('1/32"');
    expect(formatError(25.4 * (3 / 64), IN)).toBe('3/64"');
    expect(formatError(25.4 * 1.5, IN)).toBe('1 1/2"');
  });
});

describe("parseRefinedCalibration", () => {
  test("accepts a valid value", () => {
    const v = parseRefinedCalibration(
      JSON.stringify({ enabled: true, gridSize: 3, offsets: emptyOffsets(3) }),
    );
    expect(v?.gridSize).toBe(3);
    expect(v?.enabled).toBe(true);
    expect(v?.report).toBeNull();
  });
  test("rejects garbage", () => {
    expect(parseRefinedCalibration(null)).toBeNull();
    expect(parseRefinedCalibration("{")).toBeNull();
    expect(
      parseRefinedCalibration(JSON.stringify({ gridSize: 7, offsets: [] })),
    ).toBeNull();
    expect(
      parseRefinedCalibration(
        JSON.stringify({ gridSize: 3, offsets: emptyOffsets(2) }),
      ),
    ).toBeNull();
  });
});

describe("render mesh", () => {
  test("vertices land where the projection puts them, and pattern = L⁻¹·mat", () => {
    const { projection } = fit(barrel(-0.04), 5);
    const local = Matrix.from1DArray(3, 3, [0, -2, 100, 2, 0, -50, 0, 0, 1]);
    const matToPattern = inverse(local);
    const mesh = buildWarpMesh(projection, matToPattern, 1920, 1080, W, H);
    expect(mesh.screen.length).toBe((mesh.cols + 1) * (mesh.rows + 1) * 2);
    for (let v = 0; v < mesh.screen.length / 2; v += 97) {
      const s = { x: mesh.screen[2 * v], y: mesh.screen[2 * v + 1] };
      const p = { x: mesh.pattern[2 * v], y: mesh.pattern[2 * v + 1] };
      const m = transformPoint(p, local);
      const s2 = projection.toScreen(m);
      expect(Math.hypot(s2.x - s.x, s2.y - s.y)).toBeLessThan(0.05);
    }
  });

  test("the mesh covers the whole screen", () => {
    const { projection } = fit(barrel(-0.04), 5);
    const mesh = buildWarpMesh(projection, Matrix.eye(3), 1920, 1080, W, H);
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (let v = 0; v < mesh.screen.length; v += 2) {
      minX = Math.min(minX, mesh.screen[v]);
      maxX = Math.max(maxX, mesh.screen[v]);
      minY = Math.min(minY, mesh.screen[v + 1]);
      maxY = Math.max(maxY, mesh.screen[v + 1]);
    }
    expect(minX).toBeLessThanOrEqual(0);
    expect(minY).toBeLessThanOrEqual(0);
    expect(maxX).toBeGreaterThanOrEqual(1920);
    expect(maxY).toBeGreaterThanOrEqual(1080);
  });

  test("piecewise-linear mesh error is sub-pixel", () => {
    const { projection } = fit(barrel(-0.04), 5);
    const mesh = buildWarpMesh(projection, Matrix.eye(3), 1920, 1080, W, H);
    // Check the centre of each cell: the mean of its corners vs the true map.
    let max = 0;
    const c = mesh.cols + 1;
    for (let j = 0; j < mesh.rows; j += 3) {
      for (let i = 0; i < mesh.cols; i += 3) {
        const idx = [
          j * c + i,
          j * c + i + 1,
          (j + 1) * c + i,
          (j + 1) * c + i + 1,
        ];
        const avg = (arr: Float32Array, o: number) =>
          idx.reduce((s, k) => s + arr[2 * k + o], 0) / 4;
        const m = { x: avg(mesh.pattern, 0), y: avg(mesh.pattern, 1) };
        const s = projection.toScreen(m);
        max = Math.max(
          max,
          Math.hypot(s.x - avg(mesh.screen, 0), s.y - avg(mesh.screen, 1)),
        );
      }
    }
    expect(max).toBeLessThan(0.5);
  });

  test("indices form two triangles per cell", () => {
    const idx = meshIndices(2, 1);
    expect(Array.from(idx)).toEqual([0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4]);
  });
});

describe("moveControlPointOffsets", () => {
  test("moves the point on screen by the delta", () => {
    const offsets = emptyOffsets(3);
    const moved = moveControlPointOffsets(
      offsets,
      4,
      { x: 5, y: -3 },
      H0,
      3,
      W,
      H,
    );
    const before = screenPointsFromOffsets(offsets, H0, 3, W, H)[4];
    const after = screenPointsFromOffsets(moved, H0, 3, W, H)[4];
    expect(after.x - before.x).toBeCloseTo(5, 9);
    expect(after.y - before.y).toBeCloseTo(-3, 9);
    expect(offsets[4]).toEqual({ x: 0, y: 0 });
  });
  test("doesn't move corners", () => {
    const offsets = emptyOffsets(3);
    expect(
      moveControlPointOffsets(offsets, 0, { x: 5, y: 0 }, H0, 3, W, H),
    ).toBe(offsets);
  });
});

describe("multi-projector tiling composes with the calibration", () => {
  // This window covers the table from (30", 12") on.
  const origin = { x: 30 * PD, y: 12 * PD };
  const local = (t: Point): Point => ({ x: t.x - origin.x, y: t.y - origin.y });
  const tablePts = densePoints(12, 8).map((m) => ({
    x: m.x + origin.x,
    y: m.y + origin.y,
  }));
  const close = (a: Point, b: Point, eps = 1e-6) => {
    expect(Math.abs(a.x - b.x)).toBeLessThan(eps);
    expect(Math.abs(a.y - b.y)).toBeLessThan(eps);
  };

  test("4-point: table point t lands where local point t − o does", () => {
    const eff = windowCalibration(H0, origin);
    const projection = makeProjection(eff, null);
    for (const t of tablePts) {
      close(projection.toScreen(t), transformPoint(local(t), H0));
      close(projection.toMat(projection.toScreen(t)), t, 1e-6);
    }
  });

  test("no offset: unchanged transform and warp", () => {
    expect(windowCalibration(H0, { x: 0, y: 0 })).toBe(H0);
    const { warp } = fit(barrel(0.06), 5);
    expect(shiftWarp(warp, { x: 0, y: 0 })).toBe(warp);
    expect(shiftWarp(null, origin)).toBeNull();
  });

  test("multipoint: offset is removed before the warp, H(W(t − o))", () => {
    const { base, warp } = fit(barrel(0.06), 5);
    const eff = windowCalibration(base, origin);
    const projection = makeProjection(eff, shiftWarp(warp, origin));
    const localProjection = makeProjection(base, warp);
    for (const t of tablePts) {
      const expected = transformPoint(warp.forward(local(t)), base);
      close(projection.toScreen(t), expected, 1e-6);
      close(projection.toScreen(t), localProjection.toScreen(local(t)), 1e-6);
      // Round trip back to table coordinates (iterative inverse).
      close(projection.toMat(projection.toScreen(t)), t, 1e-3);
    }
  });

  test("multipoint: the old composition (warp before the offset) is wrong", () => {
    const { base, warp } = fit(barrel(0.06), 5);
    const eff = windowCalibration(base, origin);
    const wrong = makeProjection(eff, warp); // H(W(t) − o)
    const right = makeProjection(eff, shiftWarp(warp, origin));
    let maxDiff = 0;
    for (const t of tablePts) {
      const a = wrong.toScreen(t);
      const b = right.toScreen(t);
      maxDiff = Math.max(maxDiff, Math.hypot(a.x - b.x, a.y - b.y));
    }
    expect(maxDiff).toBeGreaterThan(1);
  });

  test("the warp mesh covers this window's part of the table", () => {
    const { base, warp } = fit(barrel(0.06), 5);
    const eff = windowCalibration(base, origin);
    const shifted = shiftWarp(warp, origin)!;
    expect(shifted.origin).toEqual(origin);
    const projection = makeProjection(eff, shifted);
    const mesh = buildWarpMesh(projection, Matrix.eye(3, 3), 1920, 1080, W, H);
    // With the identity mat → pattern map, pattern = table coordinates.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < mesh.pattern.length; i += 2) {
      minX = Math.min(minX, mesh.pattern[i]);
      maxX = Math.max(maxX, mesh.pattern[i]);
      minY = Math.min(minY, mesh.pattern[i + 1]);
      maxY = Math.max(maxY, mesh.pattern[i + 1]);
    }
    expect(minX).toBeLessThan(origin.x);
    expect(maxX).toBeGreaterThan(origin.x + W);
    expect(minY).toBeLessThan(origin.y);
    expect(maxY).toBeGreaterThan(origin.y + H);
    // Every vertex maps to the screen as H(W(t − o)).
    for (let i = 0; i < mesh.pattern.length; i += 2 * 37) {
      const t = { x: mesh.pattern[i], y: mesh.pattern[i + 1] };
      const s = transformPoint(warp.forward(local(t)), base);
      expect(Math.abs(mesh.screen[i] - s.x)).toBeLessThan(0.01);
      expect(Math.abs(mesh.screen[i + 1] - s.y)).toBeLessThan(0.01);
    }
  });

  test("shifting twice adds the origins", () => {
    const { warp } = fit(barrel(0.06), 5);
    const a = { x: 100, y: 50 };
    const b = { x: -20, y: 30 };
    const twice = shiftWarp(shiftWarp(warp, a), b)!;
    const once = shiftWarp(warp, { x: 80, y: 80 })!;
    expect(twice.origin).toEqual({ x: 80, y: 80 });
    for (const t of tablePts.slice(0, 20)) {
      close(twice.forward(t), once.forward(t), 1e-9);
    }
  });
});
