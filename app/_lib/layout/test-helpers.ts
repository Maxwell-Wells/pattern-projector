/** Test helpers for layout specs (not used by the app). */
import { createShapePiece } from "@/_lib/pieces/create";
import {
  MirrorRule,
  Material,
  Piece,
  newCutRequirement,
} from "@/_lib/pieces/model";
import {
  FabricProfile,
  defaultLayoutSettings,
  newFabricProfile,
} from "./model";
import { PlanContext, planContext } from "./plan";

export const CM = 72 / 2.54;

/** A w × h cm rectangle piece, grain along its height. */
export function rectPiece(
  w: number,
  h: number,
  opts: {
    id?: string;
    name?: string;
    quantity?: number;
    pair?: boolean;
    onFold?: boolean;
    material?: Material;
    size?: string;
    nap?: Piece["nap"];
  } = {},
): Piece {
  const p = createShapePiece({
    shape: { type: "rectangle", width: w * CM, height: h * CM },
    at: { x: 0, y: 0 },
    pieces: [],
    name: opts.name ?? "P",
    now: 0,
  });
  return {
    ...p,
    id: opts.id ?? p.id,
    size: opts.size ?? "",
    onFold: !!opts.onFold,
    nap: opts.nap ?? p.nap,
    cuts: [
      newCutRequirement({
        id: "c-" + (opts.id ?? p.id),
        material: opts.material ?? Material.Shell,
        quantity: opts.quantity ?? 1,
        mirrorRule: opts.pair ? MirrorRule.Pair : MirrorRule.Identical,
      }),
    ],
  };
}

export function fabric(partial: Partial<FabricProfile> = {}): FabricProfile {
  return newFabricProfile({
    id: "f",
    name: "F",
    width: 150 * CM,
    fold: "single",
    createdAt: 0,
    ...partial,
  });
}

export function ctxFor(
  pieces: Piece[],
  f: FabricProfile,
  settings = defaultLayoutSettings(),
): PlanContext {
  return planContext(pieces, {}, f, 1, settings);
}
