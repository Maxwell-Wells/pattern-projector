/**
 * Printable piece labels (TRK-02): label data and a PDF sheet built with
 * @cantoo/pdf-lib, with an optional QR code to an in-app deep link.
 */
import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";
import {
  Material,
  Piece,
  isMirroredCopy,
  materialKey,
} from "@/_lib/pieces/model";
import { encodeQr } from "@/_lib/qr";

export interface LabelData {
  pieceId: string;
  title: string;
  size: string;
  material: string;
  quantity: number;
  /** "L", "R", "L+R" or "" (right-side indicator). */
  side: string;
  project: string;
  /** Copy number when printing one label per copy, else 0. */
  copy: number;
  link: string | null;
}

export interface LabelOptions {
  perCopy: boolean;
  qr: boolean;
  firstIsLeft: boolean;
  projectName: string;
  /** Origin + locale prefix, e.g. "https://x.app/en"; null = no links. */
  linkBase: string | null;
  projectId: string;
  materialName: (m: Material, custom?: string) => string;
  untitled: string;
}

export function deepLink(base: string, projectId: string, pieceId: string) {
  return `${base}/calibrate?project=${encodeURIComponent(projectId)}&piece=${encodeURIComponent(pieceId)}`;
}

export function buildLabels(pieces: Piece[], o: LabelOptions): LabelData[] {
  const out: LabelData[] = [];
  const L = o.firstIsLeft ? "L" : "R";
  const R = o.firstIsLeft ? "R" : "L";
  for (const p of pieces) {
    if (p.recutOf) continue;
    const title =
      (p.number ? `${p.number}. ` : "") + (p.name.trim() || o.untitled);
    for (const c of p.cuts) {
      const base = {
        pieceId: p.id,
        title,
        size: p.size,
        material: o.materialName(c.material, c.customMaterial),
        project: o.projectName,
        link: o.linkBase ? deepLink(o.linkBase, o.projectId, p.id) : null,
      };
      const pair = c.mirrorRule === "pair" && !p.onFold;
      if (o.perCopy) {
        for (let i = 0; i < c.quantity; i++) {
          out.push({
            ...base,
            quantity: c.quantity,
            copy: i + 1,
            side: pair ? (isMirroredCopy(c, i) ? R : L) : "",
          });
        }
      } else {
        out.push({
          ...base,
          quantity: c.quantity,
          copy: 0,
          side: pair && c.quantity >= 2 ? `${L}+${R}` : "",
        });
      }
    }
  }
  return out;
}

export interface SheetPreset {
  id: string;
  /** Page size in pt. */
  page: [number, number];
  cols: number;
  rows: number;
  margin: [number, number]; // left/right, top/bottom pt
}

const MM = 72 / 25.4;
export const SHEET_PRESETS: SheetPreset[] = [
  {
    id: "a4-3x8",
    page: [210 * MM, 297 * MM],
    cols: 3,
    rows: 8,
    margin: [0, 4.5 * MM],
  },
  {
    id: "a4-2x4",
    page: [210 * MM, 297 * MM],
    cols: 2,
    rows: 4,
    margin: [5 * MM, 8 * MM],
  },
  { id: "letter-3x10", page: [612, 792], cols: 3, rows: 10, margin: [11, 36] },
  { id: "letter-2x4", page: [612, 792], cols: 2, rows: 4, margin: [18, 36] },
];

/** WinAnsi-safe text (the built-in PDF fonts cannot draw arrows etc.). */
export function pdfSafe(s: string): string {
  return s
    .replace(/[←-⇿]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7e -ÿ]/g, "?");
}

/** Number of label cells per page. */
export const perPage = (s: SheetPreset) => s.cols * s.rows;

export function pageCount(n: number, s: SheetPreset): number {
  return Math.max(1, Math.ceil(n / perPage(s)));
}

export async function buildLabelPdf(
  labels: LabelData[],
  preset: SheetPreset,
  options: { qr: boolean; guides: boolean },
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [pw, ph] = preset.page;
  const cw = (pw - preset.margin[0] * 2) / preset.cols;
  const ch = (ph - preset.margin[1] * 2) / preset.rows;
  const pages = pageCount(labels.length, preset);
  for (let pg = 0; pg < pages; pg++) {
    const page = pdf.addPage([pw, ph]);
    for (let i = 0; i < perPage(preset); i++) {
      const label = labels[pg * perPage(preset) + i];
      if (!label) break;
      const col = i % preset.cols;
      const row = Math.floor(i / preset.cols);
      const x = preset.margin[0] + col * cw;
      const y = ph - preset.margin[1] - (row + 1) * ch;
      if (options.guides)
        page.drawRectangle({
          x,
          y,
          width: cw,
          height: ch,
          borderColor: rgb(0.75, 0.75, 0.75),
          borderWidth: 0.5,
        });
      const pad = Math.min(cw, ch) * 0.07;
      const qrSize =
        options.qr && label.link ? Math.min(ch - pad * 2, cw * 0.38) : 0;
      if (qrSize > 0 && label.link) {
        const m = encodeQr(label.link, "L", { maxVersion: 10 });
        const quiet = 2;
        const cell = qrSize / (m.length + quiet * 2);
        const qx = x + cw - pad - qrSize;
        const qy = y + (ch - qrSize) / 2;
        for (let r = 0; r < m.length; r++)
          for (let c = 0; c < m.length; c++)
            if (m[r][c])
              page.drawRectangle({
                x: qx + (c + quiet) * cell,
                y: qy + qrSize - (r + quiet + 1) * cell,
                width: cell + 0.05,
                height: cell + 0.05,
                color: rgb(0, 0, 0),
              });
      }
      const textW = cw - pad * 2 - (qrSize ? qrSize + pad : 0);
      const fit = (t: string, f: typeof font, size: number) => {
        const s = pdfSafe(t);
        const w = f.widthOfTextAtSize(s, size);
        return w > textW ? size * (textW / w) : size;
      };
      const titleSize = fit(label.title, bold, Math.min(16, ch * 0.28));
      let ty = y + ch - pad - titleSize;
      page.drawText(pdfSafe(label.title), {
        x: x + pad,
        y: ty,
        size: titleSize,
        font: bold,
      });
      const small = Math.min(9, ch * 0.16);
      const lines = [
        [label.material, label.size && `size ${label.size}`]
          .filter(Boolean)
          .join("  "),
        `cut ${label.copy ? `${label.copy} of ${label.quantity}` : label.quantity}` +
          (label.side ? `   ${label.side}` : ""),
        label.project,
      ];
      for (const l of lines) {
        if (!l) continue;
        ty -= small * 1.25;
        if (ty < y + pad * 0.5) break;
        const sz = fit(l, font, small);
        page.drawText(pdfSafe(l), { x: x + pad, y: ty, size: sz, font });
      }
      if (label.side && label.copy) {
        // Large side marker for single copies of a pair.
        const sz = Math.min(ch * 0.4, 28);
        page.drawText(label.side, {
          x: x + textW + pad - bold.widthOfTextAtSize(label.side, sz),
          y: y + pad,
          size: sz,
          font: bold,
          color: rgb(0.3, 0.1, 0.5),
        });
      }
    }
  }
  return pdf.save();
}

export { materialKey };
