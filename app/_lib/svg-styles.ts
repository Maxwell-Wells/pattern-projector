/**
 * Line styles, "my size" and the test square for SVG patterns. The SVG is
 * shown in an <object>, so its DOM can be styled directly.
 */

import { Layers } from "@/_lib/layers";
import {
  LineStyle,
  mergeStyles,
  normalizeColor,
  normalizeDash,
  PATTERN_COLOR,
  styleKey,
} from "@/_lib/line-styles";
import { DetectedSquare } from "@/_lib/pattern-analyzer";
import { detectTestSquare, Square, TextItem } from "@/_lib/scale-check";
import {
  SizeIsolation,
  strokeRule,
  themedHighlightColor,
} from "@/_lib/size-isolation";

const SHAPES = "path,line,polyline,polygon,rect,circle,ellipse";
const PX_PER_MM = 96 / 25.4;

interface Original {
  display: string;
  opacity: string;
  stroke: string;
  strokeWidth: string;
}

export interface SvgStyleIndex {
  entries: { el: SVGGraphicsElement; key: string; width: number }[];
  keyOf: Map<Element, string>;
  originals: Map<Element, Original>;
  styles: LineStyle[];
}

/** Reads the stroke style of every shape. Call once, before restyling. */
export function indexSvgStyles(svg: SVGSVGElement): SvgStyleIndex {
  const view = svg.ownerDocument.defaultView ?? window;
  const entries: SvgStyleIndex["entries"] = [];
  const keyOf = new Map<Element, string>();
  const originals = new Map<Element, Original>();
  const counts = new Map<string, LineStyle>();
  for (const el of Array.from(svg.querySelectorAll(SHAPES))) {
    const cs = view.getComputedStyle(el);
    const stroke = cs.stroke;
    if (!stroke || stroke === "none") continue;
    const color = stroke.startsWith("url")
      ? PATTERN_COLOR
      : normalizeColor(stroke);
    if (!color) continue;
    const width = parseFloat(cs.strokeWidth);
    if (width === 0) continue;
    const w = Number.isFinite(width) ? width : 1;
    const dash =
      !cs.strokeDasharray || cs.strokeDasharray === "none"
        ? []
        : normalizeDash(cs.strokeDasharray.split(/[\s,]+/).map(parseFloat));
    const key = styleKey(color, w, dash);
    const g = el as SVGGraphicsElement;
    entries.push({ el: g, key, width: w });
    keyOf.set(el, key);
    originals.set(el, {
      display: g.style.display,
      opacity: g.style.opacity,
      stroke: g.style.stroke,
      strokeWidth: g.style.strokeWidth,
    });
    const s = counts.get(key);
    if (s) s.count++;
    else counts.set(key, { key, color, width: w, dash, count: 1 });
  }
  return {
    entries,
    keyOf,
    originals,
    styles: mergeStyles([Array.from(counts.values())]),
  };
}

/** Applies show/ghost/hide/highlight to the SVG's shapes and layers. */
export function applySvgSizeIsolation(
  svg: SVGSVGElement,
  index: SvgStyleIndex,
  layers: Layers,
  state: SizeIsolation,
  invertedTheme: boolean,
) {
  const highlight = themedHighlightColor(state.highlightColor, invertedTheme);
  const mineKey = state.mySize?.kind === "layer" ? state.mySize.key : null;
  const mineLayer = mineKey ? svg.getElementById(mineKey) : null;

  for (const [key, layer] of Object.entries(layers)) {
    const g = svg.getElementById(key) as SVGElement | null;
    if (!g) continue;
    const isMine = key === mineKey;
    g.style.display = layer.visible || isMine ? "" : "none";
    g.style.opacity =
      !isMine && state.ghostLayers.includes(key)
        ? String(state.ghostLevel)
        : "";
  }

  for (const { el, key, width } of index.entries) {
    const o = index.originals.get(el);
    if (!o) continue;
    el.style.display = o.display;
    el.style.opacity = o.opacity;
    el.style.stroke = o.stroke;
    el.style.strokeWidth = o.strokeWidth;
    let rule = strokeRule(state, key);
    if (rule === "show" && mineLayer?.contains(el)) rule = "highlight";
    if (rule === "hide") {
      el.style.display = "none";
    } else if (rule === "ghost") {
      el.style.opacity = String(state.ghostLevel);
    } else if (rule === "highlight") {
      const m = el.getScreenCTM();
      const pxPerUnit = m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1;
      el.style.stroke = highlight;
      el.style.strokeWidth = String(
        Math.max(width * 2, 2.5 / (pxPerUnit || 1)),
      );
    }
  }
}

/**
 * Style key of the stroked shape nearest to `p` (pattern CSS px, which are
 * the <object>'s viewport coordinates), sampling a small neighbourhood.
 */
export function hitTestSvgStyle(
  svg: SVGSVGElement,
  index: SvgStyleIndex,
  p: { x: number; y: number },
  tolerance: number,
): string | null {
  const doc = svg.ownerDocument;
  const step = Math.max(1, tolerance / 4);
  let best: string | null = null;
  let bestDist = Infinity;
  for (let dy = -tolerance; dy <= tolerance; dy += step) {
    for (let dx = -tolerance; dx <= tolerance; dx += step) {
      const d = Math.hypot(dx, dy);
      if (d > tolerance || d >= bestDist) continue;
      for (const el of doc.elementsFromPoint(p.x + dx, p.y + dy)) {
        const key = index.keyOf.get(el);
        if (key) {
          best = key;
          bestDist = d;
          break;
        }
      }
    }
  }
  return best;
}

/** Looks for a labelled test square, measuring it as rendered (CSS px). */
export function detectSvgTestSquare(
  svg: SVGSVGElement,
  patternScale: number,
): DetectedSquare | null {
  const scale = patternScale || 1;
  const squares: Square[] = [];
  for (const el of Array.from(
    svg.querySelectorAll("rect,path,polygon,polyline"),
  )) {
    const g = el as SVGGeometryElement;
    const r = g.getBoundingClientRect();
    const w = r.width / scale;
    const h = r.height / scale;
    if (w < 8 * PX_PER_MM || w > 200 * PX_PER_MM) continue;
    if (Math.abs(w - h) / Math.max(w, h) > 0.02) continue;
    if (el.tagName.toLowerCase() !== "rect") {
      // An outline whose length is the bbox perimeter is the bbox itself.
      try {
        const bbox = g.getBBox();
        const pxPerUnit = bbox.width > 0 ? w / bbox.width : 0;
        const perimeter = g.getTotalLength() * pxPerUnit;
        if (Math.abs(perimeter - 2 * (w + h)) / (2 * (w + h)) > 0.02) continue;
      } catch {
        continue;
      }
    }
    squares.push({
      cx: (r.left + r.width / 2) / scale,
      cy: -(r.top + r.height / 2) / scale,
      width: w,
      height: h,
    });
  }
  if (squares.length === 0) return null;
  const texts: TextItem[] = [];
  for (const el of Array.from(svg.querySelectorAll("text"))) {
    const str = el.textContent?.trim();
    if (!str) continue;
    const r = el.getBoundingClientRect();
    texts.push({
      str,
      x: (r.left + r.width / 2) / scale,
      y: -(r.top + r.height / 2) / scale,
    });
  }
  return detectTestSquare(squares, texts, PX_PER_MM);
}
