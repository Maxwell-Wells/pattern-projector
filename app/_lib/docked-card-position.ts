/**
 * Where the calibration guide / verification card is docked. At the bottom
 * it can cover the bottom grid line she is lining up, so it can be moved to
 * the top (C4). Remembered on this device.
 */
export type DockPosition = "top" | "bottom";

export const DOCK_POSITION_KEY = "dockedCardPosition";
/** Window event fired when the position changes, so every card follows. */
export const DOCK_POSITION_EVENT = "dockedcardposition";

export function parseDockPosition(value: string | null): DockPosition {
  return value === "top" ? "top" : "bottom";
}

export function otherDockPosition(p: DockPosition): DockPosition {
  return p === "top" ? "bottom" : "top";
}
