import { Point } from "@/_lib/point";
import { Grainline, Notch } from "./editing";
import { TracedPath } from "./vectorize";

export const LAYER_NAMES = {
  reference: "Reference photo",
  outline: "Traced outline",
  notches: "Notches",
  grainline: "Grainline",
} as const;

export interface DigitizedSvgInput {
  /** Size of the sheet in millimetres: the SVG is exactly this big. */
  widthMm: number;
  heightMm: number;
  /** data: URL of the rectified photo, covering the whole sheet. */
  imageHref?: string | null;
  paths?: TracedPath[];
  notches?: Notch[];
  grainline?: Grainline | null;
  strokeMm?: number;
}

const f = (n: number) => String(+n.toFixed(3));

export function pathData(path: TracedPath): string {
  if (path.points.length === 0) return "";
  const d = path.points
    .map((p, i) => `${i === 0 ? "M" : "L"}${f(p.x)} ${f(p.y)}`)
    .join(" ");
  return path.closed ? `${d} Z` : d;
}

function arrowHead(tip: Point, from: Point, size: number): string {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  const bx = tip.x - ux * size;
  const by = tip.y - uy * size;
  const w = size * 0.35;
  return `${f(tip.x)},${f(tip.y)} ${f(bx - uy * w)},${f(by + ux * w)} ${f(bx + uy * w)},${f(by - ux * w)}`;
}

/**
 * Builds the SVG: sized in real millimetres (width/height in mm and a matching
 * viewBox, so the viewer projects it at true scale), with one Inkscape-style
 * layer per kind of content. Empty layers are still written so layer toggles
 * and later editing are predictable.
 */
export function buildDigitizedSvg(input: DigitizedSvgInput): string {
  const stroke = input.strokeMm ?? 0.35;
  const { widthMm: w, heightMm: h } = input;
  const layer = (id: string, label: string, body: string) =>
    `  <g id="${id}" inkscape:groupmode="layer" inkscape:label="${label}">\n${body}  </g>\n`;
  const photo = input.imageHref
    ? `    <image x="0" y="0" width="${f(w)}" height="${f(h)}" preserveAspectRatio="none" xlink:href="${input.imageHref}" href="${input.imageHref}"/>\n`
    : "";
  const outline = (input.paths ?? [])
    .map(
      (p) =>
        `    <path d="${pathData(p)}" fill="none" stroke="#000000" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/>\n`,
    )
    .join("");
  const notches = (input.notches ?? [])
    .map(
      (n) =>
        `    <line x1="${f(n.from.x)}" y1="${f(n.from.y)}" x2="${f(n.to.x)}" y2="${f(n.to.y)}" stroke="#000000" stroke-width="${stroke * 1.5}" stroke-linecap="butt"/>\n`,
    )
    .join("");
  let grain = "";
  const g = input.grainline;
  if (g) {
    const head = Math.min(6, Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) / 4);
    grain =
      `    <line x1="${f(g.a.x)}" y1="${f(g.a.y)}" x2="${f(g.b.x)}" y2="${f(g.b.y)}" stroke="#000000" stroke-width="${stroke}"/>\n` +
      `    <polygon points="${arrowHead(g.a, g.b, head)}" fill="#000000"/>\n` +
      `    <polygon points="${arrowHead(g.b, g.a, head)}" fill="#000000"/>\n`;
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${f(w)}mm" height="${f(h)}mm" viewBox="0 0 ${f(w)} ${f(h)}">\n` +
    layer("reference-photo", LAYER_NAMES.reference, photo) +
    layer("traced-outline", LAYER_NAMES.outline, outline) +
    layer("notches", LAYER_NAMES.notches, notches) +
    layer("grainline", LAYER_NAMES.grainline, grain) +
    `</svg>\n`
  );
}
