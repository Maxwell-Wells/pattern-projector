/**
 * Window Management API helpers (CAL-09). `getScreenDetails` is Chromium only
 * and needs a permission prompt; everywhere else the setup panel falls back to
 * manual instructions.
 */
import { ScreenHint } from "@/_lib/multi-projector";

interface ScreenDetailedLike {
  label?: string;
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  left: number;
  top: number;
  width: number;
  height: number;
  isPrimary?: boolean;
  isInternal?: boolean;
}

export interface DisplayInfo extends ScreenHint {
  width: number;
  height: number;
  isPrimary: boolean;
}

export function windowManagementSupported(): boolean {
  return typeof window !== "undefined" && "getScreenDetails" in window;
}

export async function listDisplays(): Promise<DisplayInfo[]> {
  if (!windowManagementSupported()) return [];
  const details = await (
    window as unknown as {
      getScreenDetails: () => Promise<{ screens: ScreenDetailedLike[] }>;
    }
  ).getScreenDetails();
  return details.screens.map((s, i) => ({
    label: s.label || `Display ${i + 1}`,
    left: s.left,
    top: s.top,
    width: s.width,
    height: s.height,
    isPrimary: Boolean(s.isPrimary),
  }));
}

/**
 * Opens a window on the given display and asks it to go full screen (the
 * follower page does the actual fullscreen request on first click, because it
 * needs a user gesture in the new window).
 */
export function openProjectorWindow(
  url: string,
  name: string,
  display: ScreenHint | null,
): Window | null {
  const features = display
    ? `left=${Math.round(display.left)},top=${Math.round(display.top)},width=${Math.round(
        display.width ?? 1280,
      )},height=${Math.round(display.height ?? 720)},popup=yes`
    : "popup=yes,width=1280,height=720";
  return window.open(url, name, features);
}
