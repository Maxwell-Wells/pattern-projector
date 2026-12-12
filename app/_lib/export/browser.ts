/**
 * Browser-only parts of the export (AFT-05): capturing rasters of the rendered
 * source page, drawing the layout image, reading copyright text, saving files.
 * Not unit tested (needs a real DOM and canvas).
 */
import { PT_TO_PX, Piece, PtRect, geometry } from "../pieces";
import {
  MAX_CAPTURE_AREA,
  captureLayout,
  captureResolution,
} from "../pieces/dom-capture";
import { findCopyright } from "./copyright";
import { ExportModel, ExportPiece, MM_PER_PT } from "./scene";
import type { RasterClip } from "./pdf";

export interface CapturedRaster {
  canvas: HTMLCanvasElement;
  /** Region of the source frame the canvas shows, pt. */
  region: PtRect;
}

/** Capture the page region under each raster piece's clip (source frame). */
export async function captureRasters(
  pieces: Piece[],
  container: HTMLElement,
  patternScale: number,
  dpi: number,
): Promise<Map<string, CapturedRaster>> {
  const out = new Map<string, CapturedRaster>();
  const f = PT_TO_PX * patternScale;
  for (const p of pieces) {
    if (p.source.kind !== "raster") continue;
    const clip = p.source.clip?.length ? p.source.clip : p.outline;
    const b = geometry.bounds(clip);
    const pad = 2;
    const region: PtRect = {
      x: b.x - pad,
      y: b.y - pad,
      width: b.width + 2 * pad,
      height: b.height + 2 * pad,
    };
    const layoutRegion: PtRect = {
      x: region.x * f,
      y: region.y * f,
      width: region.width * f,
      height: region.height * f,
    };
    // canvas px per layout px so that the result has `dpi`
    const wanted = dpi / 96;
    const res = captureResolution(
      layoutRegion.width,
      layoutRegion.height,
      wanted,
      MAX_CAPTURE_AREA,
    );
    const canvas = await captureLayout(
      container,
      layoutRegion,
      res,
      patternScale,
    );
    if (canvas) out.set(p.id, { canvas, region });
  }
  return out;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))),
      "image/png",
    ),
  );
}

export async function toRasterClips(
  captured: Map<string, CapturedRaster>,
): Promise<Map<string, RasterClip>> {
  const out = new Map<string, RasterClip>();
  for (const [id, c] of captured) {
    const blob = await canvasToBlob(c.canvas);
    out.set(id, {
      png: new Uint8Array(await blob.arrayBuffer()),
      region: c.region,
    });
  }
  return out;
}

function ringPath(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
) {
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

function drawPiece(
  ctx: CanvasRenderingContext2D,
  p: ExportPiece,
  raster: CapturedRaster | undefined,
) {
  if (raster) {
    ctx.save();
    ctx.beginPath();
    ringPath(ctx, p.clip);
    p.holes.forEach((h) => ringPath(ctx, h));
    ctx.clip("evenodd");
    const m = p.matrix;
    const r = raster.region;
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.drawImage(raster.canvas, r.x, r.y, r.width, r.height);
    ctx.restore();
  }
  ctx.strokeStyle = "#000";
  ctx.lineWidth = raster ? 0.4 : 0.9;
  ctx.beginPath();
  ringPath(ctx, p.outline);
  p.holes.forEach((h) => ringPath(ctx, h));
  ctx.stroke();
  if (p.foldLine) {
    ctx.save();
    ctx.setLineDash([14, 3, 2, 3]);
    ctx.beginPath();
    ctx.moveTo(p.foldLine[0].x, p.foldLine[0].y);
    ctx.lineTo(p.foldLine[1].x, p.foldLine[1].y);
    ctx.stroke();
    ctx.restore();
  }
  if (p.grain) {
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(p.grain.line[0].x, p.grain.line[0].y);
    ctx.lineTo(p.grain.line[1].x, p.grain.line[1].y);
    ctx.stroke();
    ctx.fillStyle = "#000";
    for (const a of p.grain.arrows) {
      ctx.beginPath();
      ringPath(ctx, a);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lh = p.labelSize * 1.2;
  const top = p.labelPoint.y - ((p.labelLines.length - 1) * lh) / 2;
  p.labelLines.forEach((l, i) => {
    ctx.font = `${i === 0 ? "bold " : ""}${p.labelSize}px Helvetica, Arial, sans-serif`;
    ctx.fillText(l, p.labelPoint.x, top + i * lh);
  });
}

/** Layout image for sharing. `dpi` is pixels per inch of the true-scale layout. */
export async function renderLayoutPng(
  model: ExportModel,
  rasters: Map<string, CapturedRaster>,
  maxSidePx = 4096,
  dpi = 150,
): Promise<Blob> {
  const k0 = dpi / 72;
  const k = Math.min(k0, maxSidePx / Math.max(model.width, model.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(model.width * k));
  canvas.height = Math.max(1, Math.round(model.height * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(k, k);
  for (const p of model.pieces) drawPiece(ctx, p, rasters.get(p.id));
  ctx.fillStyle = "#000";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = "6.5px Helvetica, Arial, sans-serif";
  const base = model.height - 6 - model.credits.length * 9;
  model.credits.forEach((c, i) =>
    ctx.fillText(c, model.content.x, base + (i + 1) * 9),
  );
  return canvasToBlob(canvas);
}

/** Pixel size of the PNG, for display. */
export function pngSizeMm(model: ExportModel) {
  return { w: model.width * MM_PER_PT, h: model.height * MM_PER_PT };
}

export function downloadBlob(
  data: Blob | Uint8Array | string,
  name: string,
  type: string,
) {
  const blob =
    data instanceof Blob ? data : new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Copyright lines on the source file (PDF text layer or SVG text). */
export async function detectCopyright(
  file: File,
  password = "",
): Promise<string[]> {
  try {
    if (
      file.name.toLowerCase().endsWith(".svg") ||
      file.type === "image/svg+xml"
    ) {
      const text = await file.text();
      return findCopyright(text.split(/<[^>]*>/));
    }
    const { pdfjs } = await import("react-pdf");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.js",
      import.meta.url,
    ).toString();
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjs.getDocument({ data, password }).promise;
    const lines: string[] = [];
    const pages = new Set([1, 2, pdf.numPages]);
    for (const n of pages) {
      if (n < 1 || n > pdf.numPages) continue;
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      let cur = "";
      let lastY: number | null = null;
      for (const it of content.items as {
        str: string;
        transform: number[];
        hasEOL?: boolean;
      }[]) {
        const y = it.transform?.[5] ?? 0;
        if (lastY !== null && Math.abs(y - lastY) > 2 && cur) {
          lines.push(cur);
          cur = "";
        }
        cur += (cur ? " " : "") + it.str;
        lastY = y;
        if (it.hasEOL) {
          lines.push(cur);
          cur = "";
        }
      }
      if (cur) lines.push(cur);
    }
    return findCopyright(lines);
  } catch (e) {
    console.warn("Copyright detection failed", e);
    return [];
  }
}
