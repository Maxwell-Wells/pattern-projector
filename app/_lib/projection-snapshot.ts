import Matrix from "ml-matrix";
import { Line } from "@/_lib/interfaces/line";
import { fitSize } from "@/_lib/line-controls";

export const SNAPSHOT_ROOT_ATTR = "data-projection-root";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Position of an element relative to the projection root, in pattern px. */
function offsetWithin(el: HTMLElement, root: HTMLElement): Rect | null {
  let x = 0;
  let y = 0;
  let cur: HTMLElement | null = el;
  while (cur && cur !== root) {
    x += cur.offsetLeft;
    y += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
  }
  if (cur !== root) return null;
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

async function svgToImage(
  object: HTMLObjectElement,
): Promise<{ img: HTMLImageElement; w: number; h: number } | null> {
  const svg = object.contentDocument?.querySelector("svg");
  if (!svg) return null;
  const w = svg.width.baseVal.value;
  const h = svg.height.baseVal.value;
  if (!w || !h) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute("style"); // drop the pattern-scale transform
  clone.setAttribute("width", String(w));
  clone.setAttribute("height", String(h));
  const xml = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("svg"));
      img.src = url;
    });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
  return { img, w, h };
}

export interface SnapshotOptions {
  /** Element whose canvases / svg make up the pattern (in pattern px). */
  root: HTMLElement;
  /** Pattern px to mat px (the "local transform"). */
  transform: Matrix;
  /** The calibrated mat area in CSS px. */
  matWidth: number;
  matHeight: number;
  /** Largest side of the produced image in px. */
  maxSize: number;
  /** Measure lines in pattern space. */
  lines?: Line[];
  selectedLine?: number;
  jpegQuality?: number;
}

export interface Snapshot {
  width: number;
  height: number;
  /** Base64 JPEG without the data: prefix. */
  data: string;
}

/**
 * Renders what is on the mat (the pattern through the local transform, not
 * the keystone-corrected projector output) into a small JPEG. It is always
 * drawn on a white background; the remote applies the theme with CSS.
 */
export async function snapshotMat(
  opts: SnapshotOptions,
): Promise<Snapshot | null> {
  const { root, transform, matWidth, matHeight } = opts;
  if (!(matWidth > 0 && matHeight > 0)) return null;
  const {
    width,
    height,
    scale: k,
  } = fitSize(matWidth, matHeight, opts.maxSize);
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);

  const m = (r: number, c: number) => transform.get(r, c);
  const apply = () =>
    ctx.setTransform(
      k * m(0, 0),
      k * m(1, 0),
      k * m(0, 1),
      k * m(1, 1),
      k * m(0, 2),
      k * m(1, 2),
    );

  for (const canvas of Array.from(root.querySelectorAll("canvas"))) {
    if (canvas.width === 0 || canvas.height === 0) continue;
    const r = offsetWithin(canvas, root);
    if (!r || r.w === 0 || r.h === 0) continue;
    apply();
    try {
      ctx.drawImage(canvas, r.x, r.y, r.w, r.h);
    } catch {}
  }
  for (const object of Array.from(root.querySelectorAll("object"))) {
    const r = offsetWithin(object, root);
    const svg = r && (await svgToImage(object));
    if (!r || !svg) continue;
    // The viewer scales the svg element (pattern scale); object stays 1:1.
    const patternScale =
      new DOMMatrix(
        getComputedStyle(
          object.contentDocument!.querySelector("svg") as SVGSVGElement,
        ).transform,
      ).a || 1;
    apply();
    ctx.drawImage(
      svg.img,
      r.x,
      r.y,
      svg.w * patternScale,
      svg.h * patternScale,
    );
  }

  // Calibrated mat boundary.
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.strokeStyle = "#888";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, matWidth - 2, matHeight - 2);

  // Measure lines (purple, like on the projection); the selected one is bold.
  const lines = opts.lines ?? [];
  lines.forEach((line, i) => {
    const a = transformXY(line[0], transform);
    const b = transformXY(line[1], transform);
    ctx.strokeStyle = "#9333ea";
    ctx.lineWidth = (i === opts.selectedLine ? 6 : 3) / k;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  });

  const url = out.toDataURL("image/jpeg", opts.jpegQuality ?? 0.7);
  const comma = url.indexOf(",");
  return { width, height, data: url.slice(comma + 1) };
}

function transformXY(p: { x: number; y: number }, m: Matrix) {
  return {
    x: m.get(0, 0) * p.x + m.get(0, 1) * p.y + m.get(0, 2),
    y: m.get(1, 0) * p.x + m.get(1, 1) * p.y + m.get(1, 2),
  };
}
