/* eslint-disable @typescript-eslint/no-var-requires */
// Generates a one-page test pattern PDF with two closed pattern pieces, each
// with a grainline (line with arrowheads) and a label. Coordinates are in PDF
// points (origin bottom-left). Exported so the e2e test knows where they are.
const { PDFDocument, rgb } = require("@cantoo/pdf-lib");
const fs = require("fs");

const PAGE = { width: 612, height: 792 };
// Piece A: 3" x 5" rectangle. Piece B: a pentagon (bodice-like).
const PIECES = [
  {
    name: "Front",
    outline: [
      [72, 360],
      [288, 360],
      [288, 720],
      [72, 720],
    ],
    grain: [
      [180, 400],
      [180, 680],
    ],
    labelAt: [100, 540],
    inside: [110, 450],
  },
  {
    name: "Back",
    outline: [
      [340, 360],
      [540, 360],
      [540, 620],
      [440, 700],
      [340, 620],
    ],
    grain: [
      [440, 400],
      [440, 620],
    ],
    labelAt: [370, 500],
    inside: [380, 420],
  },
];

async function makeTestPattern(path) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([PAGE.width, PAGE.height]);
  const black = rgb(0, 0, 0);
  for (const p of PIECES) {
    const pts = p.outline;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      page.drawLine({
        start: { x: a[0], y: a[1] },
        end: { x: b[0], y: b[1] },
        thickness: 1.5,
        color: black,
      });
    }
    const [g0, g1] = p.grain;
    page.drawLine({
      start: { x: g0[0], y: g0[1] },
      end: { x: g1[0], y: g1[1] },
      thickness: 1,
      color: black,
    });
    for (const [tip, dir] of [
      [g1, -1],
      [g0, 1],
    ]) {
      page.drawLine({
        start: { x: tip[0], y: tip[1] },
        end: { x: tip[0] - 6, y: tip[1] + dir * 10 },
        thickness: 1,
      });
      page.drawLine({
        start: { x: tip[0], y: tip[1] },
        end: { x: tip[0] + 6, y: tip[1] + dir * 10 },
        thickness: 1,
      });
    }
    page.drawText(p.name, { x: p.labelAt[0], y: p.labelAt[1], size: 14 });
  }
  fs.writeFileSync(path, await doc.save());
}

module.exports = { makeTestPattern, PIECES, PAGE };

if (require.main === module) {
  makeTestPattern(process.argv[2] || "test-pattern.pdf");
}
