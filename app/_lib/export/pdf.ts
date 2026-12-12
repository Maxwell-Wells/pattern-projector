/**
 * PDF writers (AFT-05): the true-scale projector file (one large page) and
 * the tiled printable file. Pure of the DOM; the source PDF bytes and any
 * captured rasters are passed in.
 */
import {
  PDFDocument,
  PDFFont,
  PDFName,
  PDFOperator,
  PDFPage,
  StandardFonts,
  clip,
  clipEvenOdd,
  closePath,
  concatTransformationMatrix,
  drawObject,
  endPath,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  setDashPattern,
  setGraphicsState,
  setLineWidth,
  setStrokingGrayscaleColor,
  setFillingGrayscaleColor,
  stroke,
  fill,
} from "@cantoo/pdf-lib";
import { Layers } from "../layers";
import { getPageNumbers, getRowsColumns } from "../get-page-numbers";
import { LineDirection, StitchSettings } from "../interfaces/stitch-settings";
import { getFormXObjectForPage, initDoc, toggleLayers } from "../pdfstitcher";
import { Pt, PtRect, geometry } from "../pieces";
import {
  ExportModel,
  ExportPiece,
  FOOTER_LINE_PT,
  PT_PER_MM,
  TEST_SQUARE_MM,
  TEST_SQUARE_IN,
  latin1,
  mmToPt,
  wrapText,
} from "./scene";
import {
  Tile,
  TileOptions,
  TilePlan,
  planTiles,
  registrationPoints,
  tilesWithContent,
} from "./tiling";

const { compose } = geometry;
type Affine = geometry.Affine;

export interface PdfSource {
  bytes: Uint8Array | ArrayBuffer;
  stitch: StitchSettings;
  layers: Layers;
  password?: string;
}

/** A captured raster of part of the source frame (fallback for non-PDF sources). */
export interface RasterClip {
  png: Uint8Array;
  /** Region of the source frame the PNG shows, pt. */
  region: PtRect;
}

export interface TrueScaleInput {
  model: ExportModel;
  /** Embed source pages as clipped vector content (needs a PDF source). */
  source?: PdfSource;
  /** Rasters per piece id; used when there is no vector source. */
  rasters?: Map<string, RasterClip>;
  /** Draw each piece's outline polygon over the content. Default true. */
  drawOutlines?: boolean;
}

const flipY = (h: number): Affine => [1, 0, 0, -1, 0, h];

function ringOps(pts: Pt[], H: number): PDFOperator[] {
  if (pts.length === 0) return [];
  const ops: PDFOperator[] = [moveTo(pts[0].x, H - pts[0].y)];
  for (const p of pts.slice(1)) ops.push(lineTo(p.x, H - p.y));
  ops.push(closePath());
  return ops;
}

function strokePath(pts: Pt[], H: number, close = false): PDFOperator[] {
  if (pts.length < 2) return [];
  const ops: PDFOperator[] = [moveTo(pts[0].x, H - pts[0].y)];
  for (const p of pts.slice(1)) ops.push(lineTo(p.x, H - p.y));
  if (close) ops.push(closePath());
  ops.push(stroke());
  return ops;
}

function cm(m: Affine): PDFOperator {
  return concatTransformationMatrix(m[0], m[1], m[2], m[3], m[4], m[5]);
}

function drawCentered(
  page: PDFPage,
  font: PDFFont,
  text: string,
  cx: number,
  y: number,
  size: number,
) {
  const t = latin1(text);
  const w = font.widthOfTextAtSize(t, size);
  page.drawText(t, { x: cx - w / 2, y, size, font });
}

/** Draws pieces' decorations, labels, test squares and the footer. */
function drawVectors(
  page: PDFPage,
  model: ExportModel,
  font: PDFFont,
  bold: PDFFont,
  drawOutlines: boolean,
) {
  const H = model.height;
  const ops: PDFOperator[] = [setStrokingGrayscaleColor(0)];
  for (const p of model.pieces) {
    // Outline
    if (drawOutlines || !p.raster) {
      ops.push(setLineWidth(p.raster ? 0.4 : 0.9));
      for (const r of [p.outline, ...p.holes])
        ops.push(...strokePath(r, H, true));
    }
    // Fold line (dash-dot)
    if (p.foldLine) {
      ops.push(
        pushGraphicsState(),
        setLineWidth(0.8),
        setDashPattern([14, 3, 2, 3], 0),
        ...strokePath(p.foldLine, H),
        popGraphicsState(),
      );
    }
    // Grainline, always drawn (D#7)
    if (p.grain) {
      ops.push(setLineWidth(1.4), ...strokePath(p.grain.line, H));
      ops.push(setFillingGrayscaleColor(0));
      for (const a of p.grain.arrows) {
        ops.push(...ringOps(a, H), fill());
      }
    }
    // Markings
    for (const m of p.markings) {
      ops.push(setLineWidth(0.6));
      if (m.kind === "line") ops.push(...strokePath(m.points, H));
      else if (m.kind === "notch")
        for (const q of m.points)
          ops.push(...strokePath([q, { x: q.x, y: q.y + 6 }], H));
      else if (m.kind === "point")
        for (const q of m.points) {
          ops.push(
            ...strokePath(
              [
                { x: q.x - 3, y: q.y },
                { x: q.x + 3, y: q.y },
              ],
              H,
            ),
            ...strokePath(
              [
                { x: q.x, y: q.y - 3 },
                { x: q.x, y: q.y + 3 },
              ],
              H,
            ),
          );
        }
    }
  }
  page.pushOperators(pushGraphicsState(), ...ops, popGraphicsState());

  for (const p of model.pieces) {
    for (const m of p.markings) {
      if (m.kind === "text" && m.text)
        page.drawText(latin1(m.text), {
          x: m.points[0].x,
          y: H - m.points[0].y,
          size: 7,
          font,
        });
    }
    const size = p.labelSize;
    const lh = size * 1.2;
    const top = p.labelPoint.y - ((p.labelLines.length - 1) * lh) / 2;
    p.labelLines.forEach((l, i) =>
      drawCentered(
        page,
        i === 0 ? bold : font,
        l,
        p.labelPoint.x,
        H - (top + i * lh) - size * 0.35,
        size,
      ),
    );
  }

  // Test squares: stroke centred on the exact edge, so edge-to-edge = size.
  for (const sq of model.testSquares) {
    drawTestSquare(page, sq.x, H - sq.y - sq.size, sq.size, sq.label, font);
  }

  // Footer credit
  const base = 6 + model.credits.length * FOOTER_LINE_PT;
  model.credits.forEach((c, i) => {
    page.drawText(latin1(c), {
      x: model.content.x,
      y: base - (i + 1) * FOOTER_LINE_PT + 8,
      size: 6.5,
      font,
    });
  });
}

export function drawTestSquare(
  page: PDFPage,
  x: number,
  y: number,
  size: number,
  label: string,
  font: PDFFont,
) {
  page.pushOperators(
    pushGraphicsState(),
    setStrokingGrayscaleColor(0),
    setLineWidth(0.5),
    rectangle(x, y, size, size),
    stroke(),
    popGraphicsState(),
  );
  page.drawText(
    `Test square ${latin1(label)}: each side must measure exactly ${latin1(label)}`,
    {
      x,
      y: y - 10,
      size: 7,
      font,
    },
  );
}

interface CellInfo {
  page: number;
  rect: PtRect;
  bbox: [number, number, number, number];
}

function cellsFor(
  doc: PDFDocument,
  source: PdfSource,
): { cells: CellInfo[]; pages: number[] } {
  const s = source.stitch;
  const count = doc.getPageCount();
  const pages = getPageNumbers(s.pageRange, count);
  const [rows, cols] = getRowsColumns(pages, s.lineCount, s.lineDirection);
  let tw = 0;
  let th = 0;
  const boxes = new Map<number, [number, number, number, number]>();
  for (const p of pages) {
    if (p <= 0) continue;
    const b = doc.getPage(p - 1).getCropBox();
    boxes.set(p, [b.x, b.y, b.x + b.width, b.y + b.height]);
    tw = Math.max(tw, b.width);
    th = Math.max(th, b.height);
  }
  const cellW = tw - s.edgeInsets.horizontal;
  const cellH = th - s.edgeInsets.vertical;
  const cells: CellInfo[] = [];
  pages.forEach((p, i) => {
    if (p <= 0) return;
    const colMajor = s.lineDirection === LineDirection.Row;
    const r = colMajor ? i % rows : Math.floor(i / cols);
    const c = colMajor ? Math.floor(i / rows) : i % cols;
    const bbox = boxes.get(p)!;
    cells.push({
      page: p,
      bbox,
      rect: {
        x: c * cellW,
        y: r * cellH,
        width: bbox[2] - bbox[0],
        height: bbox[3] - bbox[1],
      },
    });
  });
  return { cells, pages };
}

function bboxOf(pts: Pt[]): PtRect {
  return geometry.bounds(pts);
}

function overlaps(a: PtRect, b: PtRect) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/** Build the true-scale one-page document. */
export async function buildTrueScaleDoc(
  input: TrueScaleInput,
): Promise<PDFDocument> {
  const { model } = input;
  const H = model.height;
  const flip = flipY(H);
  let doc: PDFDocument;
  let cells: CellInfo[] = [];
  let hasInsets = false;
  const needsVector =
    input.source &&
    model.pieces.some((p) => p.raster && !input.rasters?.has(p.id));
  if (needsVector && input.source) {
    doc = await PDFDocument.load(input.source.bytes, {
      ignoreEncryption: true,
      password: input.source.password ?? "",
    });
    toggleLayers(doc, input.source.layers);
    cells = cellsFor(doc, input.source).cells;
    const pageNums = cells.map((c) => c.page);
    const refs = initDoc(doc, [...new Set(pageNums)]);
    (cells as (CellInfo & { ref?: unknown })[]).forEach((c) => {
      (c as CellInfo & { ref?: unknown }).ref = refs.get(c.page);
    });
    hasInsets =
      input.source.stitch.edgeInsets.horizontal !== 0 ||
      input.source.stitch.edgeInsets.vertical !== 0;
  } else {
    doc = await PDFDocument.create();
  }
  doc.setTitle(`${model.sourceName} (true-scale layout)`);
  doc.setProducer("Pattern Projector");
  doc.setCreator("Pattern Projector");
  doc.setSubject(model.credits.join(" | "));

  const page = doc.addPage([model.width, model.height]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const formNames = new Map<number, string>();
  const formName = (cell: CellInfo & { ref?: unknown }) => {
    let name = formNames.get(cell.page);
    if (!name) {
      const ref = getFormXObjectForPage(doc.context, cell.ref as never);
      if (!ref) return undefined;
      name = `SrcPage${cell.page}`;
      page.node.setXObject(PDFName.of(name), ref);
      formNames.set(cell.page, name);
    }
    return name;
  };
  if (hasInsets) {
    const gs = doc.context.register(
      doc.context.obj({ Type: "ExtGState", BM: "Darken" }),
    );
    page.node.setExtGState(PDFName.of("GSDarken"), gs);
  }

  let imgCount = 0;
  for (const p of model.pieces) {
    const clipRings = [p.clip, ...p.holes];
    const clipOps = [
      ...clipRings.flatMap((r) => ringOps(r, H)),
      clipEvenOdd(),
      endPath(),
    ];
    const raster = input.rasters?.get(p.id);
    if (raster) {
      const image = await doc.embedPng(raster.png);
      const name = `Raster${imgCount++}`;
      page.node.setXObject(PDFName.of(name), image.ref);
      const { x, y, width, height } = raster.region;
      const I: Affine = [width, 0, 0, -height, x, y + height];
      page.pushOperators(
        pushGraphicsState(),
        ...clipOps,
        cm(compose(flip, p.matrix, I)),
        drawObject(name),
        popGraphicsState(),
      );
    } else if (p.raster && input.source) {
      const pieceBox = bboxOf(p.clip.length ? p.clip : p.outline);
      // frame-space bbox of the clip → pieces' source bounds
      const inv = geometry.invert(p.matrix);
      const frameBox = bboxOf(geometry.applyAll(inv, p.clip));
      void pieceBox;
      for (const cell of cells) {
        if (!overlaps(cell.rect, frameBox)) continue;
        const name = formName(cell as CellInfo & { ref?: unknown });
        if (!name) continue;
        const [bx0, , , by1] = cell.bbox;
        const formToFrame: Affine = [
          1,
          0,
          0,
          -1,
          cell.rect.x - bx0,
          cell.rect.y + by1,
        ];
        page.pushOperators(
          pushGraphicsState(),
          ...clipOps,
          ...(hasInsets ? [setGraphicsState("GSDarken")] : []),
          cm(compose(flip, p.matrix, formToFrame)),
          drawObject(name),
          popGraphicsState(),
        );
      }
    }
  }
  drawVectors(page, model, font, bold, input.drawOutlines !== false);
  return doc;
}

export async function buildTrueScalePdf(
  input: TrueScaleInput,
): Promise<Uint8Array> {
  return (await buildTrueScaleDoc(input)).save();
}

export interface TiledOptions extends TileOptions {
  /** Don't print pages that have no piece on them. Default true. */
  skipBlank: boolean;
}

export interface TiledResult {
  bytes: Uint8Array;
  plan: TilePlan;
  printed: Tile[];
}

function stampText(
  page: PDFPage,
  font: PDFFont,
  t: string,
  x: number,
  y: number,
  size: number,
) {
  page.drawText(latin1(t), { x, y, size, font });
}

/** Tiled printable PDF: page map, test squares, then the tiles. */
export async function buildTiledPdf(
  input: TrueScaleInput,
  opts: TiledOptions,
): Promise<TiledResult> {
  // Test squares go on their own page: a square split over tiles can't be measured.
  const model = {
    ...input.model,
    testSquares: [] as ExportModel["testSquares"],
  };
  const contentDoc = await buildTrueScaleDoc({ ...input, model });
  const plan = planTiles(model.width, model.height, opts);
  const out = await PDFDocument.create();
  out.setTitle(`${model.sourceName} (tiled)`);
  out.setProducer("Pattern Projector");
  out.setSubject(model.credits.join(" | "));
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  const [embedded] = await out.embedPdf(contentDoc);

  const rects = model.pieces.map((p) => p.bounds);
  const printed = opts.skipBlank ? tilesWithContent(plan, rects) : plan.tiles;
  const printedSet = new Set(printed.map((t) => t.label));
  const { pageWidth: PW, pageHeight: PH, margin: m } = plan;
  const fullCredit = model.credits;

  // ---- Page 1: map
  const map = out.addPage([PW, PH]);
  stampText(map, bold, `Page map: ${model.sourceName}`, m, PH - m - 12, 12);
  const areaW = PW - 2 * m;
  const areaH = (PH - 2 * m) * 0.5;
  const sc = Math.min(areaW / model.width, areaH / model.height);
  const mx = m;
  const my = PH - m - 26 - model.height * sc; // bottom of thumbnail
  map.drawPage(embedded, {
    x: mx,
    y: my,
    width: model.width * sc,
    height: model.height * sc,
  });
  map.drawRectangle({
    x: mx,
    y: my,
    width: model.width * sc,
    height: model.height * sc,
    borderWidth: 0.4,
    borderColor: undefined,
  });
  for (const t of plan.tiles) {
    const tx = mx + t.x * sc;
    const tw = Math.min(plan.printableW, model.width - t.x) * sc;
    const th = Math.min(plan.printableH, model.height - t.y) * sc;
    const ty =
      my +
      model.height * sc -
      (t.y + Math.min(plan.printableH, model.height - t.y)) * sc;
    const on = printedSet.has(t.label);
    map.pushOperators(
      pushGraphicsState(),
      setLineWidth(on ? 0.8 : 0.3),
      setDashPattern(on ? [] : [3, 3], 0),
      rectangle(tx, ty, tw, th),
      stroke(),
      popGraphicsState(),
    );
    const lab = latin1(t.label);
    const size = Math.max(7, Math.min(28, Math.min(tw, th) * 0.35));
    map.drawText(lab, {
      x: tx + tw / 2 - bold.widthOfTextAtSize(lab, size) / 2,
      y: ty + th / 2 - size * 0.35,
      size,
      font: bold,
      opacity: on ? 0.55 : 0.2,
    });
  }
  const info = [
    `${printed.length} page${printed.length === 1 ? "" : "s"} to print (grid ${plan.cols} x ${plan.rows}, labelled ${plan.tiles[0].label} to ${plan.tiles[plan.tiles.length - 1].label}).`,
    ...(printed.length < plan.tiles.length
      ? ["Dashed tiles are blank and are not printed."]
      : []),
    "Print at 100% / Actual size. Do not use Fit to page or Scale to fit.",
    `Overlap ${(plan.overlap / PT_PER_MM).toFixed(0)} mm: line up the cross marks of neighbouring pages and tape them together.`,
    "Next page: test squares. Measure them before you assemble.",
  ];
  let ly = my - 16;
  for (const l of info) {
    stampText(map, font, l, m, ly, 9);
    ly -= 12;
  }
  ly -= 6;
  for (const l of fullCredit.flatMap((c) => wrapText(c, 110))) {
    stampText(map, font, l, m, ly, 7);
    ly -= 9;
  }

  // ---- Page 2: test squares
  const sq = out.addPage([PW, PH]);
  stampText(
    sq,
    bold,
    "Test squares: check the print scale",
    m,
    PH - m - 12,
    12,
  );
  const a = mmToPt(TEST_SQUARE_MM);
  const b = TEST_SQUARE_IN * 72;
  const gap = 28;
  if (m + a + gap + b <= PW - m) {
    drawTestSquare(sq, m, PH - m - 40 - a, a, "10 cm", font);
    drawTestSquare(sq, m + a + gap, PH - m - 40 - b, b, '4"', font);
  } else {
    drawTestSquare(sq, m, PH - m - 40 - a, a, "10 cm", font);
    drawTestSquare(sq, m, PH - m - 40 - a - 30 - b, b, '4"', font);
  }
  stampText(
    sq,
    font,
    "If a square is not exact, your printer is scaling the page. Fix that before assembling.",
    m,
    m + 6,
    8,
  );

  // ---- Tiles
  printed.forEach((t, i) => {
    const pg = out.addPage([PW, PH]);
    const pa = plan.printableW;
    const ph = plan.printableH;
    pg.pushOperators(
      pushGraphicsState(),
      rectangle(m, m, pa, ph),
      clip(),
      endPath(),
    );
    pg.drawPage(embedded, {
      x: m - t.x,
      y: PH - m + t.y - model.height,
      width: model.width,
      height: model.height,
    });
    pg.pushOperators(popGraphicsState());
    // Registration crosses, overlap edges
    const ops: PDFOperator[] = [
      setStrokingGrayscaleColor(0),
      setLineWidth(0.4),
    ];
    for (const p of registrationPoints(plan, t)) {
      const x = m + p.x - t.x;
      const y = PH - (m + p.y - t.y);
      ops.push(
        ...strokePath(
          [
            { x: x - 7, y: PH - y },
            { x: x + 7, y: PH - y },
          ],
          PH,
        ),
      );
      ops.push(
        ...strokePath(
          [
            { x, y: PH - y - 7 },
            { x, y: PH - y + 7 },
          ],
          PH,
        ),
      );
    }
    if (plan.overlap > 0) {
      ops.push(setDashPattern([2, 3], 0), setStrokingGrayscaleColor(0.5));
      if (t.col < plan.cols - 1) {
        const x = m + plan.stepX * 0 + (plan.printableW - plan.overlap);
        ops.push(
          ...strokePath(
            [
              { x, y: PH - m },
              { x, y: m },
            ],
            PH,
          ),
        );
      }
      if (t.col > 0) {
        const x = m + plan.overlap;
        ops.push(
          ...strokePath(
            [
              { x, y: PH - m },
              { x, y: m },
            ],
            PH,
          ),
        );
      }
      if (t.row < plan.rows - 1) {
        const y = m + (plan.printableH - plan.overlap);
        ops.push(
          ...strokePath(
            [
              { x: m, y },
              { x: PW - m, y },
            ],
            PH,
          ),
        );
      }
      if (t.row > 0) {
        const y = m + plan.overlap;
        ops.push(
          ...strokePath(
            [
              { x: m, y },
              { x: PW - m, y },
            ],
            PH,
          ),
        );
      }
    }
    pg.pushOperators(pushGraphicsState(), ...ops, popGraphicsState());
    // Labels in the margin
    const fs = Math.min(14, m * 0.55);
    stampText(pg, bold, t.label, m, PH - m + 4, fs + 2);
    stampText(
      pg,
      font,
      `Page ${t.label}  (${i + 1} of ${printed.length})  -  ${model.sourceName}`,
      m + 40,
      PH - m + 6,
      7,
    );
    const nb: [string, number, number][] = [];
    const lab = (r: number, c: number) =>
      plan.tiles.find((x) => x.row === r && x.col === c)?.label;
    if (t.col < plan.cols - 1)
      nb.push([`${lab(t.row, t.col + 1)} >`, PW - m - 30, PH / 2]);
    if (t.col > 0) nb.push([`< ${lab(t.row, t.col - 1)}`, 2, PH / 2]);
    if (t.row < plan.rows - 1)
      nb.push([`v ${lab(t.row + 1, t.col)}`, PW / 2 - 8, 4]);
    if (t.row > 0) nb.push([`^ ${lab(t.row - 1, t.col)}`, PW / 2 - 8, PH - 10]);
    for (const [s, x, y] of nb) stampText(pg, bold, s, x, y, 7);
    // Condensed credit in the bottom margin
    const per = Math.floor(pa / 3.1);
    const lines = wrapText(fullCredit.join(" | "), per).slice(0, 3);
    lines.forEach((l, k) => stampText(pg, font, l, m, m - 9 - k * 6.5, 5.5));
  });

  return { bytes: await out.save(), plan, printed };
}
