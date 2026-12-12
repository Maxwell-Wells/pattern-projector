import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";
import { SheetSpec, sheetMarkers } from "./fiducials";

const PT_PER_MM = 72 / 25.4;
const GRID_MM = 10;
const CHECK_BAR_MM = 100;

/**
 * A printable calibration sheet as a PDF. Print at 100% / "actual size" and
 * check the 100 mm bar with a ruler before using it. Page y runs upward in
 * PDF, so sheet y is flipped when drawing.
 */
export async function buildCalibrationSheetPdf(
  spec: SheetSpec,
  title = "Pattern Projector calibration sheet",
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([
    spec.widthMm * PT_PER_MM,
    spec.heightMm * PT_PER_MM,
  ]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const X = (x: number) => x * PT_PER_MM;
  const Y = (y: number) => (spec.heightMm - y) * PT_PER_MM;

  // Light 10 mm grid helps with manual marking and lens estimation.
  for (let x = GRID_MM; x < spec.widthMm; x += GRID_MM) {
    const major = x % 50 === 0;
    page.drawLine({
      start: { x: X(x), y: Y(0) },
      end: { x: X(x), y: Y(spec.heightMm) },
      thickness: major ? 0.5 : 0.25,
      color: rgb(0.82, 0.82, 0.82),
    });
  }
  for (let y = GRID_MM; y < spec.heightMm; y += GRID_MM) {
    const major = y % 50 === 0;
    page.drawLine({
      start: { x: X(0), y: Y(y) },
      end: { x: X(spec.widthMm), y: Y(y) },
      thickness: major ? 0.5 : 0.25,
      color: rgb(0.82, 0.82, 0.82),
    });
  }

  const black = rgb(0, 0, 0);
  const white = rgb(1, 1, 1);
  for (const marker of sheetMarkers(spec)) {
    const s = marker.sizeMm;
    const squares: [number, ReturnType<typeof rgb>][] = [
      [s, black],
      [s * 0.6, white],
      [s * 0.3, black],
    ];
    for (const [side, color] of squares) {
      page.drawRectangle({
        x: X(marker.centre.x - side / 2),
        y: Y(marker.centre.y + side / 2),
        width: side * PT_PER_MM,
        height: side * PT_PER_MM,
        color,
      });
    }
  }

  // Scale bar so a wrongly scaled print is obvious.
  const barX = spec.widthMm / 2 - CHECK_BAR_MM / 2;
  const barY = spec.heightMm * 0.2;
  page.drawLine({
    start: { x: X(barX), y: Y(barY) },
    end: { x: X(barX + CHECK_BAR_MM), y: Y(barY) },
    thickness: 1,
    color: black,
  });
  for (const x of [barX, barX + CHECK_BAR_MM]) {
    page.drawLine({
      start: { x: X(x), y: Y(barY - 3) },
      end: { x: X(x), y: Y(barY + 3) },
      thickness: 1,
      color: black,
    });
  }
  const text = [
    title,
    "Print at 100% (actual size, no fit-to-page).",
    `The bar below must measure exactly ${CHECK_BAR_MM} mm with a ruler.`,
    `Sheet ${spec.widthMm} x ${spec.heightMm} mm. Keep all six markers visible.`,
  ];
  text.forEach((line, i) => {
    page.drawText(line, {
      x: X(spec.insetMm + spec.bigMarkMm),
      y: Y(spec.heightMm * 0.12 + i * 5),
      size: 9,
      font,
      color: black,
    });
  });
  page.drawText(`${CHECK_BAR_MM} mm`, {
    x: X(barX + CHECK_BAR_MM / 2 - 8),
    y: Y(barY + 8),
    size: 9,
    font,
    color: black,
  });
  doc.setTitle(title);
  return doc.save();
}
