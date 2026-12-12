// Colour maths for display styles: parsing, contrast, colour-vision
// deficiency (CVD) simulation and a simple model of projected light on fabric.

export type RGB = [number, number, number]; // sRGB components, 0..1

export enum Vision {
  Normal = "normal",
  Protanopia = "protanopia",
  Deuteranopia = "deuteranopia",
  Tritanopia = "tritanopia",
}

export const visionTypes = [
  Vision.Normal,
  Vision.Deuteranopia,
  Vision.Protanopia,
  Vision.Tritanopia,
];

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_RE.test(value);
}

export function hexToRgb(hex: string): RGB {
  if (!isHexColor(hex)) {
    return [0, 0, 0];
  }
  let h = hex.slice(1);
  if (h.length === 3) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
}

export function rgbToHex(rgb: RGB): string {
  return (
    "#" +
    rgb
      .map((c) =>
        Math.round(clamp01(c) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Linear blend of two colours; t = 0 gives a, t = 1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const k = clamp01(t);
  return rgbToHex([0, 1, 2].map((i) => ca[i] + (cb[i] - ca[i]) * k) as RGB);
}

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  const v = clamp01(c);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/** WCAG relative luminance, 0..1. */
export function relativeLuminance(rgb: RGB): number {
  const [r, g, b] = rgb.map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1..21. */
export function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function contrastRatioHex(a: string, b: string): number {
  return contrastRatio(hexToRgb(a), hexToRgb(b));
}

export function isDarkColor(hex: string): boolean {
  return relativeLuminance(hexToRgb(hex)) < 0.18;
}

// Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB.
const CVD_MATRICES: Record<Exclude<Vision, Vision.Normal>, number[]> = {
  [Vision.Protanopia]: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882,
    -0.048116, 1.051998,
  ],
  [Vision.Deuteranopia]: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182,
    0.04294, 0.968881,
  ],
  [Vision.Tritanopia]: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733,
    0.691367, 0.3039,
  ],
};

/** Simulate how a colour looks with a colour-vision deficiency. */
export function simulateVision(rgb: RGB, vision: Vision): RGB {
  if (vision === Vision.Normal) {
    return rgb;
  }
  const m = CVD_MATRICES[vision];
  const [r, g, b] = rgb.map(srgbToLinear);
  return [
    linearToSrgb(m[0] * r + m[1] * g + m[2] * b),
    linearToSrgb(m[3] * r + m[4] * g + m[5] * b),
    linearToSrgb(m[6] * r + m[7] * g + m[8] * b),
  ];
}

/** CIE L*a*b* (D65). */
export function rgbToLab(rgb: RGB): [number, number, number] {
  const [r, g, b] = rgb.map(srgbToLinear);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) =>
    t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 / 116) * t + 16 / 116;
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIE76 colour difference. Around 2.3 is just noticeable; 20+ is obvious. */
export function deltaE(a: RGB, b: RGB): number {
  const la = rgbToLab(a);
  const lb = rgbToLab(b);
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
}

// Room light that still reaches the fabric when the projector shows black.
export const AMBIENT_LIGHT = 0.04;

/**
 * Approximate colour seen when projector light falls on fabric: the fabric
 * reflects each channel of the light (multiplicative, in linear light), plus
 * a little ambient room light.
 */
export function perceivedOnFabric(fabric: RGB, light: RGB): RGB {
  return [0, 1, 2].map((i) =>
    linearToSrgb(
      srgbToLinear(fabric[i]) * (srgbToLinear(light[i]) + AMBIENT_LIGHT),
    ),
  ) as RGB;
}

/**
 * Contrast for projection: like WCAG's ratio, but with a smaller flare term.
 * In a darkened room the eye adapts to the projected scene, so dim fabrics
 * still show useful differences that WCAG's 0.05 flare would hide.
 */
export const PROJECTION_FLARE = 0.01;
export function projectedContrast(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (
    (Math.max(la, lb) + PROJECTION_FLARE) /
    (Math.min(la, lb) + PROJECTION_FLARE)
  );
}

/**
 * Brighten colours together (in linear light) so the brightest channel is
 * at full intensity, as the eye adapts in a dark room. For previews only.
 */
export function adaptForPreview(colors: RGB[], maxGain = 12): RGB[] {
  const peak = Math.max(
    ...colors.flatMap((c) => c.map(srgbToLinear)),
    1 / maxGain,
  );
  const gain = Math.min(maxGain, 1 / peak);
  return colors.map(
    (c) => c.map((v) => linearToSrgb(srgbToLinear(v) * gain)) as RGB,
  );
}

export interface ContrastSuggestion {
  lineColor: string;
  backgroundColor: string;
  /** Contrast between line and background as seen on the fabric. */
  contrast: number;
  /** Line colour as seen on the fabric (for the preview). */
  seenLine: string;
  /** Background as seen on the fabric (for the preview). */
  seenBackground: string;
}

/**
 * Rank line/background pairs by how well the line stands out on the fabric,
 * optionally for a viewer with a colour-vision deficiency.
 */
export function suggestLineColors(
  fabricHex: string,
  candidates: { lineColor: string; backgroundColor: string }[],
  vision: Vision = Vision.Normal,
): ContrastSuggestion[] {
  const fabric = hexToRgb(fabricHex);
  return candidates
    .map(({ lineColor, backgroundColor }) => {
      const line = perceivedOnFabric(fabric, hexToRgb(lineColor));
      const bg = perceivedOnFabric(fabric, hexToRgb(backgroundColor));
      const contrast = projectedContrast(
        simulateVision(line, vision),
        simulateVision(bg, vision),
      );
      return {
        lineColor,
        backgroundColor,
        contrast,
        seenLine: rgbToHex(line),
        seenBackground: rgbToHex(bg),
      };
    })
    .sort((a, b) => b.contrast - a.contrast);
}
