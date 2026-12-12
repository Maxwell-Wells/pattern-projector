import {
  ReachZoneSettings,
  getDefaultReachZoneSettings,
  parseReachZoneSettings,
} from "@/_lib/reach-zone";

/** User accessibility and comfort settings (ACC-03, ACC-04, ACC-05). */
export interface AccessibilitySettings {
  /** Turn off transitions and animations, in addition to the OS setting. */
  reduceMotion: boolean;
  /** Seconds of inactivity before menus hide while projecting. 0 = never. */
  menuAutoHideSeconds: number;
  /** Bigger buttons and controls for touch screens and limited dexterity. */
  largeTargets: boolean;
  reach: ReachZoneSettings;
}

export const ACCESSIBILITY_SETTINGS_KEY = "accessibilitySettings";

export const MENU_AUTO_HIDE_OPTIONS = [0, 4, 8, 15, 30, 60];
export const DEFAULT_MENU_AUTO_HIDE_SECONDS = 8;

export function getDefaultAccessibilitySettings(): AccessibilitySettings {
  return {
    reduceMotion: false,
    menuAutoHideSeconds: DEFAULT_MENU_AUTO_HIDE_SECONDS,
    largeTargets: false,
    reach: getDefaultReachZoneSettings(),
  };
}

export function parseAccessibilitySettings(
  raw: string | null,
): AccessibilitySettings {
  const d = getDefaultAccessibilitySettings();
  if (!raw) {
    return d;
  }
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(raw);
  } catch {
    return d;
  }
  if (typeof v !== "object" || v === null) {
    return d;
  }
  const seconds = Number(v.menuAutoHideSeconds);
  return {
    reduceMotion:
      typeof v.reduceMotion === "boolean" ? v.reduceMotion : d.reduceMotion,
    menuAutoHideSeconds:
      Number.isFinite(seconds) && seconds >= 0
        ? Math.min(3600, seconds)
        : d.menuAutoHideSeconds,
    largeTargets:
      typeof v.largeTargets === "boolean" ? v.largeTargets : d.largeTargets,
    reach: parseReachZoneSettings(v.reach),
  };
}

export function loadAccessibilitySettings(): AccessibilitySettings {
  if (typeof localStorage === "undefined") {
    return getDefaultAccessibilitySettings();
  }
  return parseAccessibilitySettings(
    localStorage.getItem(ACCESSIBILITY_SETTINGS_KEY),
  );
}

export function saveAccessibilitySettings(s: AccessibilitySettings) {
  localStorage.setItem(ACCESSIBILITY_SETTINGS_KEY, JSON.stringify(s));
}
