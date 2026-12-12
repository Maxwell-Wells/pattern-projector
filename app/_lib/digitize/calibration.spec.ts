import { Point } from "@/_lib/point";
import {
  applyHomography,
  fitHomography,
  invertHomography,
  multiplyHomography,
} from "./homography";
import { calibratePhoto, imageToWorld, worldToImage } from "./calibration";
import { distortPoint, noLens, undistortPoint } from "./lens";
import { rectifyPhotos } from "./rectify";
import { RgbaImage, createRgba } from "./raster";

/** A made-up camera: world mm -> photo px, with perspective and optional lens. */
const TRUE_H = [3, 0.4, 120, -0.3, 2.7, 80, 0.0004, 0.0002, 1];
const W = 1200;
const H = 900;

function project(world: Point, k1 = 0, k2 = 0): Point {
  const ideal = applyHomography(TRUE_H, world);
  return distortPoint(ideal, { ...noLens(W, H), k1, k2 });
}

function gridRefs(k1 = 0, k2 = 0, n = 4) {
  const refs = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const world = { x: 20 + i * 90, y: 20 + j * 70 };
      refs.push({ image: project(world, k1, k2), world });
    }
  }
  return refs;
}

describe("homography", () => {
  it("fits and inverts an exact homography", () => {
    const world = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const img = world.map((p) => applyHomography(TRUE_H, p));
    const h = fitHomography(img, world)!;
    for (const p of world) {
      const back = applyHomography(h, applyHomography(TRUE_H, p));
      expect(back.x).toBeCloseTo(p.x, 6);
      expect(back.y).toBeCloseTo(p.y, 6);
    }
    const id = multiplyHomography(h, invertHomography(h));
    expect(id[0]).toBeCloseTo(1);
    expect(id[1]).toBeCloseTo(0);
  });

  it("rejects collinear points", () => {
    const pts = [0, 1, 2, 3].map((i) => ({ x: i, y: 2 * i }));
    expect(fitHomography(pts, pts)).toBeNull();
  });
});

describe("lens", () => {
  it("undistort inverts distort", () => {
    const lens = { ...noLens(W, H), k1: -0.12, k2: 0.03 };
    const p = { x: 1100, y: 80 };
    const back = undistortPoint(distortPoint(p, lens), lens);
    expect(back.x).toBeCloseTo(p.x, 4);
    expect(back.y).toBeCloseTo(p.y, 4);
  });
});

describe("calibratePhoto", () => {
  it("returns null with fewer than 4 points", () => {
    expect(
      calibratePhoto({
        width: W,
        height: H,
        references: gridRefs().slice(0, 3),
        lines: [],
        lensMode: "none",
      }),
    ).toBeNull();
  });

  it("recovers perspective to sub-millimetre accuracy", () => {
    const cal = calibratePhoto({
      width: W,
      height: H,
      references: gridRefs(),
      lines: [],
      lensMode: "none",
    })!;
    expect(cal.rmsMm).toBeLessThan(1e-6);
    expect(cal.estimatedAccuracyMm).not.toBeNull();
    const world = { x: 150, y: 120 };
    const back = imageToWorld(cal, project(world));
    expect(back.x).toBeCloseTo(150, 3);
    expect(back.y).toBeCloseTo(120, 3);
    const img = worldToImage(cal, world);
    expect(img.x).toBeCloseTo(project(world).x, 3);
  });

  it("warns that there is no accuracy estimate with exactly 4 points", () => {
    const cal = calibratePhoto({
      width: W,
      height: H,
      references: gridRefs(0, 0, 2),
      lines: [],
      lensMode: "none",
    })!;
    expect(cal.estimatedAccuracyMm).toBeNull();
    expect(cal.warnings).toContain("noAccuracyEstimate");
  });

  it("estimates barrel distortion and reduces the error", () => {
    const k1 = -0.08;
    const refs = gridRefs(k1);
    const plain = calibratePhoto({
      width: W,
      height: H,
      references: refs,
      lines: [],
      lensMode: "none",
    })!;
    const lens = calibratePhoto({
      width: W,
      height: H,
      references: refs,
      lines: [],
      lensMode: "k1",
    })!;
    expect(plain.rmsMm).toBeGreaterThan(0.1);
    expect(lens.rmsMm).toBeLessThan(plain.rmsMm / 5);
    expect(lens.lens.k1).toBeCloseTo(k1, 2);
  });

  it("uses straight lines to constrain the lens", () => {
    const k1 = -0.1;
    const refs = gridRefs(k1, 0, 2);
    const line: Point[] = [];
    for (let i = 0; i < 10; i++) {
      line.push(project({ x: 20 + i * 30, y: 150 }, k1));
    }
    const cal = calibratePhoto({
      width: W,
      height: H,
      references: refs,
      lines: [line],
      lensMode: "k1",
    })!;
    expect(cal.lens.k1).toBeCloseTo(k1, 1);
    expect(cal.lineRmsMm).not.toBeNull();
  });

  it("downgrades the lens mode when there is too little data", () => {
    const cal = calibratePhoto({
      width: W,
      height: H,
      references: gridRefs(0, 0, 2),
      lines: [],
      lensMode: "k1k2",
    })!;
    expect(cal.warnings).toContain("lensNeedsMorePoints");
    expect(cal.lens.k1).toBe(0);
  });
});

describe("rectifyPhotos", () => {
  function checkerPhoto(): RgbaImage {
    // Photo of a table with a dark square at world (60..120, 60..120) mm.
    const img = createRgba(W, H);
    img.data.fill(255);
    const inv = invertHomography(TRUE_H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const w = applyHomography(inv, { x: x + 0.5, y: y + 0.5 });
        if (w.x > 60 && w.x < 120 && w.y > 60 && w.y < 120) {
          const i = (y * W + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
        }
      }
    }
    return img;
  }

  it("produces a true-scale raster", () => {
    const references = gridRefs();
    const calibration = calibratePhoto({
      width: W,
      height: H,
      references,
      lines: [],
      lensMode: "none",
    })!;
    const result = rectifyPhotos(
      [{ image: checkerPhoto(), calibration, references }],
      25.4,
    )!;
    expect(result.clamped).toBe(false);
    expect(result.dpi).toBeCloseTo(25.4);
    // 1 px per mm: count dark pixels = area of the 60x60 mm square.
    let dark = 0;
    for (let i = 0; i < result.image.data.length; i += 4) {
      if (result.image.data[i + 3] > 0 && result.image.data[i] < 128) dark++;
    }
    expect(dark).toBeGreaterThan(3500);
    expect(dark).toBeLessThan(3700);
    // Dark square is where the table says it is.
    const px = Math.round(90 - result.bounds.x);
    const py = Math.round(90 - result.bounds.y);
    expect(result.image.data[(py * result.image.width + px) * 4]).toBeLessThan(
      50,
    );
  });

  it("reports when the DPI had to be reduced", () => {
    const references = gridRefs();
    const calibration = calibratePhoto({
      width: W,
      height: H,
      references,
      lines: [],
      lensMode: "none",
    })!;
    const result = rectifyPhotos(
      [{ image: checkerPhoto(), calibration, references }],
      600,
      200,
    )!;
    expect(result.clamped).toBe(true);
    expect(Math.max(result.image.width, result.image.height)).toBeLessThanOrEqual(
      201,
    );
    expect(result.dpi).toBeLessThan(600);
  });
});
