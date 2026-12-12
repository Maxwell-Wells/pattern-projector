/** Types for non-destructive alterations (EDIT-02..06, 09) and sizing. */
import type { Pt, PtLine } from "../model";

/** A marking that travels with the piece geometry (D#9). */
export type Mark =
  | { id: string; kind: "notch"; at: Pt; label?: string; double?: boolean }
  | { id: string; kind: "point"; at: Pt; label?: string }
  | { id: string; kind: "line"; a: Pt; b: Pt; label?: string }
  /** Sewn dart: legs apex→a and apex→b; a and b lie on the outline. */
  | { id: string; kind: "dart"; apex: Pt; a: Pt; b: Pt; label?: string }
  /** Spread/closed gap that is not sewn out (fullness, ease). */
  | { id: string; kind: "gap"; apex: Pt; a: Pt; b: Pt; label?: string }
  /** Gathered zone along the outline from `a` to `b`. */
  | {
      id: string;
      kind: "gather";
      a: Pt;
      b: Pt;
      /** Unsewn edge length of the zone, pt. */
      length: number;
      /** Length it is gathered to, pt. */
      target: number;
      label?: string;
    };

/** Everything an alteration may change on a piece. */
export interface Snapshot {
  outline: Pt[];
  holes: Pt[][];
  grainline: PtLine | null;
  foldLine: PtLine | null;
  marks: Mark[];
}

/** Which wizard produced an operation (used for recipes, EDIT-04). */
export interface WizardTag {
  wizard: string;
  /** Signed amount in pt. */
  amount: number;
  /** Optional second amount (e.g. taper), pt. */
  amount2?: number;
  /** Wizard options chosen (flip, taper, ...), reused by recipes. */
  opts?: Record<string, number | boolean>;
}

interface OpBase {
  id: string;
  label: string;
  tag?: WizardTag;
}

export type AlterOp = OpBase &
  (
    | {
        type: "slash";
        /** Start of the slash (on or near the outline). */
        s: Pt;
        /** Hinge point on the slash line. */
        h: Pt;
        /** A point on the side that moves. */
        side: Pt;
        /** Gap (+) or overlap (-) in pt, measured at `measure` (default s). */
        amount: number;
        measure?: Pt;
        /** Re-true seams within this arc distance of the joints. */
        trueDist?: number;
        /** Register the opened gap as a mark. */
        mark?: "dart" | "gap" | null;
        /** Apex of that mark (default: hinge). */
        markApex?: Pt;
      }
    | {
        type: "parallel";
        /** Line (extended to the outline) the piece is cut along. */
        a: Pt;
        b: Pt;
        side: Pt;
        /** Distance the moving side shifts across the line; negative removes a band. */
        amount: number;
        trueDist?: number;
      }
    | {
        type: "reshape";
        a: Pt;
        b: Pt;
        /** Outward displacement at a and at b, pt (negative = inward). */
        amountA: number;
        amountB: number;
        /** Displacement direction; null = outward normal of the chord a→b. */
        dir: Pt | null;
        /** Smooth fall-off beyond a and b along the outline, pt. */
        blend: number;
        /** Use the longer arc between a and b. */
        longArc?: boolean;
      }
    | {
        type: "dartMove";
        dartId: string;
        to: Pt;
        keep: "dart" | "gap";
      }
    | { type: "dartToGathers"; dartId: string; margin: number }
    | { type: "addMark"; mark: Mark }
    | { type: "removeMark"; markId: string }
    | { type: "moveMark"; markId: string; to: Pt }
    | { type: "compound"; steps: AlterOp[] }
  );

export interface AlterationState {
  /** The original geometry; always recoverable (D#8). */
  base: Snapshot;
  ops: AlterOp[];
  /** Number of ops currently applied; ops beyond it can be re-applied. */
  cursor: number;
  /** Pieces that should be flagged whenever this piece is altered. */
  links: string[];
}

export interface ReviewFlag {
  id: string;
  fromPieceId: string;
  fromName: string;
  /** What happened; the UI turns this into text. */
  kind: "seam" | "link";
  data: Record<string, string | number>;
  at: number;
}

/** Marks a piece created by a tool rather than cut from the page. */
export interface DerivedInfo {
  kind: "blend" | "grade" | "proportional";
  from: string[];
  note: string;
}
