/**
 * The calibration context is a snapshot of everything about the browser
 * window and display that the calibration depends on. A calibration maps CSS
 * pixels in the browser viewport to positions on the table, so anything that
 * changes the size, position or density of those CSS pixels (window size or
 * position, browser zoom, OS display scaling, screen resolution, moving the
 * window to another screen, entering or leaving full screen) silently breaks
 * true scale.
 *
 * The snapshot is saved when the user starts projecting, and compared with
 * the live context to detect and explain changes.
 */
import { calibrationContextKey } from "@/_lib/multi-projector";
export default interface CalibrationContext {
  windowInnerWidth: number;
  windowInnerHeight: number;
  windowScreenTop: number;
  windowScreenLeft: number;
  devicePixelRatio: number;
  clientScreenTop: number | null;
  clientScreenLeft: number | null;
  fullScreen: boolean;
  // The fields below were added later: contexts saved by older versions of
  // the app don't have them, so they are optional and compared only when
  // both sides have a value.
  /** window.screen.width/height, in CSS pixels at 100% browser zoom. */
  screenWidth?: number | null;
  screenHeight?: number | null;
  /** Position of the current screen in the multi-screen desktop. */
  screenOriginLeft?: number | null;
  screenOriginTop?: number | null;
  /** Label of the current screen (Window Management API only). */
  screenLabel?: string | null;
  /** Number of connected screens (Window Management API only). */
  screenCount?: number | null;
  /** window.screen.isExtended: true if more than one screen is in use. */
  isExtended?: boolean | null;
  /** window.outerWidth/outerHeight, used to estimate browser zoom. */
  windowOuterWidth?: number | null;
  windowOuterHeight?: number | null;
  /** visualViewport.scale: above 1 when pinch-zoomed. */
  visualViewportScale?: number | null;
}

export enum ContextIssueSeverity {
  /** Calibration is no longer at true scale. */
  Invalid = "invalid",
  /** Accuracy is at risk, but the calibration may still be correct. */
  Warning = "warning",
  /** Good to know. */
  Info = "info",
}

export enum ContextIssueCode {
  ScreenChanged = "screenChanged",
  DisplaysChanged = "displaysChanged",
  OsScaling = "osScaling",
  BrowserZoom = "browserZoom",
  DevicePixelRatio = "devicePixelRatio",
  Resolution = "resolution",
  EnteredFullScreen = "enteredFullScreen",
  ExitedFullScreen = "exitedFullScreen",
  WindowSize = "windowSize",
  WindowMoved = "windowMoved",
  PinchZoom = "pinchZoom",
  NotFullScreen = "notFullScreen",
  BrowserZoomActive = "browserZoomActive",
  SingleOrMirrored = "singleOrMirrored",
}

export interface ContextIssue {
  code: ContextIssueCode;
  severity: ContextIssueSeverity;
  /** Values for the explanation message, e.g. old and new ratios. */
  values?: Record<string, string | number>;
}

const SEVERITY: Record<ContextIssueCode, ContextIssueSeverity> = {
  [ContextIssueCode.ScreenChanged]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.DisplaysChanged]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.OsScaling]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.BrowserZoom]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.DevicePixelRatio]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.Resolution]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.EnteredFullScreen]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.ExitedFullScreen]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.WindowSize]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.WindowMoved]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.PinchZoom]: ContextIssueSeverity.Invalid,
  [ContextIssueCode.NotFullScreen]: ContextIssueSeverity.Warning,
  [ContextIssueCode.BrowserZoomActive]: ContextIssueSeverity.Info,
  [ContextIssueCode.SingleOrMirrored]: ContextIssueSeverity.Info,
};

function issue(
  code: ContextIssueCode,
  values?: Record<string, string | number>,
): ContextIssue {
  return values
    ? { code, severity: SEVERITY[code], values }
    : { code, severity: SEVERITY[code] };
}

function known<T>(v: T | null | undefined): v is T {
  return v !== null && v !== undefined;
}

function differs<T>(a: T | null | undefined, b: T | null | undefined) {
  return known(a) && known(b) && a !== b;
}

function pct(ratio: number): number {
  return Math.round(ratio * 100);
}

/**
 * Estimates the browser zoom level from the window's outer and inner size.
 * Only reliable in full screen, where outer size is the screen size in
 * device-independent pixels and inner size is in CSS pixels. Returns null
 * when the estimate isn't trustworthy.
 */
export function estimateBrowserZoom(ctx: CalibrationContext): number | null {
  const { windowOuterWidth: ow, windowOuterHeight: oh } = ctx;
  if (!ctx.fullScreen || !known(ow) || !known(oh)) return null;
  if (ow <= 0 || oh <= 0 || ctx.windowInnerWidth <= 0) return null;
  if (ctx.windowInnerHeight <= 0) return null;
  const zx = ow / ctx.windowInnerWidth;
  const zy = oh / ctx.windowInnerHeight;
  // Both axes must agree, otherwise something else (e.g. a docked panel)
  // explains the difference.
  if (Math.abs(zx - zy) > 0.02) return null;
  return (zx + zy) / 2;
}

/**
 * Explains how the current display context differs from the one the user
 * calibrated in. Issues with severity "invalid" mean the projection is no
 * longer at true scale; others are advice about the current state.
 *
 * Pure: pass in the saved context (or null if there is none) and a snapshot
 * of the current context.
 */
export function diagnoseCalibrationContext(
  expected: CalibrationContext | null,
  current: CalibrationContext,
): ContextIssue[] {
  const issues: ContextIssue[] = [];

  if (expected !== null) {
    const screenIdentityChanged =
      differs(expected.screenLabel, current.screenLabel) ||
      differs(expected.screenOriginLeft, current.screenOriginLeft) ||
      differs(expected.screenOriginTop, current.screenOriginTop);
    const dprChanged =
      Math.abs(expected.devicePixelRatio - current.devicePixelRatio) > 0.001;
    const screenSizeKnown =
      known(expected.screenWidth) &&
      known(current.screenWidth) &&
      known(expected.screenHeight) &&
      known(current.screenHeight);
    const screenSizeChanged =
      screenSizeKnown &&
      (expected.screenWidth !== current.screenWidth ||
        expected.screenHeight !== current.screenHeight);
    const fullScreenChanged = expected.fullScreen !== current.fullScreen;

    if (
      differs(expected.isExtended, current.isExtended) ||
      differs(expected.screenCount, current.screenCount)
    ) {
      issues.push(issue(ContextIssueCode.DisplaysChanged));
    }

    if (screenIdentityChanged) {
      // Moving to another screen explains every other difference.
      issues.push(issue(ContextIssueCode.ScreenChanged));
    } else {
      const ratios = {
        from: expected.devicePixelRatio.toFixed(2),
        to: current.devicePixelRatio.toFixed(2),
      };
      if (dprChanged) {
        if (!screenSizeKnown) {
          issues.push(issue(ContextIssueCode.DevicePixelRatio, ratios));
        } else if (screenSizeChanged) {
          // The screen's size in CSS pixels changed along with the pixel
          // ratio: the OS display scale changed (or Firefox's zoom, which
          // also scales window.screen).
          issues.push(issue(ContextIssueCode.OsScaling, ratios));
        } else {
          // Chromium and Safari keep window.screen in device-independent
          // pixels, so only the page zoom changed.
          const ratio = current.devicePixelRatio / expected.devicePixelRatio;
          issues.push(
            issue(ContextIssueCode.BrowserZoom, {
              ...ratios,
              change: pct(ratio),
            }),
          );
        }
      } else if (screenSizeChanged) {
        issues.push(
          issue(ContextIssueCode.Resolution, {
            from: `${expected.screenWidth}×${expected.screenHeight}`,
            to: `${current.screenWidth}×${current.screenHeight}`,
          }),
        );
      }

      if (fullScreenChanged) {
        // Entering or leaving full screen explains size and position changes.
        issues.push(
          issue(
            current.fullScreen
              ? ContextIssueCode.EnteredFullScreen
              : ContextIssueCode.ExitedFullScreen,
          ),
        );
      } else if (!dprChanged && !screenSizeChanged) {
        if (
          expected.windowInnerWidth !== current.windowInnerWidth ||
          expected.windowInnerHeight !== current.windowInnerHeight
        ) {
          issues.push(
            issue(ContextIssueCode.WindowSize, {
              from: `${expected.windowInnerWidth}×${expected.windowInnerHeight}`,
              to: `${current.windowInnerWidth}×${current.windowInnerHeight}`,
            }),
          );
        }
        if (
          expected.windowScreenTop !== current.windowScreenTop ||
          expected.windowScreenLeft !== current.windowScreenLeft
        ) {
          issues.push(issue(ContextIssueCode.WindowMoved));
        }
      }
    }
  }

  if (
    known(current.visualViewportScale) &&
    current.visualViewportScale > 1.01
  ) {
    issues.push(
      issue(ContextIssueCode.PinchZoom, {
        zoom: pct(current.visualViewportScale),
      }),
    );
  }

  // Advice about the current state.
  if (!current.fullScreen) {
    issues.push(issue(ContextIssueCode.NotFullScreen));
  }
  const zoom = estimateBrowserZoom(current);
  if (zoom !== null && Math.abs(zoom - 1) > 0.04) {
    issues.push(issue(ContextIssueCode.BrowserZoomActive, { zoom: pct(zoom) }));
  }
  if (current.isExtended === false) {
    issues.push(issue(ContextIssueCode.SingleOrMirrored));
  }

  return issues;
}

export function isInvalidating(i: ContextIssue): boolean {
  return i.severity === ContextIssueSeverity.Invalid;
}

export function getInvalidatingIssues(issues: ContextIssue[]): ContextIssue[] {
  return issues.filter(isInvalidating);
}

/**
 * Fields that define the calibration context, for signatures. Excludes
 * values that fluctuate without the viewport changing (clientScreen*) and
 * values that are only used for advice (outer size, pinch zoom).
 */
export function getContextSignature(ctx: CalibrationContext | null): string {
  if (ctx === null) return "none";
  return [
    ctx.windowInnerWidth,
    ctx.windowInnerHeight,
    ctx.windowScreenTop,
    ctx.windowScreenLeft,
    ctx.devicePixelRatio,
    ctx.fullScreen,
    ctx.screenWidth ?? "",
    ctx.screenHeight ?? "",
    ctx.screenOriginLeft ?? "",
    ctx.screenOriginTop ?? "",
    ctx.screenLabel ?? "",
    ctx.isExtended ?? "",
  ].join("|");
}

// ---------------------------------------------------------------------------
// Browser access (not unit tested)
// ---------------------------------------------------------------------------

interface ScreenDetailedLike {
  label?: string;
  availLeft?: number;
  availTop?: number;
  left?: number;
  top?: number;
}

interface ScreenDetailsLike extends EventTarget {
  screens: ScreenDetailedLike[];
  currentScreen: ScreenDetailedLike;
}

let screenDetails: ScreenDetailsLike | null = null;

export enum ScreenDetailsStatus {
  Unsupported = "unsupported",
  NotGranted = "notGranted",
  Denied = "denied",
  Enabled = "enabled",
}

export function isScreenDetailsSupported(): boolean {
  return typeof window !== "undefined" && "getScreenDetails" in window;
}

/**
 * Enables multi-screen details through the Window Management API, where the
 * browser supports it. With prompt=false it only enables the API if the
 * permission was granted before, so it never shows a permission prompt
 * without a user action.
 */
export async function enableScreenDetails(
  prompt: boolean,
): Promise<ScreenDetailsStatus> {
  if (!isScreenDetailsSupported()) return ScreenDetailsStatus.Unsupported;
  if (screenDetails !== null) return ScreenDetailsStatus.Enabled;
  if (!prompt) {
    let state: PermissionState | null = null;
    for (const name of ["window-management", "window-placement"]) {
      try {
        const status = await navigator.permissions.query({
          name: name as PermissionName,
        });
        state = status.state;
        break;
      } catch (e) {}
    }
    if (state === "denied") return ScreenDetailsStatus.Denied;
    if (state !== "granted") return ScreenDetailsStatus.NotGranted;
  }
  try {
    const w = window as unknown as {
      getScreenDetails: () => Promise<ScreenDetailsLike>;
    };
    screenDetails = await w.getScreenDetails();
    return ScreenDetailsStatus.Enabled;
  } catch (e) {
    return ScreenDetailsStatus.Denied;
  }
}

export function getScreenDetails(): ScreenDetailsLike | null {
  return screenDetails;
}

export function getCalibrationContext(fullScreen: boolean): CalibrationContext {
  const top =
    window.screenTop === undefined ? window.screenY : window.screenTop;
  const left =
    window.screenLeft === undefined ? window.screenX : window.screenLeft;
  const scr = window.screen as Screen & {
    availLeft?: number;
    availTop?: number;
    isExtended?: boolean;
  };
  const current = screenDetails?.currentScreen;
  const numberOrNull = (n: unknown) =>
    typeof n === "number" && isFinite(n) ? n : null;
  return {
    windowInnerWidth: window.innerWidth,
    windowInnerHeight: window.innerHeight,
    windowScreenTop: top,
    windowScreenLeft: left,
    devicePixelRatio: window.devicePixelRatio,
    clientScreenTop: null,
    clientScreenLeft: null,
    fullScreen,
    screenWidth: numberOrNull(scr?.width),
    screenHeight: numberOrNull(scr?.height),
    // Prefer window.screen's position so the value doesn't change when the
    // Window Management API is enabled mid-session.
    screenOriginLeft: numberOrNull(scr?.availLeft ?? current?.availLeft),
    screenOriginTop: numberOrNull(scr?.availTop ?? current?.availTop),
    screenLabel: current?.label || null,
    screenCount: screenDetails ? screenDetails.screens.length : null,
    isExtended: typeof scr?.isExtended === "boolean" ? scr.isExtended : null,
    windowOuterWidth: numberOrNull(window.outerWidth),
    windowOuterHeight: numberOrNull(window.outerHeight),
    visualViewportScale: numberOrNull(window.visualViewport?.scale),
  };
}

export function getCalibrationContextUpdatedWithEvent(
  e: React.PointerEvent | React.MouseEvent,
  fullScreen: boolean,
): CalibrationContext {
  return {
    ...getCalibrationContext(fullScreen),
    clientScreenTop: e.screenY - e.clientY,
    clientScreenLeft: e.screenX - e.clientX,
  };
}

/** Reads the context saved when projecting started, if any. */
export function getSavedCalibrationContext(): CalibrationContext | null {
  const saved = localStorage.getItem(calibrationContextKey());
  if (saved === null) return null;
  try {
    return JSON.parse(saved) as CalibrationContext;
  } catch (e) {
    return null;
  }
}

export function logCalibrationContextDifferences(
  context: CalibrationContext,
  fullScreen: boolean,
): void {
  const current = getCalibrationContext(fullScreen);
  console.log(
    "CalibrationContext differences:",
    diagnoseCalibrationContext(context, current),
  );
}

export function getIsInvalidatedCalibrationContext(
  context: CalibrationContext,
  fullScreen: boolean,
): boolean {
  const current = getCalibrationContext(fullScreen);
  return diagnoseCalibrationContext(context, current).some(isInvalidating);
}

/**
 * Pointer events tell where the viewport is on the screen even when the
 * window position APIs don't, which catches moves of non-full-screen windows.
 */
export function getHasClientScreenMoved(
  context: CalibrationContext,
  current: CalibrationContext,
): boolean {
  // check if the difference is greater than 3 since the values sometimes fluctuate without the viewport changing (Firefox on Desktop and Chrome on Android)
  // considered no difference if any values are null
  const topDiff =
    context.clientScreenTop === null || current.clientScreenTop === null
      ? false
      : Math.abs(context.clientScreenTop - current.clientScreenTop) > 3;
  const leftDiff =
    context.clientScreenLeft === null || current.clientScreenLeft === null
      ? false
      : Math.abs(context.clientScreenLeft - current.clientScreenLeft) > 3;
  return (topDiff || leftDiff) && !context.fullScreen;
}

export function getIsInvalidatedCalibrationContextWithPointerEvent(
  context: CalibrationContext,
  e: React.PointerEvent,
  fullScreen: boolean,
  allowMissingClientScreen = false,
): boolean {
  const current = getCalibrationContextUpdatedWithEvent(e, fullScreen);
  if (getIsInvalidatedCalibrationContext(context, fullScreen)) {
    return true;
  }
  if (allowMissingClientScreen) {
    if (
      context.clientScreenTop === null ||
      context.clientScreenTop === undefined ||
      current.clientScreenLeft === null ||
      current.clientScreenLeft === undefined
    ) {
      return false;
    }
  }
  return getHasClientScreenMoved(context, current);
}
