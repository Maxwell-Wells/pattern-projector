import {
  DisplayStyle,
  getDefaultDisplayStyle,
  outsideBackground,
} from "@/_lib/display-style";
import { isDarkColor } from "@/_lib/color";

export interface OverlaySettings {
  disabled: boolean;
  grid: boolean;
  border: boolean;
  paper: boolean;
  flipLines: boolean;
  flippedPattern: boolean;
  /** Calibration verification test kit (test squares, rulers, check grid). */
  testKit: boolean;
  /** Small calibration status line on the projection. */
  calibrationStatus: boolean;
  guides: boolean;
  minimap: boolean;
}

export function getDefaultOverlaySettings() {
  return {
    disabled: false,
    grid: false,
    border: false,
    paper: false,
    flipLines: false,
    flippedPattern: true,
    testKit: false,
    calibrationStatus: true,
    guides: true,
    minimap: false,
  };
}

export enum Theme {
  Light = "Light",
  Dark = "Dark",
  Green = "Green",
  Custom = "Custom",
}
export interface DisplaySettings {
  theme: Theme;
  overlay: OverlaySettings;
  style: DisplayStyle;
}

export function getDefaultDisplaySettings(): DisplaySettings {
  return {
    theme: Theme.Light,
    overlay: getDefaultOverlaySettings(),
    style: getDefaultDisplayStyle(),
  };
}

export function themes() {
  return [Theme.Light, Theme.Green, Theme.Dark, Theme.Custom];
}

/** The theme the "invert colours" button switches to. */
export function nextTheme(theme: Theme): Theme {
  const all = themes();
  return all[(all.indexOf(theme) + 1) % all.length];
}

type ThemeOrSettings = Theme | DisplaySettings;

function split(t: ThemeOrSettings): [Theme, DisplayStyle] {
  return typeof t === "string"
    ? [t, getDefaultDisplayStyle()]
    : [t.theme, t.style ?? getDefaultDisplayStyle()];
}

export function isDarkTheme(t: ThemeOrSettings) {
  const [theme, style] = split(t);
  if (theme === Theme.Custom) {
    return isDarkColor(outsideBackground(style));
  }
  return [Theme.Dark, Theme.Green].includes(theme);
}

/** Id of the SVG filter rendered by the Filters component. */
export const STYLE_FILTER_ID = "pp-style";
/** Same filter without thickening/extension, used while magnifying. */
export const STYLE_FILTER_PLAIN_ID = "pp-style-plain";

export function themeFilter(t: ThemeOrSettings, magnifying = false): string {
  const [theme] = split(t);
  switch (theme) {
    case Theme.Dark:
      return "invert(1)";
    case Theme.Green:
      return "invert(1) sepia(100%) saturate(300%) hue-rotate(80deg)";
    case Theme.Custom:
      return `url(#${magnifying ? STYLE_FILTER_PLAIN_ID : STYLE_FILTER_ID})`;
    case Theme.Light:
    default:
      return "none";
  }
}

export function strokeColor(t: ThemeOrSettings) {
  const [theme, style] = split(t);
  switch (theme) {
    case Theme.Dark:
      return "#fff";
    case Theme.Green:
      return "#32CD32";
    case Theme.Custom:
      return style.lineColor;
    case Theme.Light:
    default:
      return "#000";
  }
}

export function fillColor(t: ThemeOrSettings) {
  const [theme, style] = split(t);
  if (theme === Theme.Custom) {
    return outsideBackground(style);
  }
  return isDarkTheme(theme) ? "#000" : "#fff";
}

/** Background of the projection outside the pattern. */
export function backgroundColor(t: ThemeOrSettings) {
  return fillColor(t);
}

/**
 * Colour for overlays and tools. Returns the classic colour when no accent is
 * chosen, so existing themes look the same.
 */
export function accentColor(t: ThemeOrSettings, classic: string) {
  const [, style] = split(t);
  return style.accentColor ?? classic;
}

/** Multiplier for text drawn on the projection. */
export function overlayTextScale(t: ThemeOrSettings) {
  const [, style] = split(t);
  return style.overlayTextScale || 1;
}
