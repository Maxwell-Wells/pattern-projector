import { Point } from "@/_lib/point";

export type LineColourName =
  | "white"
  | "green"
  | "yellow"
  | "cyan"
  | "magenta"
  | "red";

export const LINE_COLOURS: Record<
  LineColourName,
  { hex: string; rgb: [number, number, number]; hue: number }
> = {
  white: { hex: "#ffffff", rgb: [255, 255, 255], hue: 0 },
  green: { hex: "#00ff00", rgb: [0, 255, 0], hue: 120 },
  yellow: { hex: "#ffff00", rgb: [255, 255, 0], hue: 60 },
  cyan: { hex: "#00ffff", rgb: [0, 255, 255], hue: 180 },
  magenta: { hex: "#ff00ff", rgb: [255, 0, 255], hue: 300 },
  red: { hex: "#ff0000", rgb: [255, 0, 0], hue: 0 },
};

export const LINE_COLOUR_NAMES = Object.keys(LINE_COLOURS) as LineColourName[];

export interface FabricSample {
  rgb: [number, number, number];
  /** Luma standard deviation relative to 255 (texture / print busyness). */
  texture: number;
  pixels: number;
}

function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

/**
 * Samples the fabric colour from an RGBA camera frame taken while the
 * projector shows black. Uses the per-channel median over a pixel grid inside
 * `region` (polygon in image pixels), which ignores small markers or lines.
 */
export function sampleFabric(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  region: Point[] | null,
  step = 4,
): FabricSample | null {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const luma: number[] = [];
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (region && !pointInPolygon({ x, y }, region)) continue;
      const i = (y * width + x) * 4;
      r.push(rgba[i]);
      g.push(rgba[i + 1]);
      b.push(rgba[i + 2]);
      luma.push(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
    }
  }
  if (r.length < 10) return null;
  const meanL = luma.reduce((s, v) => s + v, 0) / luma.length;
  const sd = Math.sqrt(
    luma.reduce((s, v) => s + (v - meanL) ** 2, 0) / luma.length,
  );
  return {
    rgb: [median(r), median(g), median(b)],
    texture: sd / 255,
    pixels: r.length,
  };
}

function lin(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: [number, number, number]): number {
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

export function rgbToLab(rgb: [number, number, number]): [number, number, number] {
  const r = lin(rgb[0]);
  const g = lin(rgb[1]);
  const b = lin(rgb[2]);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

export function deltaE(a: [number, number, number], b: [number, number, number]) {
  const la = rgbToLab(a);
  const lb = rgbToLab(b);
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
}

/**
 * Visibility score of a line colour on a fabric colour: CIELAB lightness
 * difference plus a small weight on the chroma difference. Lightness dominates
 * because a projected line is seen mainly as a bright stroke; the hue term
 * breaks ties and demotes a line that matches the fabric's hue.
 */
export function visibility(
  line: [number, number, number],
  fabric: [number, number, number],
): number {
  const a = rgbToLab(line);
  const b = rgbToLab(fabric);
  return Math.abs(a[0] - b[0]) + 0.1 * Math.hypot(a[1] - b[1], a[2] - b[2]);
}

export interface ColourScore {
  colour: LineColourName;
  /** Visibility score (higher is more visible); see `visibility`. */
  score: number;
  /** WCAG-style luminance contrast ratio, 1..21. */
  luminanceRatio: number;
}

export interface ContrastSuggestion {
  best: LineColourName;
  ranking: ColourScore[];
  busy: boolean;
  /** The fabric is so light that a projected line (which only adds light) will be weak whatever its colour. */
  lightFabric: boolean;
}

/** Ranks the six candidate line colours against a fabric sample. */
export function suggestLineColour(sample: FabricSample): ContrastSuggestion {
  const fl = relativeLuminance(sample.rgb);
  const ranking = LINE_COLOUR_NAMES.map((colour) => {
    const rgb = LINE_COLOURS[colour].rgb;
    const ll = relativeLuminance(rgb);
    const hi = Math.max(ll, fl);
    const lo = Math.min(ll, fl);
    return {
      colour,
      score: visibility(rgb, sample.rgb),
      luminanceRatio: (hi + 0.05) / (lo + 0.05),
    };
  }).sort((a, b) => b.score - a.score);
  return {
    best: ranking[0].colour,
    ranking,
    busy: sample.texture > 0.12,
    lightFabric: fl > 0.6,
  };
}

/**
 * CSS filters that turn the page's black-on-white pattern into a coloured line
 * on black, like the Dark theme but tinted. The values were tuned by rendering
 * a white pixel through each filter in Chromium and checking it lands on the
 * pure colour (the existing Green theme's sepia recipe only gives a pale tint).
 */
const FILTERS: Record<LineColourName, string> = {
  white: "invert(1)",
  yellow: "invert(1) sepia(1) saturate(10000%) hue-rotate(0deg)",
  cyan: "invert(1) sepia(1) saturate(10000%) hue-rotate(100deg)",
  green:
    "invert(1) sepia(1) saturate(10000%) hue-rotate(15deg) brightness(0.6) contrast(100)",
  magenta:
    "invert(1) sepia(1) saturate(10000%) hue-rotate(190deg) brightness(0.6) contrast(100)",
  red: "invert(1) sepia(1) saturate(10000%) hue-rotate(285deg) brightness(0.6) contrast(100)",
};

export function lineColourFilter(colour: LineColourName): string {
  return FILTERS[colour];
}
