import { extractPageGeometry, PageGeometry } from "@/_lib/line-styles";
import {
  detectTestSquare,
  findSquares,
  ScaleCheckResult,
  TextItem,
} from "@/_lib/scale-check";

/** The parts of a pdf.js PDFPageProxy used here. */
export interface AnalysablePage {
  pageNumber: number;
  userUnit?: number;
  getOperatorList: () => Promise<{
    fnArray: ArrayLike<number>;
    argsArray: ArrayLike<any>;
  }>;
  getTextContent: () => Promise<{ items: any[] }>;
}

export async function getPageGeometry(
  page: AnalysablePage,
): Promise<PageGeometry> {
  return extractPageGeometry(await page.getOperatorList());
}

/** Text items with a position, in PDF user space. */
export async function getPageTexts(page: AnalysablePage): Promise<TextItem[]> {
  const content = await page.getTextContent();
  const texts: TextItem[] = [];
  for (const item of content.items) {
    if (typeof item?.str !== "string" || !item.str.trim()) continue;
    const t = item.transform as number[];
    // Centre of the run, assuming it is roughly horizontal.
    const angle = Math.atan2(t[1], t[0]);
    const w = Number(item.width) || 0;
    const h = Number(item.height) || 0;
    texts.push({
      str: item.str,
      x: t[4] + (Math.cos(angle) * w) / 2 - (Math.sin(angle) * h) / 2,
      y: t[5] + (Math.sin(angle) * w) / 2 + (Math.cos(angle) * h) / 2,
    });
  }
  return texts;
}

/** PDF units per millimetre for a page. */
export function pdfUnitsPerMm(userUnit = 1) {
  return 72 / 25.4 / (userUnit || 1);
}

/** Looks for a test square on one page. */
export async function detectTestSquareOnPage(
  page: AnalysablePage,
  geometry?: PageGeometry,
): Promise<Omit<ScaleCheckResult, "date" | "source"> | null> {
  const g = geometry ?? (await getPageGeometry(page));
  const perMm = pdfUnitsPerMm(page.userUnit);
  // 8 mm to 20 cm sides.
  const squares = findSquares(g.subpaths, 8 * perMm, 200 * perMm);
  if (squares.length === 0) return null;
  const texts = await getPageTexts(page);
  const r = detectTestSquare(squares, texts, perMm);
  return r ? { ...r, page: page.pageNumber } : null;
}

/**
 * Finds which stitched tile a pattern point is on, and the point inside it.
 * Mirrors the CSS grid in PdfViewer: cells of cellWidth x cellHeight, filled
 * column by column when `columnFlow` (line direction "row"), else row by row.
 */
export function locateTile(
  p: { x: number; y: number },
  pages: number[],
  rows: number,
  columns: number,
  columnFlow: boolean,
  cellWidth: number,
  cellHeight: number,
): { page: number; x: number; y: number } | null {
  if (cellWidth <= 0 || cellHeight <= 0) return null;
  const col = Math.floor(p.x / cellWidth);
  const row = Math.floor(p.y / cellHeight);
  if (col < 0 || row < 0 || col >= columns || row >= rows) return null;
  const index = columnFlow ? col * rows + row : row * columns + col;
  const page = pages[index];
  if (!page) return null;
  return { page, x: p.x - col * cellWidth, y: p.y - row * cellHeight };
}
