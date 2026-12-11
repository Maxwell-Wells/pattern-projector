// Custom display style: line colour, background, width, halo, shadow aids,
// brightness and accessibility options. The pattern is recoloured with an
// SVG filter (see buildStyleFilter) that turns dark ink into the chosen
// line colour, so rendering stays at full resolution.

import { hexToRgb, isHexColor, mixHex } from "@/_lib/color";

export enum HaloMode {
  None = "none",
  Outline = "outline",
  Double = "double",
}

export interface DisplayStyle {
  /** Colour of pattern lines (Custom theme). */
  lineColor: string;
  /** Colour of the background (Custom theme). */
  backgroundColor: string;
  /** Thickening in CSS px added on each side of the line (1px = 1/96 in on the fabric). */
  lineWidth: number;
  /** Draw the original, unthickened line as a thin core inside the thick band. */
  showTrueLine: boolean;
  coreColor: string;
  haloMode: HaloMode;
  haloColor: string;
  /** Halo width in CSS px. */
  haloWidth: number;
  /** Extend straight horizontal/vertical lines past their ends and corners. */
  extendLines: boolean;
  /** Extension length in CSS px. */
  extendLength: number;
  /** Wash of white light added to the background, 0..0.5. */
  backgroundLevel: number;
  /** Also light the area outside the pattern pages. */
  washOutside: boolean;
  /** Overall output intensity for every theme, 0.2..1. */
  brightness: number;
  /** Colour for overlays and tools (line tool, flip lines, messages); null keeps the classic colours. */
  accentColor: string | null;
  /** Text size multiplier for text drawn on the projection. */
  overlayTextScale: number;
  /** Size multiplier for menus and the header. */
  uiScale: number;
}

export const LINE_COLOR_PRESETS = [
  { key: "white", color: "#ffffff" },
  { key: "green", color: "#32cd32" },
  { key: "yellow", color: "#ffff00" },
  { key: "cyan", color: "#00ffff" },
  { key: "magenta", color: "#ff00ff" },
  { key: "red", color: "#ff0000" },
  { key: "black", color: "#000000" },
];

export const BACKGROUND_PRESETS = [
  { key: "black", color: "#000000" },
  { key: "darkGrey", color: "#262626" },
  { key: "white", color: "#ffffff" },
];

// Okabe & Ito palette: distinguishable with all common colour-vision deficiencies.
export const ACCENT_PRESETS = [
  { key: "orange", color: "#e69f00" },
  { key: "skyBlue", color: "#56b4e9" },
  { key: "bluishGreen", color: "#009e73" },
  { key: "yellow", color: "#f0e442" },
  { key: "blue", color: "#0072b2" },
  { key: "vermillion", color: "#d55e00" },
  { key: "reddishPurple", color: "#cc79a7" },
];

export const FABRIC_SWATCHES = [
  { key: "white", color: "#f4f4f0" },
  { key: "cream", color: "#eee3c8" },
  { key: "lightGrey", color: "#b8b8b8" },
  { key: "black", color: "#1a1a1a" },
  { key: "navy", color: "#1f2a4d" },
  { key: "red", color: "#a31f24" },
  { key: "green", color: "#2e6b3a" },
  { key: "mustard", color: "#c99a2e" },
  { key: "pink", color: "#e8a5b8" },
  { key: "brown", color: "#6b4a2f" },
  { key: "denim", color: "#3b5a80" },
];

export const UI_SCALES = [1, 1.25, 1.5];

export const LIMITS = {
  lineWidth: { min: 0, max: 12 },
  haloWidth: { min: 1, max: 8 },
  extendLength: { min: 4, max: 48 },
  backgroundLevel: { min: 0, max: 0.5 },
  brightness: { min: 0.2, max: 1 },
  overlayTextScale: { min: 1, max: 3 },
  uiScale: { min: 1, max: 1.5 },
};

/** Straight runs shorter than about 2 × this (CSS px) are not extended. */
export const EXTEND_MIN_RUN = 16;

export function getDefaultDisplayStyle(): DisplayStyle {
  return {
    lineColor: "#ffffff",
    backgroundColor: "#000000",
    lineWidth: 0,
    showTrueLine: false,
    coreColor: "#000000",
    haloMode: HaloMode.None,
    haloColor: "#000000",
    haloWidth: 2,
    extendLines: false,
    extendLength: 12,
    backgroundLevel: 0,
    washOutside: false,
    brightness: 1,
    accentColor: null,
    overlayTextScale: 1,
    uiScale: 1,
  };
}

function clampNumber(
  value: unknown,
  { min, max }: { min: number; max: number },
  fallback: number,
): number {
  const n = Number(value);
  if (value === null || value === undefined || !Number.isFinite(n)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, n));
}

/** Validate a style loaded from storage, filling in defaults for anything missing or invalid. */
export function sanitizeDisplayStyle(value: unknown): DisplayStyle {
  const d = getDefaultDisplayStyle();
  if (typeof value !== "object" || value === null) {
    return d;
  }
  const v = value as Record<string, unknown>;
  const color = (x: unknown, fallback: string) =>
    isHexColor(x) ? x.toLowerCase() : fallback;
  const bool = (x: unknown, fallback: boolean) =>
    typeof x === "boolean" ? x : fallback;
  return {
    lineColor: color(v.lineColor, d.lineColor),
    backgroundColor: color(v.backgroundColor, d.backgroundColor),
    lineWidth: Math.round(clampNumber(v.lineWidth, LIMITS.lineWidth, 0)),
    showTrueLine: bool(v.showTrueLine, d.showTrueLine),
    coreColor: color(v.coreColor, d.coreColor),
    haloMode: Object.values(HaloMode).includes(v.haloMode as HaloMode)
      ? (v.haloMode as HaloMode)
      : d.haloMode,
    haloColor: color(v.haloColor, d.haloColor),
    haloWidth: Math.round(
      clampNumber(v.haloWidth, LIMITS.haloWidth, d.haloWidth),
    ),
    extendLines: bool(v.extendLines, d.extendLines),
    extendLength: Math.round(
      clampNumber(v.extendLength, LIMITS.extendLength, d.extendLength),
    ),
    backgroundLevel: clampNumber(
      v.backgroundLevel,
      LIMITS.backgroundLevel,
      d.backgroundLevel,
    ),
    washOutside: bool(v.washOutside, d.washOutside),
    brightness: clampNumber(v.brightness, LIMITS.brightness, d.brightness),
    accentColor: v.accentColor === null ? null : color(v.accentColor, "") || null,
    overlayTextScale: clampNumber(
      v.overlayTextScale,
      LIMITS.overlayTextScale,
      d.overlayTextScale,
    ),
    uiScale: clampNumber(v.uiScale, LIMITS.uiScale, d.uiScale),
  };
}

/** Background inside the pattern, including the white wash. */
export function washedBackground(style: DisplayStyle): string {
  return mixHex(style.backgroundColor, "#ffffff", style.backgroundLevel);
}

/** Background outside the pattern pages. */
export function outsideBackground(style: DisplayStyle): string {
  return style.washOutside
    ? washedBackground(style)
    : style.backgroundColor;
}

export interface StylePreset {
  /** Translation key (built-in) or user-given name (saved). */
  id: string;
  /** Properties the preset sets; the rest of the style is kept. */
  style: Partial<DisplayStyle>;
  /** Tested for deuteranopia, protanopia and tritanopia (see display-style.spec.ts). */
  colorBlindSafe?: boolean;
}

export const BUILT_IN_PRESETS: StylePreset[] = [
  {
    id: "brightWhite",
    style: {
      lineColor: "#ffffff",
      backgroundColor: "#000000",
      backgroundLevel: 0,
      haloMode: HaloMode.None,
    },
  },
  {
    id: "yellowSkyBlue",
    colorBlindSafe: true,
    style: {
      lineColor: "#f0e442",
      backgroundColor: "#000000",
      accentColor: "#56b4e9",
      haloMode: HaloMode.None,
    },
  },
  {
    id: "whiteOrange",
    colorBlindSafe: true,
    style: {
      lineColor: "#ffffff",
      backgroundColor: "#000000",
      accentColor: "#e69f00",
      haloMode: HaloMode.None,
    },
  },
  {
    id: "skyBlueYellow",
    colorBlindSafe: true,
    style: {
      lineColor: "#56b4e9",
      backgroundColor: "#000000",
      accentColor: "#f0e442",
      haloMode: HaloMode.None,
    },
  },
  {
    id: "blackOnLitBlue",
    colorBlindSafe: true,
    style: {
      lineColor: "#000000",
      backgroundColor: "#ffffff",
      accentColor: "#0072b2",
      haloMode: HaloMode.None,
      backgroundLevel: 0,
    },
  },
  {
    id: "busyPrint",
    style: {
      lineColor: "#ffffff",
      backgroundColor: "#000000",
      backgroundLevel: 0.25,
      washOutside: true,
      haloMode: HaloMode.Outline,
      haloColor: "#000000",
      haloWidth: 3,
      lineWidth: 1,
    },
  },
  {
    id: "lowGlare",
    style: {
      lineColor: "#32cd32",
      backgroundColor: "#000000",
      backgroundLevel: 0,
      brightness: 0.55,
      haloMode: HaloMode.None,
    },
  },
  {
    id: "highVisibility",
    style: {
      lineColor: "#ffff00",
      backgroundColor: "#000000",
      backgroundLevel: 0.12,
      washOutside: true,
      lineWidth: 3,
      showTrueLine: true,
      coreColor: "#000000",
      haloMode: HaloMode.Double,
      haloColor: "#000000",
      haloWidth: 2,
      extendLines: true,
      extendLength: 16,
      brightness: 1,
    },
  },
  {
    id: "lowVision",
    style: {
      lineColor: "#ffff00",
      backgroundColor: "#000000",
      backgroundLevel: 0,
      lineWidth: 6,
      showTrueLine: true,
      coreColor: "#000000",
      haloMode: HaloMode.None,
      accentColor: "#56b4e9",
      overlayTextScale: 2.5,
      uiScale: 1.5,
      brightness: 1,
    },
  },
];

export function applyPreset(
  style: DisplayStyle,
  preset: StylePreset,
): DisplayStyle {
  return sanitizeDisplayStyle({ ...style, ...preset.style });
}

// ----- Saved presets -----

export const SAVED_PRESETS_KEY = "displayStylePresets";

export function loadSavedPresets(storage: Storage): StylePreset[] {
  try {
    const raw = storage.getItem(SAVED_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === "string" && p.id.trim().length > 0)
      .map((p) => ({ id: p.id, style: sanitizeDisplayStyle(p.style) }));
  } catch (e) {
    return [];
  }
}

export function savePreset(
  presets: StylePreset[],
  name: string,
  style: DisplayStyle,
): StylePreset[] {
  const id = name.trim();
  if (!id) return presets;
  const others = presets.filter((p) => p.id !== id);
  return [...others, { id, style: { ...style } }];
}

export function deletePreset(presets: StylePreset[], id: string) {
  return presets.filter((p) => p.id !== id);
}

// ----- SVG filter -----

export interface FilterPrimitive {
  tag: string;
  attrs: Record<string, string | number>;
  children?: FilterPrimitive[];
}

/**
 * Build the SVG filter primitives that recolour the pattern.
 *
 * The source is dark ink on white paper. The filter:
 * 1. turns ink into an alpha mask (alpha = opacity × (1 - luminance)),
 * 2. optionally thickens it (dilate), keeping it centred on the line,
 * 3. optionally extends straight horizontal/vertical runs past their ends
 *    (erode then dilate along one axis),
 * 4. paints the background, halo rings, line and true-line core.
 *
 * Set `morphology` to false for browsers without feMorphology support in CSS
 * filters (Safari); then only the colours are applied.
 */
export function buildStyleFilter(
  style: DisplayStyle,
  { morphology = true }: { morphology?: boolean } = {},
): FilterPrimitive[] {
  const p: FilterPrimitive[] = [];
  const dilate = (input: string, radius: string | number, result: string) =>
    p.push({
      tag: "feMorphology",
      attrs: { in: input, operator: "dilate", radius, result },
    });
  const erode = (input: string, radius: string | number, result: string) =>
    p.push({
      tag: "feMorphology",
      attrs: { in: input, operator: "erode", radius, result },
    });
  const paint = (
    mask: string,
    color: string,
    result: string,
    opacity: number = 1,
  ) => {
    p.push({
      tag: "feFlood",
      attrs: {
        floodColor: color,
        floodOpacity: opacity,
        result: `${result}Flood`,
      },
    });
    p.push({
      tag: "feComposite",
      attrs: { in: `${result}Flood`, in2: mask, operator: "in", result },
    });
  };

  p.push({
    tag: "feColorMatrix",
    attrs: {
      in: "SourceGraphic",
      type: "matrix",
      values: "0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -0.2126 -0.7152 -0.0722 1 0",
      result: "ink",
    },
  });

  const thick = morphology && style.lineWidth > 0;
  let line = "ink";
  if (thick) {
    // Dilating by r grows the line by r on each side, so it stays centred.
    dilate("ink", style.lineWidth, "thick");
    line = "thick";
  }

  let shape = line;
  const extend = morphology && style.extendLines;
  if (extend) {
    const L = EXTEND_MIN_RUN;
    const E = style.extendLength;
    erode(line, `${L} 0`, "runX");
    dilate("runX", `${L + E} 0`, "extX");
    erode(line, `0 ${L}`, "runY");
    dilate("runY", `0 ${L + E}`, "extY");
    p.push({
      tag: "feMerge",
      attrs: { result: "ext" },
      children: [
        { tag: "feMergeNode", attrs: { in: "extX" } },
        { tag: "feMergeNode", attrs: { in: "extY" } },
      ],
    });
    p.push({
      tag: "feMerge",
      attrs: { result: "shape" },
      children: [
        { tag: "feMergeNode", attrs: { in: line } },
        { tag: "feMergeNode", attrs: { in: "ext" } },
      ],
    });
    shape = "shape";
  }

  const layers: string[] = [];
  p.push({
    tag: "feFlood",
    attrs: { floodColor: washedBackground(style), result: "bg" },
  });
  layers.push("bg");

  if (morphology && style.haloMode !== HaloMode.None) {
    const w = style.haloWidth;
    if (style.haloMode === HaloMode.Double) {
      dilate(shape, w * 2, "outerMask");
      paint("outerMask", style.lineColor, "outer");
      layers.push("outer");
    }
    dilate(shape, w, "haloMask");
    paint("haloMask", style.haloColor, "halo");
    layers.push("halo");
  }

  if (extend) {
    // Extensions are dimmer than the real line so they aren't mistaken for it.
    paint("ext", style.lineColor, "extLayer", 0.55);
    layers.push("extLayer");
  }

  paint(line, style.lineColor, "lineLayer");
  layers.push("lineLayer");

  if (thick && style.showTrueLine) {
    paint("ink", style.coreColor, "core");
    layers.push("core");
  }

  p.push({
    tag: "feMerge",
    attrs: {},
    children: layers.map((l) => ({ tag: "feMergeNode", attrs: { in: l } })),
  });
  return p;
}

/**
 * Recolour rendered pattern pixels in place (for browsers that can't use the
 * SVG filter on canvases). Dark ink becomes the line colour and white paper
 * the background; anti-aliased edges are blended.
 */
export function recolorImageData(
  data: Uint8ClampedArray,
  lineColor: string,
  backgroundColor: string,
) {
  const line = hexToRgb(lineColor).map((c) => c * 255);
  const bg = hexToRgb(backgroundColor).map((c) => c * 255);
  const lut = [0, 1, 2].map((ch) => {
    const t = new Uint8ClampedArray(256);
    for (let lum = 0; lum < 256; lum++) {
      const ink = 1 - lum / 255;
      t[lum] = bg[ch] + (line[ch] - bg[ch]) * ink;
    }
    return t;
  });
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(
      0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2],
    );
    data[i] = lut[0][lum];
    data[i + 1] = lut[1][lum];
    data[i + 2] = lut[2][lum];
  }
}
