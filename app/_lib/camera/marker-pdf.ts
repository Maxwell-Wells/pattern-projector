import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";
import { MARKER_CELLS, markerCells } from "./markers";

const PT_PER_MM = 72 / 25.4;

export type PaperSize = "A4" | "Letter";

const PAPER_MM: Record<PaperSize, [number, number]> = {
  A4: [210, 297],
  Letter: [215.9, 279.4],
};

const ROLE = ["top-left", "top-right", "bottom-right", "bottom-left"];

/**
 * Printable sheet with the four fiducial markers (IDs 0-3) at a known size,
 * plus a 100 mm scale bar so the user can confirm the printer did not scale it.
 * The text is plain English (standard PDF fonts), by design.
 */
export async function generateMarkerPdf(
  markerSizeMm: number,
  paper: PaperSize = "A4",
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const [pw, ph] = PAPER_MM[paper];
  const page = doc.addPage([pw * PT_PER_MM, ph * PT_PER_MM]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pageH = ph * PT_PER_MM;
  // y in mm from the top of the page
  const Y = (mm: number) => pageH - mm * PT_PER_MM;
  const black = rgb(0, 0, 0);

  const text = (s: string, xMm: number, yMm: number, size = 10, b = false) =>
    page.drawText(s, {
      x: xMm * PT_PER_MM,
      y: Y(yMm),
      size,
      font: b ? bold : font,
      color: black,
    });

  text("Pattern Projector - calibration markers", 15, 15, 16, true);
  text(
    `Print at 100% / "Actual size" (no fit-to-page). Marker size: ${markerSizeMm} mm.`,
    15,
    22,
    10,
  );
  text(
    "Cut out each marker with its white margin. Place it on the mat with the arrow pointing to the TOP edge (away from you),",
    15,
    28,
    8,
  );
  text(
    "marker 0 at the top-left of the mat, 1 top-right, 2 bottom-right, 3 bottom-left. Keep them flat. Do not move them afterwards.",
    15,
    32,
    8,
  );

  const cell = markerSizeMm / MARKER_CELLS;
  const margin = cell * 1.2;
  const cellW = markerSizeMm + 2 * margin;
  const colX = [15, 15 + cellW + 10];
  const rowY = [50, 50 + cellW + 30];
  for (let id = 0; id < 4; id++) {
    const ox = colX[id % 2];
    const oy = rowY[Math.floor(id / 2)];
    // cut guide
    page.drawRectangle({
      x: ox * PT_PER_MM,
      y: Y(oy + cellW + 10),
      width: cellW * PT_PER_MM,
      height: (cellW + 10) * PT_PER_MM,
      borderColor: rgb(0.6, 0.6, 0.6),
      borderWidth: 0.5,
      borderDashArray: [3, 3],
    });
    const mx = ox + margin;
    const my = oy + margin + 8;
    const cells = markerCells(id);
    for (let r = 0; r < MARKER_CELLS; r++) {
      for (let c = 0; c < MARKER_CELLS; c++) {
        if (!cells[r][c]) continue;
        page.drawRectangle({
          x: (mx + c * cell) * PT_PER_MM,
          y: Y(my + (r + 1) * cell),
          width: cell * PT_PER_MM,
          height: cell * PT_PER_MM,
          color: black,
        });
      }
    }
    // "top" arrow above the marker
    const ax = mx + markerSizeMm / 2;
    const ay = oy + 6;
    page.drawLine({
      start: { x: ax * PT_PER_MM, y: Y(ay + 5) },
      end: { x: ax * PT_PER_MM, y: Y(ay - 3) },
      thickness: 1.2,
      color: black,
    });
    for (const dx of [-2.5, 2.5]) {
      page.drawLine({
        start: { x: ax * PT_PER_MM, y: Y(ay - 3) },
        end: { x: (ax + dx) * PT_PER_MM, y: Y(ay) },
        thickness: 1.2,
        color: black,
      });
    }
    text("TOP", ax + 5, ay + 1, 8, true);
    text(
      `Marker ${id} (${ROLE[id]} of mat)`,
      ox + 2,
      my + markerSizeMm + margin + 6,
      9,
      true,
    );
  }

  // scale bar
  const by = ph - 25;
  page.drawLine({
    start: { x: 15 * PT_PER_MM, y: Y(by) },
    end: { x: 115 * PT_PER_MM, y: Y(by) },
    thickness: 1,
    color: black,
  });
  for (const x of [15, 115]) {
    page.drawLine({
      start: { x: x * PT_PER_MM, y: Y(by - 2) },
      end: { x: x * PT_PER_MM, y: Y(by + 2) },
      thickness: 1,
      color: black,
    });
  }
  text(
    "This bar must measure exactly 100 mm. If it does not, your printer scaled the page.",
    15,
    by + 7,
    8,
  );
  return doc.save();
}
