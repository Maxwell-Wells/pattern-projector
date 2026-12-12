/**
 * Single-size isolation ("My size") and line-style visibility.
 *
 * Each line style and each layer can be shown, ghosted (very low contrast) or
 * hidden. One style or layer can be chosen as "my size": it is drawn bold in
 * the highlight colour, while the others are ghosted.
 */

import { normalizeColor, normalizeDash, styleKey } from "@/_lib/line-styles";

export type Visibility = "show" | "ghost" | "hide";

export interface MySize {
  kind: "style" | "layer";
  key: string;
}

export interface SizeIsolation {
  /** Per style key; missing means "show". */
  styles: { [key: string]: Visibility };
  /** Layers the user ghosted (layer hiding stays in the layer menu state). */
  ghostLayers: string[];
  mySize: MySize | null;
  /** Opacity of ghosted lines, 0..1. The menu keeps it at 5% or more so
   * ghosting never hides lines (grainlines must stay visible); 0 would hide. */
  ghostLevel: number;
  highlightColor: string;
}

export const DEFAULT_GHOST_LEVEL = 0.2;
export const DEFAULT_HIGHLIGHT_COLOR = "#e6007e";

export function getDefaultSizeIsolation(): SizeIsolation {
  return {
    styles: {},
    ghostLayers: [],
    mySize: null,
    ghostLevel: DEFAULT_GHOST_LEVEL,
    highlightColor: DEFAULT_HIGHLIGHT_COLOR,
  };
}

export type SizeIsolationAction =
  | { type: "set"; state: SizeIsolation }
  | { type: "set-style"; key: string; visibility: Visibility }
  | { type: "toggle-style"; key: string }
  | { type: "set-layer-ghost"; key: string; ghost: boolean }
  | {
      type: "set-my-size";
      mySize: MySize | null;
      /** Every style and visible layer, so the others can be ghosted. */
      styleKeys: string[];
      layerKeys: string[];
    }
  | { type: "set-ghost-level"; ghostLevel: number }
  | { type: "set-highlight-color"; color: string }
  | { type: "reset-styles" };

export function sizeIsolationReducer(
  state: SizeIsolation,
  action: SizeIsolationAction,
): SizeIsolation {
  switch (action.type) {
    case "set":
      return action.state;
    case "set-style":
      return {
        ...state,
        styles: { ...state.styles, [action.key]: action.visibility },
      };
    case "toggle-style": {
      const current = state.styles[action.key] ?? "show";
      return {
        ...state,
        styles: {
          ...state.styles,
          [action.key]: current === "show" ? "hide" : "show",
        },
      };
    }
    case "set-layer-ghost": {
      const ghostLayers = state.ghostLayers.filter((k) => k !== action.key);
      if (action.ghost) ghostLayers.push(action.key);
      return { ...state, ghostLayers };
    }
    case "set-my-size": {
      const { mySize, styleKeys, layerKeys } = action;
      if (mySize === null) {
        // Back to normal: ghosted items are shown again, hidden stay hidden.
        const styles = Object.fromEntries(
          Object.entries(state.styles).map(([k, v]) => [
            k,
            v === "ghost" ? "show" : v,
          ]),
        );
        return { ...state, mySize: null, styles, ghostLayers: [] };
      }
      // Ghost every other item of the same kind that is currently shown.
      const styles = { ...state.styles };
      let ghostLayers = [...state.ghostLayers];
      if (mySize.kind === "style") {
        for (const k of styleKeys) {
          if (k === mySize.key) styles[k] = "show";
          else if ((styles[k] ?? "show") === "show") styles[k] = "ghost";
        }
      } else {
        ghostLayers = layerKeys.filter((k) => k !== mySize.key);
      }
      return { ...state, mySize, styles, ghostLayers };
    }
    case "set-ghost-level":
      return {
        ...state,
        ghostLevel: Math.max(0, Math.min(1, action.ghostLevel)),
      };
    case "set-highlight-color":
      return {
        ...state,
        highlightColor: normalizeColor(action.color) ?? state.highlightColor,
      };
    case "reset-styles":
      return { ...state, styles: {}, mySize: null, ghostLayers: [] };
  }
}

export function sizeIsolationStorageKey(fileName: string) {
  return `sizeIsolation:${fileName}`;
}

export function loadSizeIsolation(fileName: string): SizeIsolation {
  try {
    const raw = localStorage.getItem(sizeIsolationStorageKey(fileName));
    if (raw) return { ...getDefaultSizeIsolation(), ...JSON.parse(raw) };
  } catch {}
  return getDefaultSizeIsolation();
}

export function saveSizeIsolation(fileName: string, state: SizeIsolation) {
  localStorage.setItem(
    sizeIsolationStorageKey(fileName),
    JSON.stringify(state),
  );
}

/** What to do with one stroke when drawing. */
export type StrokeRule = "show" | "ghost" | "hide" | "highlight";

export function strokeRule(state: SizeIsolation, key: string): StrokeRule {
  if (state.mySize?.kind === "style" && state.mySize.key === key) {
    return "highlight";
  }
  const v = state.styles[key] ?? "show";
  if (v === "ghost" && state.ghostLevel <= 0) return "hide";
  return v;
}

/** True when strokes need restyling at all, so rendering can skip the patch. */
export function hasStyleRules(state: SizeIsolation): boolean {
  return (
    state.mySize?.kind === "style" ||
    Object.values(state.styles).some((v) => v !== "show")
  );
}

/**
 * The highlight colour to draw so that it shows as `color` after the theme's
 * CSS filter. Dark themes invert, so draw the inverse.
 */
export function themedHighlightColor(color: string, inverted: boolean) {
  const c = normalizeColor(color) ?? DEFAULT_HIGHLIGHT_COLOR;
  if (!inverted) return c;
  const n = 0xffffff ^ parseInt(c.slice(1), 16);
  return `#${n.toString(16).padStart(6, "0")}`;
}

export interface StyleRenderRules {
  rule: (key: string) => StrokeRule;
  ghostLevel: number;
  /** Colour to draw highlighted strokes in (already adjusted for theme). */
  highlightColor: string;
  /** Minimum width of highlighted strokes in device pixels. */
  highlightMinPx: number;
}

type Ctx2D = Pick<
  CanvasRenderingContext2D,
  | "stroke"
  | "scale"
  | "setLineDash"
  | "getLineDash"
  | "getTransform"
  | "restore"
  | "strokeStyle"
  | "lineWidth"
  | "globalAlpha"
>;

const PATCHED = Symbol("sizeIsolationPatched");

/**
 * Wraps `stroke()` on a canvas context so that every stroke pdf.js draws is
 * shown, ghosted, hidden or highlighted according to its style. pdf.js sets
 * strokeStyle and lineWidth (in user units) right before stroking; for thin
 * lines it scales the context and divides the dash by that scale, which is
 * undone here so keys match the operator list.
 *
 * `getRules` is read on every stroke so one patched context can follow
 * changing settings. Returning null draws normally.
 */
export function patchContextForStyles(
  ctx: Ctx2D,
  getRules: () => StyleRenderRules | null,
) {
  const c = ctx as Ctx2D & { [PATCHED]?: boolean };
  if (c[PATCHED]) return;
  c[PATCHED] = true;

  const stroke = ctx.stroke.bind(ctx);
  const scale = ctx.scale.bind(ctx);
  const setLineDash = ctx.setLineDash.bind(ctx);
  const restore = ctx.restore.bind(ctx);

  let lastScale = 0;
  let dashScale = 1;

  ctx.scale = (x: number, y: number) => {
    lastScale = Math.max(x, y);
    scale(x, y);
  };
  ctx.setLineDash = (segments: number[]) => {
    // pdf.js rescaleAndStroke: getLineDash, scale(s), setLineDash(dash / s).
    const before = ctx.getLineDash();
    if (
      lastScale > 0 &&
      before.length === segments.length &&
      before.every((d, i) => Math.abs(d / lastScale - segments[i]) < 1e-6)
    ) {
      dashScale = lastScale;
    } else {
      dashScale = 1;
    }
    lastScale = 0;
    setLineDash(segments);
  };
  ctx.restore = () => {
    dashScale = 1;
    lastScale = 0;
    restore();
  };
  (ctx as any).stroke = (...args: any[]) => {
    const rules = getRules();
    const scaleUsed = dashScale;
    dashScale = 1;
    lastScale = 0;
    if (!rules) {
      (stroke as any)(...args);
      return;
    }
    const style = ctx.strokeStyle;
    const color =
      typeof style === "string" ? normalizeColor(style) ?? style : "pattern";
    const dash = normalizeDash(ctx.getLineDash().map((d) => d * scaleUsed));
    const key = styleKey(color, ctx.lineWidth, dash);
    const rule = rules.rule(key);
    if (rule === "hide") return;
    if (rule === "show") {
      (stroke as any)(...args);
      return;
    }
    const alpha = ctx.globalAlpha;
    const savedStyle = ctx.strokeStyle;
    const savedWidth = ctx.lineWidth;
    if (rule === "ghost") {
      ctx.globalAlpha = alpha * rules.ghostLevel;
    } else {
      const m = ctx.getTransform();
      const pxPerUnit = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
      ctx.strokeStyle = rules.highlightColor;
      ctx.lineWidth = Math.max(
        savedWidth * 2,
        rules.highlightMinPx / pxPerUnit,
      );
    }
    (stroke as any)(...args);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = savedStyle;
    ctx.lineWidth = savedWidth;
  };
}

function luminance(d: Uint8ClampedArray, i: number) {
  return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
}

/**
 * Combines separately rendered layer passes into one image, in place in
 * `base`. All passes are opaque RGBA of the same size on a white background.
 *
 * - base: layers that are shown normally.
 * - ghost: base plus ghosted layers; what it adds is blended in at ghostLevel.
 * - mine: base plus "my size" layer; what it adds (darker pixels) is drawn in
 *   the highlight colour, thickened by `boldRadius` pixels.
 */
export function compositeLayerPasses(
  base: Uint8ClampedArray,
  width: number,
  height: number,
  ghost: Uint8ClampedArray | null,
  ghostLevel: number,
  mine: Uint8ClampedArray | null,
  highlight: [number, number, number],
  boldRadius: number,
) {
  const n = width * height;
  let mask: Float32Array | null = null;
  if (mine) {
    mask = new Float32Array(n);
    for (let p = 0, i = 0; p < n; p++, i += 4) {
      const d = (luminance(base, i) - luminance(mine, i)) / 255;
      mask[p] = d > 0.02 ? Math.min(1, d * 1.5) : 0;
    }
    if (boldRadius > 0) mask = dilate(mask, width, height, boldRadius);
  }
  if (ghost) {
    for (let i = 0; i < n * 4; i += 4) {
      for (let c = 0; c < 3; c++) {
        const b = base[i + c];
        const g = ghost[i + c];
        if (g !== b) base[i + c] = b + (g - b) * ghostLevel;
      }
    }
  }
  if (mask) {
    for (let p = 0, i = 0; p < n; p++, i += 4) {
      const m = mask[p];
      if (m === 0) continue;
      for (let c = 0; c < 3; c++) {
        base[i + c] = base[i + c] * (1 - m) + highlight[c] * m;
      }
    }
  }
}

/** Max filter with a square window, separable. */
export function dilate(
  src: Float32Array,
  width: number,
  height: number,
  r: number,
): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let m = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let k = x0; k <= x1; k++) if (src[row + k] > m) m = src[row + k];
      tmp[row + x] = m;
    }
  }
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height - 1, y + r);
    for (let x = 0; x < width; x++) {
      let m = 0;
      for (let k = y0; k <= y1; k++) {
        const v = tmp[k * width + x];
        if (v > m) m = v;
      }
      out[y * width + x] = m;
    }
  }
  return out;
}

export function hexToRgb(hex: string): [number, number, number] {
  const c = normalizeColor(hex) ?? DEFAULT_HIGHLIGHT_COLOR;
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Layer groups for rendering: which layers to draw in which pass. */
export interface LayerPasses {
  /** Layer keys drawn normally. */
  show: string[];
  ghost: string[];
  mine: string | null;
}

export function layerPasses(
  layers: { [key: string]: { visible: boolean } },
  state: SizeIsolation,
): LayerPasses {
  const show: string[] = [];
  const ghost: string[] = [];
  let mine: string | null = null;
  for (const [key, layer] of Object.entries(layers)) {
    if (state.mySize?.kind === "layer" && state.mySize.key === key) {
      mine = key;
    } else if (!layer.visible) {
      continue;
    } else if (state.ghostLayers.includes(key)) {
      if (state.ghostLevel > 0) ghost.push(key);
    } else {
      show.push(key);
    }
  }
  return { show, ghost, mine };
}

export function needsLayerPasses(p: LayerPasses) {
  return p.ghost.length > 0 || p.mine !== null;
}
