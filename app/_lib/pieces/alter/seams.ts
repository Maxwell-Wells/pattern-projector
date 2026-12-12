/**
 * Seam walking (EDIT-06): compare the lengths of two seams that are sewn
 * together, the ease between notches, and find out what an alteration did to
 * the seams of related pieces (D#11). Edges refer to marks on the outline so
 * they travel with the geometry through alterations (D#9).
 */
import { Piece, Pt, newId } from "../model";
import { dist } from "../geometry";
import {
  Result,
  chainBetween,
  chainLength,
  cleanChain,
  fail,
  nearestBoundary,
} from "./chord";
import { Mark, ReviewFlag } from "./types";

export interface SeamEdgeRef {
  pieceId: string;
  /** Mark ids (kind "point" or "notch") that bound the edge. */
  fromMark: string;
  toMark: string;
  /** Walk the outline the other way round between the two marks. */
  backward?: boolean;
}

export interface SeamPair {
  id: string;
  name: string;
  a: SeamEdgeRef;
  b: SeamEdgeRef;
  /** null = decide from the notches. */
  reverseB: boolean | null;
  /** "match": lengths should be equal. "ease": A is meant to be longer (e.g. sleeve cap). */
  intent: "match" | "ease";
  /** Expected ease range for intent "ease", pt (A minus B). */
  easeMin?: number;
  easeMax?: number;
}

export interface EdgeNotch {
  id: string;
  label?: string;
  /** Arc distance from the start of the edge. */
  s: number;
}

export interface EdgeInfo {
  chain: Pt[];
  length: number;
  notches: EdgeNotch[];
}

/** Tolerance below which two seams count as equal: about 0.35 mm. */
export const SEAM_TOLERANCE_PT = 1;

const NOTCH_SNAP = 2; // pt from the edge

function project(chain: Pt[], p: Pt): { s: number; d: number } {
  let best = { s: 0, d: Infinity };
  let cum = 0;
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1];
    const b = chain[i];
    const l = dist(a, b);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let t = l === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / (l * l);
    t = Math.max(0, Math.min(1, t));
    const d = dist(p, { x: a.x + dx * t, y: a.y + dy * t });
    if (d < best.d) best = { s: cum + t * l, d };
    cum += l;
  }
  return best;
}

/** The part of the outline between two points, with the notches on it. */
export function edgeFromPoints(
  outline: Pt[],
  from: Pt,
  to: Pt,
  backward: boolean,
  marks: Mark[] = [],
): EdgeInfo {
  const pf = nearestBoundary(outline, from);
  const pt = nearestBoundary(outline, to);
  const chain = backward
    ? chainBetween(outline, pt, pf).reverse()
    : chainBetween(outline, pf, pt);
  const length = chainLength(chain);
  const notches: EdgeNotch[] = [];
  for (const m of marks) {
    if (m.kind !== "notch") continue;
    const pr = project(chain, m.at);
    if (pr.d <= NOTCH_SNAP && pr.s > 0.3 && pr.s < length - 0.3) {
      notches.push({ id: m.id, label: m.label, s: pr.s });
    }
  }
  notches.sort((x, y) => x.s - y.s);
  return { chain: cleanChain(chain), length, notches };
}

export function edgeOf(
  piece: Piece,
  ref: SeamEdgeRef,
): Result<{ edge: EdgeInfo }> {
  const marks = piece.marks ?? [];
  const f = marks.find((m) => m.id === ref.fromMark);
  const t = marks.find((m) => m.id === ref.toMark);
  const at = (m?: Mark): Pt | null =>
    !m ? null : m.kind === "notch" || m.kind === "point" ? m.at : null;
  const pf = at(f);
  const pt = at(t);
  if (!pf || !pt) return fail("edgeMarksMissing");
  return {
    ok: true,
    edge: edgeFromPoints(piece.outline, pf, pt, !!ref.backward, marks),
  };
}

export interface WalkSegment {
  index: number;
  label?: string;
  lengthA: number;
  lengthB: number;
  /** A minus B. */
  diff: number;
  /** A / B. */
  ratio: number;
  /** Share of the total difference that falls in this segment, 0..1. */
  share: number;
}

export type WalkStatus =
  | "match"
  | "mismatch"
  | "ease"
  | "easeOk"
  | "easeOutOfRange";

export interface WalkResult {
  lengthA: number;
  lengthB: number;
  /** A minus B, pt. */
  diff: number;
  ratio: number;
  reversedB: boolean;
  matchedBy: "labels" | "order" | "none";
  segments: WalkSegment[];
  status: WalkStatus;
}

function reverseNotches(n: EdgeNotch[], length: number): EdgeNotch[] {
  return n.map((x) => ({ ...x, s: length - x.s })).sort((p, q) => p.s - q.s);
}

function posError(a: EdgeNotch[], la: number, b: EdgeNotch[], lb: number) {
  let e = 0;
  for (let i = 0; i < a.length; i++) e += Math.abs(a[i].s / la - b[i].s / lb);
  return e;
}

export function walkSeam(
  a: EdgeInfo,
  b: EdgeInfo,
  opts: {
    reverseB: boolean | null;
    intent: "match" | "ease";
    easeMin?: number;
    easeMax?: number;
    tolerance?: number;
  },
): WalkResult {
  const tol = opts.tolerance ?? SEAM_TOLERANCE_PT;
  const nb = b.notches;
  const nbRev = reverseNotches(b.notches, b.length);
  let reversed = false;
  if (opts.reverseB === null) {
    if (a.notches.length > 0 && a.notches.length === nb.length) {
      reversed =
        posError(a.notches, a.length, nbRev, b.length) <
        posError(a.notches, a.length, nb, b.length);
    }
  } else reversed = opts.reverseB;
  const nB = reversed ? nbRev : nb;
  const nA = a.notches;

  let matchedBy: WalkResult["matchedBy"] = "none";
  const labelsOk =
    nA.length > 0 &&
    nA.length === nB.length &&
    nA.every((n) => n.label) &&
    nB.every((n) => n.label) &&
    nA.every((n, i) => n.label === nB[i].label);
  if (labelsOk) matchedBy = "labels";
  else if (nA.length > 0 && nA.length === nB.length) matchedBy = "order";

  const cutsA = [
    0,
    ...(matchedBy === "none" ? [] : nA.map((n) => n.s)),
    a.length,
  ];
  const cutsB = [
    0,
    ...(matchedBy === "none" ? [] : nB.map((n) => n.s)),
    b.length,
  ];
  const total = a.length - b.length;
  const segments: WalkSegment[] = [];
  for (let i = 0; i + 1 < cutsA.length; i++) {
    const la = cutsA[i + 1] - cutsA[i];
    const lb = cutsB[i + 1] - cutsB[i];
    segments.push({
      index: i,
      label: matchedBy !== "none" && i < nA.length ? nA[i].label : undefined,
      lengthA: la,
      lengthB: lb,
      diff: la - lb,
      ratio: lb === 0 ? Infinity : la / lb,
      share: Math.abs(total) < 1e-9 ? 0 : (la - lb) / total,
    });
  }
  let status: WalkStatus;
  if (opts.intent === "match") {
    status = Math.abs(total) <= tol ? "match" : "mismatch";
  } else if (opts.easeMin === undefined && opts.easeMax === undefined) {
    status = "ease";
  } else {
    const lo = opts.easeMin ?? -Infinity;
    const hi = opts.easeMax ?? Infinity;
    status =
      total >= lo - 1e-9 && total <= hi + 1e-9 ? "easeOk" : "easeOutOfRange";
  }
  return {
    lengthA: a.length,
    lengthB: b.length,
    diff: total,
    ratio: b.length === 0 ? Infinity : a.length / b.length,
    reversedB: reversed,
    matchedBy,
    segments,
    status,
  };
}

export function walkPair(
  pair: SeamPair,
  pieces: Piece[],
): Result<{ walk: WalkResult; pieceA: Piece; pieceB: Piece }> {
  const pieceA = pieces.find((p) => p.id === pair.a.pieceId);
  const pieceB = pieces.find((p) => p.id === pair.b.pieceId);
  if (!pieceA || !pieceB) return fail("pieceMissing");
  const ea = edgeOf(pieceA, pair.a);
  const eb = edgeOf(pieceB, pair.b);
  if (!ea.ok) return ea;
  if (!eb.ok) return eb;
  return {
    ok: true,
    pieceA,
    pieceB,
    walk: walkSeam(ea.edge, eb.edge, {
      reverseB: pair.reverseB,
      intent: pair.intent,
      easeMin: pair.easeMin,
      easeMax: pair.easeMax,
    }),
  };
}

export function statusOk(s: WalkStatus): boolean {
  return s === "match" || s === "easeOk" || s === "ease";
}

export interface SeamImpact {
  pair: SeamPair;
  other: Piece;
  before: WalkResult;
  after: WalkResult;
  /** Change of the (A minus B) difference, pt. */
  change: number;
}

/**
 * What an alteration did to the seams of the pairs it is part of. `before`
 * and `after` are the same piece before and after the alteration.
 */
export function seamImpacts(
  pieces: Piece[],
  pairs: SeamPair[],
  before: Piece,
  after: Piece,
): SeamImpact[] {
  const out: SeamImpact[] = [];
  for (const pair of pairs) {
    if (pair.a.pieceId !== before.id && pair.b.pieceId !== before.id) continue;
    const withBefore = pieces.map((p) => (p.id === before.id ? before : p));
    const withAfter = pieces.map((p) => (p.id === before.id ? after : p));
    const rb = walkPair(pair, withBefore);
    const ra = walkPair(pair, withAfter);
    if (!rb.ok || !ra.ok) continue;
    const otherId =
      pair.a.pieceId === before.id ? pair.b.pieceId : pair.a.pieceId;
    const other = pieces.find((p) => p.id === otherId);
    if (!other) continue;
    out.push({
      pair,
      other,
      before: rb.walk,
      after: ra.walk,
      change: ra.walk.diff - rb.walk.diff,
    });
  }
  return out;
}

/**
 * Flags to put on related pieces after `before` was altered into `after`:
 * seams that no longer fit, and pieces the user linked to this one.
 */
export function reviewFlagsFor(
  impacts: SeamImpact[],
  links: string[],
  pieces: Piece[],
  altered: Piece,
  opLabel: string,
  now: number,
): { pieceId: string; flag: ReviewFlag }[] {
  const out: { pieceId: string; flag: ReviewFlag }[] = [];
  for (const i of impacts) {
    if (Math.abs(i.change) <= SEAM_TOLERANCE_PT || statusOk(i.after.status))
      continue;
    out.push({
      pieceId: i.other.id,
      flag: {
        id: newId(),
        fromPieceId: altered.id,
        fromName: altered.name,
        kind: "seam",
        data: {
          pair: i.pair.name,
          before: i.before.diff,
          after: i.after.diff,
          op: opLabel,
        },
        at: now,
      },
    });
  }
  for (const id of links) {
    if (id === altered.id || !pieces.some((p) => p.id === id)) continue;
    out.push({
      pieceId: id,
      flag: {
        id: newId(),
        fromPieceId: altered.id,
        fromName: altered.name,
        kind: "link",
        data: { op: opLabel },
        at: now,
      },
    });
  }
  return out;
}

/** Add flags to a piece, replacing an earlier flag about the same thing. */
export function addFlag(piece: Piece, flag: ReviewFlag): Piece {
  const key = (f: ReviewFlag) =>
    `${f.fromPieceId}|${f.kind}|${String(f.data.pair ?? "")}`;
  const rest = (piece.reviewFlags ?? []).filter((f) => key(f) !== key(flag));
  return { ...piece, reviewFlags: [...rest, flag] };
}

export function dismissFlag(piece: Piece, flagId: string): Piece {
  return {
    ...piece,
    reviewFlags: (piece.reviewFlags ?? []).filter((f) => f.id !== flagId),
  };
}

export const seamPairsKey = (fileName: string) => `seamPairs:${fileName}`;

export function serializePairs(pairs: SeamPair[]): string {
  return JSON.stringify({ version: 1, pairs });
}

export function parsePairs(json: string | null): SeamPair[] {
  if (!json) return [];
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  const ref = (r: any): SeamEdgeRef | null =>
    r &&
    typeof r.pieceId === "string" &&
    typeof r.fromMark === "string" &&
    typeof r.toMark === "string"
      ? {
          pieceId: r.pieceId,
          fromMark: r.fromMark,
          toMark: r.toMark,
          backward: !!r.backward,
        }
      : null;
  const out: SeamPair[] = [];
  for (const p of Array.isArray(raw?.pairs) ? raw.pairs : []) {
    const a = ref(p?.a);
    const b = ref(p?.b);
    if (!a || !b || typeof p.id !== "string") continue;
    const n = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) ? v : undefined;
    out.push({
      id: p.id,
      name: typeof p.name === "string" ? p.name : "",
      a,
      b,
      reverseB: typeof p.reverseB === "boolean" ? p.reverseB : null,
      intent: p.intent === "ease" ? "ease" : "match",
      easeMin: n(p.easeMin),
      easeMax: n(p.easeMax),
    });
  }
  return out;
}
