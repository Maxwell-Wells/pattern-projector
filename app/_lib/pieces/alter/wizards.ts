/**
 * Guided standard alterations (EDIT-02). Each wizard turns a few picks on the
 * piece plus one amount into an operation built from the core tools (slash,
 * parallel spread, reshape). Amounts are in pt; the UI converts units.
 */
import { Pt, PtLine } from "../model";
import { dist } from "../geometry";
import { Result, add, fail, mul, perp, sub, unit } from "./chord";
import { newOpId } from "./history";
import { AlterOp, WizardTag } from "./types";

export type PickKind = "point" | "edgePoint";

export interface WizardStepDef {
  /** i18n key suffix under Pieces.alter.pick.* */
  id: string;
  kind: PickKind;
}

export interface WizardInput {
  picks: Pt[];
  /** Signed amount as entered, pt. */
  amount: number;
  opts: Record<string, number | boolean>;
  grain: PtLine | null;
}

export interface WizardDef {
  id: string;
  steps: WizardStepDef[];
  /** Sign the amount is multiplied with (e.g. SBA, swayback remove). */
  options: { id: string; default: boolean | number }[];
  /** Pieces that probably need the matching change (shown to the user, D#11). */
  affects: string;
  build: (i: WizardInput) => Result<{ op: AlterOp }>;
}

const DEFAULT_TRUE = 40; // pt (~1.4 cm)

function tag(id: string, i: WizardInput, amount = i.amount): WizardTag {
  return { wizard: id, amount, opts: i.opts };
}

function need(i: WizardInput, n: number): boolean {
  return i.picks.length >= n && i.amount !== 0 && Number.isFinite(i.amount);
}

function slashWizard(
  id: string,
  affects: string,
  sign: 1 | -1,
  mark: "dart" | null,
): WizardDef {
  return {
    id,
    affects,
    options: [],
    steps: [
      { id: "freeEnd", kind: "edgePoint" },
      { id: "hingeEnd", kind: "edgePoint" },
      { id: "movingSide", kind: "point" },
      { id: "measureAt", kind: "point" },
    ],
    build: (i) => {
      if (!need(i, 4)) return fail("incomplete");
      const [s, h, side, measure] = i.picks;
      const amount = i.amount * sign;
      const label = id;
      return {
        ok: true,
        op: {
          id: newOpId(),
          label,
          tag: tag(id, i),
          type: "slash",
          s,
          h,
          side,
          amount,
          measure,
          mark: amount > 0 ? mark : null,
          markApex: mark ? measure : undefined,
        },
      };
    },
  };
}

function parallelWizard(id: string, affects: string): WizardDef {
  return {
    id,
    affects,
    options: [{ id: "trueDist", default: DEFAULT_TRUE }],
    steps: [
      { id: "lineStart", kind: "edgePoint" },
      { id: "lineEnd", kind: "edgePoint" },
      { id: "movingSide", kind: "point" },
    ],
    build: (i) => {
      if (!need(i, 3)) return fail("incomplete");
      const [a, b, side] = i.picks;
      const t = Number(i.opts.trueDist ?? DEFAULT_TRUE);
      return {
        ok: true,
        op: {
          id: newOpId(),
          label: id,
          tag: tag(id, i),
          type: "parallel",
          a,
          b,
          side,
          amount: i.amount,
          trueDist: t,
        },
      };
    },
  };
}

function shoulderWizard(
  id: string,
  affects: string,
  alongGrain: boolean,
  sign: 1 | -1,
): WizardDef {
  return {
    id,
    affects,
    options: [{ id: "blend", default: 0 }],
    steps: [
      { id: "tipEnd", kind: "edgePoint" },
      { id: "neckEnd", kind: "edgePoint" },
    ],
    build: (i) => {
      if (!need(i, 2)) return fail("incomplete");
      const [a, b] = i.picks;
      let dir: Pt | null = null;
      if (alongGrain) {
        if (i.grain) {
          dir = unit(sub(i.grain[1], i.grain[0]));
          if (dir.y < 0) dir = mul(dir, -1); // down the page
        } else {
          dir = { x: 0, y: 1 };
        }
      }
      return {
        ok: true,
        op: {
          id: newOpId(),
          label: id,
          tag: tag(id, i),
          type: "reshape",
          a,
          b,
          amountA: i.amount * sign,
          amountB: 0,
          dir,
          blend: Number(i.opts.blend ?? 0),
        },
      };
    },
  };
}

export const WIZARDS: WizardDef[] = [
  parallelWizard("lengthen", "lengthen"),
  // Bust adjustments: pivot at the far end of the line, gap measured at the apex.
  slashWizard("fba", "fba", 1, "dart"),
  slashWizard("sba", "sba", -1, null),
  {
    id: "swayback",
    affects: "swayback",
    options: [{ id: "trueDist", default: DEFAULT_TRUE }],
    steps: [
      { id: "cbPoint", kind: "edgePoint" },
      { id: "hingeEnd", kind: "edgePoint" },
      { id: "movingSide", kind: "point" },
    ],
    build: (i) => {
      if (!need(i, 3)) return fail("incomplete");
      const [s, h, side] = i.picks;
      return {
        ok: true,
        op: {
          id: newOpId(),
          label: "swayback",
          tag: tag("swayback", i),
          type: "slash",
          s,
          h,
          side,
          // The amount entered is taken out.
          amount: -Math.abs(i.amount),
          trueDist: Number(i.opts.trueDist ?? DEFAULT_TRUE),
        },
      };
    },
  },
  parallelWizard("broadBack", "broadBack"),
  parallelWizard("narrowBack", "broadBack"),
  shoulderWizard("forwardShoulder", "forwardShoulder", false, 1),
  shoulderWizard("slopedShoulder", "slopedShoulder", true, 1),
  shoulderWizard("squareShoulder", "slopedShoulder", true, -1),
  slashWizard("fullBicep", "fullBicep", 1, null),
  slashWizard("thinBicep", "fullBicep", -1, null),
  slashWizard("fullSeat", "fullSeat", 1, null),
  slashWizard("flatSeat", "fullSeat", -1, null),
];

export function wizardById(id: string): WizardDef | undefined {
  return WIZARDS.find((w) => w.id === id);
}

/** A side point 20% of the chord to one side of its middle (for an auto side). */
export function autoSidePoint(a: Pt, b: Pt, flip: boolean): Pt {
  const mid = mul(add(a, b), 0.5);
  let n = unit(perp(sub(b, a)));
  if (n.y < 0 || (Math.abs(n.y) < 1e-9 && n.x < 0)) n = mul(n, -1);
  if (flip) n = mul(n, -1);
  return add(mid, mul(n, Math.max(1, dist(a, b) * 0.2)));
}

/** Build the operation for a wizard, or explain what is missing. */
export function buildWizardOp(
  id: string,
  input: WizardInput,
): Result<{ op: AlterOp }> {
  const w = wizardById(id);
  if (!w) return fail("unknownWizard");
  return w.build(input);
}
