/**
 * Simple mode (on by default): shows only the everyday tools, so a first-time
 * user isn't faced with ~40 buttons and can't switch on a mode she then
 * mistakes for pattern lines. Nothing is removed: "Show all tools" in
 * Help → Settings brings everything back. Experimental hardware features
 * (camera, phone remote, voice, multi-projector) are only shown with all
 * tools, and labelled experimental there; camera tools also need their own
 * opt-in.
 */
import { SideMenuType } from "@/_lib/menu-states";

export const TOOL_SETTINGS_KEY = "toolSettings";

export interface ToolSettings {
  simpleMode: boolean;
  /** Experimental camera tools (needs a webcam aimed at the table). */
  cameraTools: boolean;
}

export function getDefaultToolSettings(): ToolSettings {
  return { simpleMode: true, cameraTools: false };
}

export function parseToolSettings(json: string | null): ToolSettings {
  const d = getDefaultToolSettings();
  if (!json) return d;
  try {
    const raw = JSON.parse(json);
    if (!raw || typeof raw !== "object") return d;
    return {
      simpleMode:
        typeof raw.simpleMode === "boolean" ? raw.simpleMode : d.simpleMode,
      cameraTools:
        typeof raw.cameraTools === "boolean" ? raw.cameraTools : d.cameraTools,
    };
  } catch (e) {
    return d;
  }
}

/** Side rail in simple mode: stitch, layers, my size / line styles, scale. */
export const SIMPLE_RAIL: readonly SideMenuType[] = [
  SideMenuType.stitch,
  SideMenuType.layers,
  SideMenuType.sizes,
  SideMenuType.scale,
];

export function isRailItemVisible(
  menu: SideMenuType,
  settings: ToolSettings,
): boolean {
  return !settings.simpleMode || SIMPLE_RAIL.includes(menu);
}

/** Tools whose place depends on the mode (the rest are always in the header). */
export type Tool =
  | "zoomOut"
  | "measure"
  | "measureTools"
  | "multiProjector"
  | "displayStyle"
  | "units"
  | "overlayOptions"
  | "lineWeight"
  | "calibrationTools"
  | "connectRemote"
  | "controls"
  | "voice"
  | "teaching"
  | "accessibility"
  | "help"
  | "info"
  | "mail"
  | "showAllTools";

export type Placement = "header" | "more" | "hidden";

/** Experimental hardware features: hidden in simple mode, labelled otherwise. */
export const EXPERIMENTAL_TOOLS: readonly Tool[] = [
  "multiProjector",
  "connectRemote",
  "voice",
];

const SIMPLE: Record<Tool, Placement> = {
  zoomOut: "hidden", // Z still works, with the "not true size" banner
  measure: "more",
  measureTools: "more",
  multiProjector: "hidden",
  displayStyle: "more",
  units: "more",
  overlayOptions: "more",
  lineWeight: "more",
  calibrationTools: "more",
  connectRemote: "hidden",
  controls: "more",
  voice: "hidden",
  teaching: "hidden",
  accessibility: "hidden",
  help: "more",
  info: "more",
  mail: "hidden",
  showAllTools: "more",
};

const ALL: Record<Tool, Placement> = {
  ...SIMPLE,
  zoomOut: "header",
  measure: "header",
  measureTools: "header",
  multiProjector: "more",
  connectRemote: "more",
  voice: "more",
  teaching: "more",
  accessibility: "more",
  mail: "more",
  showAllTools: "hidden",
};

export function toolPlacement(tool: Tool, settings: ToolSettings): Placement {
  return (settings.simpleMode ? SIMPLE : ALL)[tool];
}

export function isExperimental(tool: Tool): boolean {
  return EXPERIMENTAL_TOOLS.includes(tool);
}

/** Overlay options not offered in simple mode (fabric guides, minimap). */
export function hiddenOverlayOptions(settings: ToolSettings): string[] {
  return settings.simpleMode ? ["guides", "minimap"] : [];
}

/** Camera tools are rendered only with all tools shown and their opt-in on. */
export function cameraToolsVisible(settings: ToolSettings): boolean {
  return !settings.simpleMode && settings.cameraTools;
}
