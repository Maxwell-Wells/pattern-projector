/**
 * Muslin feedback (EDIT-05): alterations entered the way they are pinned on
 * a fitting ("pinch out 1.5 cm at CB neck tapering to 0 at the waist",
 * "add 1 cm at the side seam at the hip") become edge reshapes or wedge
 * slashes. Pure; amounts in pt.
 */
import { Pt, PtLine } from "../model";
import {
  Result,
  add,
  chainSide,
  cross,
  fail,
  lerp,
  nearestBoundary,
  pickChord,
  splitChains,
  sub,
  walk,
} from "./chord";
import { area } from "../geometry";
import { newOpId } from "./history";
import { applyOp } from "./ops";
import { AlterOp, Snapshot } from "./types";

export type FeedbackKind =
  /** Edge moves in/out by `amount` at `at`, tapering to nothing at `to`. */
  | "edge"
  /** Wedge from the edge at `at` to a hinge `to` inside the piece. */
  | "wedge"
  /** A local bump at `at`, fading to nothing over `length` each way along the edge. */
  | "local";

export interface FeedbackEntry {
  id: string;
  kind: FeedbackKind;
  /** Pinch takes out, add puts in. */
  mode: "pinch" | "add";
  at: Pt;
  to: Pt;
  /** Positive amount in pt. */
  amount: number;
  /** For kind "local": fade-out length along the outline, pt. */
  length?: number;
}

export function validateEntry(e: FeedbackEntry): boolean {
  return (
    Number.isFinite(e.amount) &&
    e.amount > 0 &&
    (e.kind === "local"
      ? (e.length ?? 0) > 0
      : Math.hypot(e.at.x - e.to.x, e.at.y - e.to.y) > 1e-6)
  );
}

/** A point on the side of the wedge chord that should move (not the grain side). */
export function movingSidePoint(
  snap: Snapshot,
  a: Pt,
  b: Pt,
): Result<{ side: Pt }> {
  const ch = pickChord(snap.outline, a, b, 0);
  if (!ch.ok) return ch;
  const { ef, fe } = splitChains(snap.outline, ch.e, ch.f);
  const sef = chainSide(ef, ch.e.pt, ch.f.pt);
  const dir = sub(ch.f.pt, ch.e.pt);
  const pointOn = (sign: number): Pt => {
    // a point well away from the chord on the requested side
    const n = { x: -dir.y, y: dir.x };
    const m = lerp(ch.e.pt, ch.f.pt, 0.5);
    return add(m, { x: n.x * sign, y: n.y * sign });
  };
  let moveSign = sef; // default: the e→f chain side moves
  if (snap.grainline) {
    const gm = lerp(snap.grainline[0], snap.grainline[1], 0.5);
    const gs = cross(dir, sub(gm, ch.e.pt)) > 0 ? 1 : -1;
    moveSign = -gs;
  } else {
    const aef = area(ef);
    const afe = area(fe);
    moveSign = aef <= afe ? sef : -sef;
  }
  return { ok: true, side: pointOn(moveSign) };
}

/** Convert one entry into an operation for the current geometry. */
export function entryToOp(
  snap: Snapshot,
  e: FeedbackEntry,
): Result<{ op: AlterOp }> {
  if (!validateEntry(e)) return fail("invalidEntry");
  const sign = e.mode === "add" ? 1 : -1;
  const label = e.mode === "add" ? "muslinAdd" : "muslinPinch";
  if (e.kind === "edge") {
    return {
      ok: true,
      op: {
        id: newOpId(),
        label,
        type: "reshape",
        a: e.at,
        b: e.to,
        amountA: sign * e.amount,
        amountB: 0,
        dir: null,
        blend: 0,
      },
    };
  }
  if (e.kind === "local") {
    const len = e.length ?? 0;
    const pos = nearestBoundary(snap.outline, e.at);
    const end = walk(snap.outline, pos, len);
    return {
      ok: true,
      op: {
        id: newOpId(),
        label,
        type: "reshape",
        a: pos.pt,
        b: end.pt,
        amountA: sign * e.amount,
        amountB: 0,
        dir: null,
        blend: len,
      },
    };
  }
  const side = movingSidePoint(snap, e.at, e.to);
  if (!side.ok) return side;
  return {
    ok: true,
    op: {
      id: newOpId(),
      label,
      type: "slash",
      s: e.at,
      h: e.to,
      side: side.side,
      amount: sign * e.amount,
      mark: e.mode === "add" ? "gap" : null,
    },
  };
}

/** Convert a list of entries, applying each so the next sees the new geometry. */
export function feedbackToOps(
  snap: Snapshot,
  entries: FeedbackEntry[],
):
  | Result<{ ops: AlterOp[]; final: Snapshot; notes: string[] }>
  | { ok: false; error: string; index: number } {
  const ops: AlterOp[] = [];
  const notes: string[] = [];
  let cur = snap;
  for (let i = 0; i < entries.length; i++) {
    const o = entryToOp(cur, entries[i]);
    if (!o.ok) return { ok: false, error: o.error, index: i };
    const r = applyOp(cur, o.op);
    if (!r.ok) return { ok: false, error: r.error, index: i };
    cur = r.snap;
    notes.push(...r.notes);
    ops.push(o.op);
  }
  return { ok: true, ops, final: cur, notes };
}

export function describeLine(l: PtLine | null): string {
  return l ? `${l[0].x},${l[0].y}` : "";
}
