/**
 * Browser-only: rasterise part of the rendered source layout (PDF page
 * canvases or the SVG <object>) into a new canvas. Used to clip pieces from
 * the page and for auto-detect. Not unit tested (needs a real DOM/canvas).
 */
import { PtRect } from "./model";

/** Offset of `el` within `ancestor`, ignoring CSS transforms. */
function offsetWithin(
  el: HTMLElement,
  ancestor: HTMLElement,
): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== ancestor) {
    x += node.offsetLeft;
    y += node.offsetTop;
    const parent = node.offsetParent as HTMLElement | null;
    if (parent && parent !== ancestor && !ancestor.contains(parent)) {
      // ancestor is not positioned: correct by its own offset.
      x -= ancestor.offsetLeft;
      y -= ancestor.offsetTop;
      break;
    }
    node = parent;
  }
  return { x, y };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

/** Largest canvas area to allocate for one capture. */
export const MAX_CAPTURE_AREA = 12_000_000;

/**
 * Draw `region` (layout px) of the source layout under `container` into a
 * canvas with `res` canvas pixels per layout px. White background; overlapping
 * stitched pages are combined with "darken" like the viewer does.
 */
export async function captureLayout(
  container: HTMLElement,
  region: PtRect,
  res: number,
  patternScale: number,
): Promise<HTMLCanvasElement | null> {
  const w = Math.max(1, Math.round(region.width * res));
  const h = Math.max(1, Math.round(region.height * res));
  if (w * h > MAX_CAPTURE_AREA * 1.01) return null;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "darken";
  ctx.imageSmoothingEnabled = true;

  let drew = false;
  const canvases = Array.from(container.querySelectorAll("canvas"));
  for (const c of canvases) {
    if (c.width === 0 || c.height === 0 || c.offsetWidth === 0) continue;
    const o = offsetWithin(c, container);
    const dx = (o.x - region.x) * res;
    const dy = (o.y - region.y) * res;
    const dw = c.offsetWidth * res;
    const dh = c.offsetHeight * res;
    if (dx > w || dy > h || dx + dw < 0 || dy + dh < 0) continue;
    ctx.drawImage(c, dx, dy, dw, dh);
    drew = true;
  }

  const object = container.querySelector("object");
  const svg = object?.contentDocument?.querySelector("svg");
  if (object && svg) {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute("style");
    const sw = svg.width.baseVal.value;
    const sh = svg.height.baseVal.value;
    clone.setAttribute("width", String(sw));
    clone.setAttribute("height", String(sh));
    const xml = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
    try {
      const img = await loadImage(url);
      const o = offsetWithin(object, container);
      ctx.drawImage(
        img,
        (o.x - region.x) * res,
        (o.y - region.y) * res,
        sw * patternScale * res,
        sh * patternScale * res,
      );
      drew = true;
    } catch {
      // Unreadable SVG: leave white.
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return drew ? out : null;
}

/** Resolution (canvas px per layout px) so the area stays under `maxArea`. */
export function captureResolution(
  width: number,
  height: number,
  wanted: number,
  maxArea = MAX_CAPTURE_AREA,
): number {
  const area = width * height;
  if (area <= 0) return wanted;
  return Math.min(wanted, Math.sqrt(maxArea / area));
}
