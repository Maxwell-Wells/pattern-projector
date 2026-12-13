import { applyHomography, invertHomography } from "./homography";
import { detectSheet, sheetMarkers, sheetSpec } from "./fiducials";
import { buildCalibrationSheetPdf } from "./sheet-pdf";
import { calibratePhoto, imageToWorld } from "./calibration";
import { RgbaImage, createRgba } from "./raster";

const W = 1000;
const H = 1200;

/** Renders the sheet as seen through homography `h` (sheet mm -> photo px). */
function renderSheet(
  h: number[],
  spec = sheetSpec("A4"),
  skip = -1,
): RgbaImage {
  const img = createRgba(W, H);
  img.data.fill(255);
  const inv = invertHomography(h);
  const markers = sheetMarkers(spec).filter((_, i) => i !== skip);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = applyHomography(inv, { x: x + 0.5, y: y + 0.5 });
      for (const m of markers) {
        const d = Math.max(
          Math.abs(p.x - m.centre.x),
          Math.abs(p.y - m.centre.y),
        );
        const s = m.sizeMm / 2;
        if (d <= s && (d > s * 0.6 || d <= s * 0.3)) {
          const i = (y * W + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 20;
        }
      }
    }
  }
  return img;
}

// Sheet mm -> photo px: scale ~3.2, slight perspective, rotated 25 degrees.
const a = (25 * Math.PI) / 180;
const H_TRUE = [
  2.5 * Math.cos(a),
  -2.5 * Math.sin(a),
  330,
  2.5 * Math.sin(a),
  2.5 * Math.cos(a),
  60,
  0.00003,
  0.00002,
  1,
];

describe("calibration sheet", () => {
  it("detects all six markers in a rotated, tilted photo and calibrates", () => {
    const spec = sheetSpec("A4");
    const refs = detectSheet(renderSheet(H_TRUE), spec)!;
    expect(refs).not.toBeNull();
    expect(refs).toHaveLength(6);
    refs.forEach((r) => {
      const truth = applyHomography(H_TRUE, r.world);
      expect(Math.hypot(truth.x - r.image.x, truth.y - r.image.y)).toBeLessThan(
        2,
      );
    });
    const cal = calibratePhoto({
      width: W,
      height: H,
      references: refs,
      lines: [],
      lensMode: "none",
    })!;
    const w = imageToWorld(cal, applyHomography(H_TRUE, { x: 100, y: 150 }));
    expect(Math.hypot(w.x - 100, w.y - 150)).toBeLessThan(1);
    expect(cal.estimatedAccuracyMm).not.toBeNull();
  });

  it("applies the sheet offset to world coordinates", () => {
    const refs = detectSheet(renderSheet(H_TRUE), sheetSpec("A4"), {
      x: 500,
      y: 0,
    })!;
    expect(refs[0].world.x).toBeCloseTo(500 + sheetSpec("A4").insetMm);
  });

  it("returns null (manual fallback) when a marker is hidden", () => {
    expect(
      detectSheet(renderSheet(H_TRUE, sheetSpec("A4"), 2), sheetSpec("A4")),
    ).toBeNull();
  });

  it("returns null for a blank photo", () => {
    const img = createRgba(200, 200);
    img.data.fill(255);
    expect(detectSheet(img, sheetSpec("A4"))).toBeNull();
  });

  it("generates a PDF of the right page size", async () => {
    const bytes = await buildCalibrationSheetPdf(sheetSpec("A4"));
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const { PDFDocument } = await import("@cantoo/pdf-lib");
    const doc = await PDFDocument.load(bytes);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeCloseTo((210 * 72) / 25.4, 1);
    expect(height).toBeCloseTo((297 * 72) / 25.4, 1);
  });
});
