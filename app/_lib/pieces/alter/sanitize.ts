/** Defensive parsing of the alteration fields of a stored piece. */
import { Pt } from "../model";
import {
  AlterOp,
  AlterationState,
  DerivedInfo,
  Mark,
  ReviewFlag,
  Snapshot,
} from "./types";

const OP_TYPES = [
  "slash",
  "parallel",
  "reshape",
  "dartMove",
  "dartToGathers",
  "addMark",
  "removeMark",
  "moveMark",
  "compound",
];

function pt(v: any): Pt | null {
  return v &&
    typeof v === "object" &&
    typeof v.x === "number" &&
    Number.isFinite(v.x) &&
    typeof v.y === "number" &&
    Number.isFinite(v.y)
    ? { x: v.x, y: v.y }
    : null;
}

function pts(v: unknown): Pt[] | null {
  if (!Array.isArray(v)) return null;
  const out = v.map(pt);
  return out.every((p) => p !== null) ? (out as Pt[]) : null;
}

function line(v: unknown): [Pt, Pt] | null {
  const p = pts(v);
  return p && p.length === 2 ? [p[0], p[1]] : null;
}

function fin(v: unknown, d = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : d;
}

export function sanitizeMark(v: any): Mark | null {
  if (!v || typeof v !== "object" || typeof v.id !== "string") return null;
  const label = typeof v.label === "string" ? v.label : undefined;
  switch (v.kind) {
    case "notch": {
      const at = pt(v.at);
      return at
        ? {
            id: v.id,
            kind: "notch",
            at,
            label,
            ...(v.double ? { double: true } : {}),
          }
        : null;
    }
    case "point": {
      const at = pt(v.at);
      return at ? { id: v.id, kind: "point", at, label } : null;
    }
    case "line": {
      const a = pt(v.a);
      const b = pt(v.b);
      return a && b ? { id: v.id, kind: "line", a, b, label } : null;
    }
    case "dart":
    case "gap": {
      const apex = pt(v.apex);
      const a = pt(v.a);
      const b = pt(v.b);
      return apex && a && b
        ? { id: v.id, kind: v.kind, apex, a, b, label }
        : null;
    }
    case "gather": {
      const a = pt(v.a);
      const b = pt(v.b);
      return a && b
        ? {
            id: v.id,
            kind: "gather",
            a,
            b,
            length: fin(v.length),
            target: fin(v.target),
            label,
          }
        : null;
    }
  }
  return null;
}

export function sanitizeMarks(v: unknown): Mark[] {
  return Array.isArray(v)
    ? v.map(sanitizeMark).filter((m): m is Mark => m !== null)
    : [];
}

function sanitizeSnapshot(v: any): Snapshot | null {
  const outline = pts(v?.outline);
  if (!outline || outline.length < 3) return null;
  const holes = Array.isArray(v.holes)
    ? v.holes
        .map(pts)
        .filter((h: Pt[] | null): h is Pt[] => !!h && h.length >= 3)
    : [];
  return {
    outline,
    holes,
    grainline: line(v.grainline),
    foldLine: line(v.foldLine),
    marks: sanitizeMarks(v.marks),
  };
}

function sanitizeOp(v: any): AlterOp | null {
  if (!v || typeof v !== "object" || typeof v.id !== "string") return null;
  if (!OP_TYPES.includes(v.type)) return null;
  if (v.type === "compound") {
    if (!Array.isArray(v.steps)) return null;
    const steps = v.steps.map(sanitizeOp);
    if (steps.some((s: AlterOp | null) => !s)) return null;
    return { ...v, steps };
  }
  // Point fields must be real points; everything else is kept as stored.
  for (const k of [
    "s",
    "h",
    "side",
    "measure",
    "markApex",
    "a",
    "b",
    "to",
    "dir",
  ]) {
    if (k in v && v[k] !== null && v[k] !== undefined && !pt(v[k])) return null;
  }
  if (v.type === "addMark" && !sanitizeMark(v.mark)) return null;
  return { ...v, label: typeof v.label === "string" ? v.label : "" } as AlterOp;
}

export function sanitizeAlteration(v: any): AlterationState | undefined {
  if (!v || typeof v !== "object") return undefined;
  const base = sanitizeSnapshot(v.base);
  if (!base) return undefined;
  const ops: AlterOp[] = [];
  for (const o of Array.isArray(v.ops) ? v.ops : []) {
    const s = sanitizeOp(o);
    if (!s) break; // never keep ops after a broken one
    ops.push(s);
  }
  return {
    base,
    ops,
    cursor: Math.max(
      0,
      Math.min(ops.length, Math.floor(fin(v.cursor, ops.length))),
    ),
    links: Array.isArray(v.links)
      ? v.links.filter((x: unknown) => typeof x === "string")
      : [],
  };
}

export function sanitizeFlags(v: unknown): ReviewFlag[] {
  if (!Array.isArray(v)) return [];
  const out: ReviewFlag[] = [];
  for (const f of v) {
    if (!f || typeof f.id !== "string" || typeof f.fromPieceId !== "string")
      continue;
    const data: Record<string, string | number> = {};
    for (const [k, x] of Object.entries(f.data ?? {})) {
      if (
        typeof x === "string" ||
        (typeof x === "number" && Number.isFinite(x))
      )
        data[k] = x;
    }
    out.push({
      id: f.id,
      fromPieceId: f.fromPieceId,
      fromName: typeof f.fromName === "string" ? f.fromName : "",
      kind: f.kind === "link" ? "link" : "seam",
      data,
      at: fin(f.at),
    });
  }
  return out;
}

export function sanitizeDerived(v: any): DerivedInfo | undefined {
  if (!v || typeof v !== "object") return undefined;
  if (!["blend", "grade", "proportional"].includes(v.kind)) return undefined;
  return {
    kind: v.kind,
    from: Array.isArray(v.from)
      ? v.from.filter((x: unknown) => typeof x === "string")
      : [],
    note: typeof v.note === "string" ? v.note : "",
  };
}
