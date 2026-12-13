import { LineControls } from "@/_lib/line-controls";
import {
  AckReason,
  RemoteCommand,
  isFresh,
  nudgeOffsetPx,
} from "@/_lib/remote-protocol";
import { Point } from "@/_lib/point";

/**
 * Everything a remote command is allowed to do. The members are the same
 * handlers the header buttons call.
 */
export interface RemoteCommandContext {
  controlsEnabled: boolean;
  calibrating: boolean;
  zoomedOut: boolean;
  magnifying: boolean;
  /** Lock mode (POS-08): the pattern must not move. */
  locked?: boolean;
  lines: LineControls | null;
  rotate90(): void;
  flipHorizontal(): void;
  flipVertical(): void;
  resetAndRecenter(): void;
  nudge(offset: Point): void;
  toggleInvert(): void;
  toggleGrid(): void;
  toggleMagnify(): void;
  toggleZoomOut(): void;
}

export type CommandOutcome = { ok: true } | { ok: false; reason: AckReason };

const fail = (reason: AckReason): CommandOutcome => ({ ok: false, reason });

/**
 * Runs one remote command if it is allowed right now. Each call performs at
 * most one discrete action; nothing here repeats or animates.
 */
export function runRemoteCommand(
  cmd: RemoteCommand,
  sentAt: number,
  ctx: RemoteCommandContext,
  now: number = Date.now(),
): CommandOutcome {
  if (!isFresh(sentAt, now)) return fail("stale");
  if (!ctx.controlsEnabled) return fail("disabled");

  switch (cmd.type) {
    case "toggleInvert":
      ctx.toggleInvert();
      return { ok: true };
    case "line.next":
    case "line.prev":
    case "line.cut": {
      if (ctx.calibrating) return fail("calibrating");
      const lines = ctx.lines;
      if (!lines) return fail("unsupported");
      const done =
        cmd.type === "line.next"
          ? lines.next()
          : cmd.type === "line.prev"
            ? lines.prev()
            : lines.cut();
      return done ? { ok: true } : fail("no-line");
    }
  }

  // Everything below changes the projection and is unavailable while
  // calibrating, exactly like the header buttons.
  if (ctx.calibrating) return fail("calibrating");

  switch (cmd.type) {
    case "toggleGrid":
      ctx.toggleGrid();
      return { ok: true };
    case "magnify":
      if (ctx.zoomedOut) return fail("zoomed");
      ctx.toggleMagnify();
      return { ok: true };
    case "zoomOut":
      if (ctx.magnifying) return fail("zoomed");
      ctx.toggleZoomOut();
      return { ok: true };
  }

  // Moving the pattern is disabled while zoomed out or magnified.
  if (ctx.zoomedOut || ctx.magnifying) return fail("zoomed");
  // Lock mode is a safety feature: the phone cannot move a locked pattern.
  if (ctx.locked) return fail("locked");
  switch (cmd.type) {
    case "rotate":
      ctx.rotate90();
      break;
    case "flipH":
      ctx.flipHorizontal();
      break;
    case "flipV":
      ctx.flipVertical();
      break;
    case "recenter":
      ctx.resetAndRecenter();
      break;
    case "nudge":
      ctx.nudge(nudgeOffsetPx(cmd));
      break;
  }
  return { ok: true };
}
