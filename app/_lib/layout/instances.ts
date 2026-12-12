/**
 * Cut requirements → layout instances (LAY-02), and instance geometry on the
 * fabric: grain-locked orientation (LAY-01), nap (LAY-03), mirroring,
 * unfolding fold pieces, fold and border snapping (LAY-07), and shrinkage
 * compensation (FAB-05). Pure functions; fabric pt.
 */
import {
  Affine,
  IDENTITY,
  apply,
  applyAll,
  bounds,
  compose,
  normalizeDeg,
  rotation,
  scaling,
  simplifyPolygon,
  translation,
} from "@/_lib/pieces/geometry";
import {
  MirrorRule,
  Nap,
  Piece,
  Pt,
  PtLine,
  materialKey,
} from "@/_lib/pieces/model";
import {
  FabricProfile,
  LayoutInstance,
  MaterialLayout,
  PieceLayoutOptions,
  ProductionSettings,
  canvasWidth,
  defaultPieceLayoutOptions,
  newLayoutId,
  shrinkFactors,
} from "./model";
import { Shape, makeShape } from "./collision";

/** Instance yield: how many pieces one placed instance cuts per ply. */
export function instanceYield(piece: Piece, fabric: FabricProfile): number {
  if (piece.onFold) return 1;
  return fabric.fold === "lengthwise" ? 2 : 1;
}

export interface RequiredInstance {
  pieceId: string;
  cutId: string;
  copy: number;
  garment: number;
  size: string;
  mirrored: boolean;
  unfold: boolean;
}

/** Garments to cut of a piece's size (production markers, LAY-11). */
export function garmentCount(
  piece: Piece,
  production: ProductionSettings,
): number {
  if (!production.enabled) return 1;
  const n = production.sizes[piece.size] ?? 0;
  return Math.max(0, Math.floor(n));
}

/**
 * The instances a material layout needs. On folded fabric a non-fold piece
 * gives a mirrored pair per instance; fold pieces go on the fold. On single
 * layer, pair copies alternate normal/mirrored and fold pieces are unfolded.
 */
export function requiredInstances(
  pieces: Piece[],
  key: string,
  fabric: FabricProfile,
  production: ProductionSettings,
): RequiredInstance[] {
  const plies = production.enabled
    ? Math.max(1, Math.floor(production.plies))
    : 1;
  const out: RequiredInstance[] = [];
  for (const piece of pieces) {
    for (const cut of piece.cuts) {
      if (materialKey(cut) !== key) continue;
      const garments = garmentCount(piece, production);
      const total = cut.quantity * garments;
      if (total <= 0) continue;
      const y = instanceYield(piece, fabric);
      const n = Math.ceil(total / (y * plies));
      const single = fabric.fold === "single";
      for (let copy = 0; copy < n; copy++) {
        out.push({
          pieceId: piece.id,
          cutId: cut.id,
          copy,
          garment:
            garments > 1
              ? Math.min(
                  garments - 1,
                  Math.floor((copy * y * plies) / cut.quantity),
                )
              : 0,
          size: piece.size,
          mirrored:
            single &&
            !piece.onFold &&
            cut.mirrorRule === MirrorRule.Pair &&
            copy % 2 === 1,
          unfold: single && piece.onFold,
        });
      }
    }
  }
  return out;
}

export function instanceKey(
  x: Pick<LayoutInstance, "pieceId" | "cutId" | "copy">,
): string {
  return `${x.pieceId}|${x.cutId}|${x.copy}`;
}

/**
 * Bring a layout's instances in line with the requirements. Existing
 * instances keep their position and flags; new ones start unplaced; extra
 * ones are dropped. Folded fabric never unfolds.
 */
export function syncInstances(
  layout: MaterialLayout,
  pieces: Piece[],
  fabric: FabricProfile,
): LayoutInstance[] {
  const required = requiredInstances(
    pieces,
    layout.materialKey,
    fabric,
    layout.production,
  );
  const existing = new Map(layout.instances.map((i) => [instanceKey(i), i]));
  return required.map((r) => {
    const old = existing.get(instanceKey(r));
    if (old) {
      return {
        ...old,
        garment: r.garment,
        size: r.size,
        unfold: fabric.fold === "lengthwise" ? false : old.unfold,
      };
    }
    return {
      id: newLayoutId(),
      pieceId: r.pieceId,
      cutId: r.cutId,
      copy: r.copy,
      garment: r.garment,
      size: r.size,
      placed: false,
      x: 0,
      y: 0,
      flip180: false,
      mirrored: r.mirrored,
      unfold: r.unfold,
      extraRotation: 0,
      locked: false,
    };
  });
}

/** Whether 180° rotation is forbidden for this piece on this fabric (LAY-03). */
export function napLocked(
  piece: Piece,
  fabric: FabricProfile,
  opts: PieceLayoutOptions,
): boolean {
  if (opts.allowNapFlip) return false;
  return fabric.nap === "oneWay" || piece.nap === Nap.OneWay;
}

const GRAIN_TARGET: Record<PieceLayoutOptions["grain"], number> = {
  lengthwise: 0,
  crosswise: 90,
  bias: 45,
};

/** Angle (deg) of the piece's grain arrow in local space, after mirroring. */
function localGrainAngle(grain: PtLine, mirrored: boolean): number {
  const vx = grain[1].x - grain[0].x;
  const vy = grain[1].y - grain[0].y;
  return (Math.atan2(vy, mirrored ? -vx : vx) * 180) / Math.PI;
}

/**
 * Rotation (deg, clockwise) that puts the piece's grain on the fabric grain
 * (or the print, FAB-04) with its nap arrow pointing the fabric's way.
 */
export function instanceRotation(
  piece: Piece,
  inst: Pick<LayoutInstance, "flip180" | "mirrored" | "extraRotation">,
  opts: PieceLayoutOptions,
  fabric: FabricProfile,
): number {
  const flip = inst.flip180 ? 180 : 0;
  if (!piece.grainline) {
    // D#24: no grainline is invented; keep the piece's own orientation.
    return normalizeDeg(piece.placement.rotation + flip + inst.extraRotation);
  }
  let target = GRAIN_TARGET[opts.grain];
  if (fabric.napDirection === -1) target += 180;
  if (fabric.followPrint) target += fabric.skewDeg;
  const a = localGrainAngle(piece.grainline, inst.mirrored);
  return normalizeDeg(target - a + flip + inst.extraRotation);
}

/** Size factor of a piece (raster pieces follow the pattern scale). */
export function sizeScaleOf(piece: Piece, patternScale: number): number {
  return piece.source.kind === "raster" && patternScale > 0 ? patternScale : 1;
}

/** piece-local pt → canvas pt for an instance. */
export function instanceMatrix(
  piece: Piece,
  inst: LayoutInstance,
  opts: PieceLayoutOptions,
  fabric: FabricProfile,
  patternScale: number,
): Affine {
  const shrink = shrinkFactors(fabric);
  const s = sizeScaleOf(piece, patternScale);
  return compose(
    translation(inst.x, inst.y),
    scaling(shrink.length, shrink.width),
    rotation(instanceRotation(piece, inst, opts, fabric)),
    scaling(s),
    inst.mirrored ? scaling(-1, 1) : IDENTITY,
    translation(-piece.anchor.x, -piece.anchor.y),
  );
}

/** Reflection across the line through a and b. */
export function reflectionAcross(a: Pt, b: Pt): Affine {
  const theta = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return compose(
    translation(a.x, a.y),
    rotation(theta),
    scaling(1, -1),
    rotation(-theta),
    translation(-a.x, -a.y),
  );
}

export interface InstanceGeometry {
  /** piece-local → canvas, one per drawn half (two when unfolded). */
  matrices: Affine[];
  shape: Shape;
  /** Fold line on the canvas, if the piece has one. */
  fold: PtLine | null;
}

const simplifyCache = new WeakMap<Pt[], Pt[]>();

/** Outline simplified for collision tests (≤ 0.35 mm deviation). */
export function collisionOutline(piece: Piece): Pt[] {
  let s = simplifyCache.get(piece.outline);
  if (!s) {
    s =
      piece.outline.length > 12
        ? simplifyPolygon(piece.outline, 1)
        : piece.outline;
    if (s.length < 3) s = piece.outline;
    simplifyCache.set(piece.outline, s);
  }
  return s;
}

export function instanceGeometry(
  piece: Piece,
  inst: LayoutInstance,
  opts: PieceLayoutOptions,
  fabric: FabricProfile,
  patternScale: number,
): InstanceGeometry {
  const m = instanceMatrix(piece, inst, opts, fabric, patternScale);
  const outline = collisionOutline(piece);
  const matrices = [m];
  let fold: PtLine | null = null;
  if (piece.foldLine) {
    fold = [apply(m, piece.foldLine[0]), apply(m, piece.foldLine[1])];
  }
  if (inst.unfold && piece.onFold && fold) {
    matrices.push(compose(reflectionAcross(fold[0], fold[1]), m));
  }
  return {
    matrices,
    shape: makeShape(matrices.map((mm) => applyAll(mm, outline))),
    fold,
  };
}

/** Area of the cut shape(s) of an instance, pt². */
export function instanceArea(geom: InstanceGeometry): number {
  let a = 0;
  for (const p of geom.shape.polys) {
    let s = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[i];
      const r = p[(i + 1) % p.length];
      s += q.x * r.y - r.x * q.y;
    }
    a += Math.abs(s) / 2;
  }
  return a;
}

/**
 * Snap an on-fold piece on folded fabric to the fold (y = 0), choosing the
 * mirror that keeps the body on the fabric (both halves are cut anyway).
 * Returns null when the fold line can't lie on the fold (wrong grain).
 */
export function snapToFold(
  piece: Piece,
  inst: LayoutInstance,
  opts: PieceLayoutOptions,
  fabric: FabricProfile,
  patternScale: number,
): LayoutInstance | null {
  if (!piece.onFold || !piece.foldLine || fabric.fold !== "lengthwise") {
    return null;
  }
  for (const mirrored of [inst.mirrored, !inst.mirrored]) {
    const cand = { ...inst, mirrored, unfold: false };
    const g = instanceGeometry(piece, cand, opts, fabric, patternScale);
    if (!g.fold) return null;
    const [a, b] = g.fold;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0 || Math.abs(b.y - a.y) > len * 0.01) return null;
    const dy = -(a.y + b.y) / 2;
    const box = g.shape.box;
    // Body must end up on the fabric side (y ≥ 0).
    if (box.y + dy >= -0.5) {
      return { ...cand, y: inst.y + dy };
    }
  }
  return null;
}

/** Whether an on-fold instance sits on the fold of folded fabric. */
export function isOnFold(geom: InstanceGeometry, tol = 1): boolean {
  if (!geom.fold) return false;
  const [a, b] = geom.fold;
  return (
    Math.abs(a.y) <= tol && Math.abs(b.y) <= tol && geom.shape.box.y >= -tol
  );
}

/** y of the border feature on the canvas, or null (LAY-07). */
export function borderLineY(fabric: FabricProfile): number | null {
  const { edge, inset } = fabric.border;
  if (edge === "none") return null;
  const w = canvasWidth(fabric);
  if (edge === "near" && fabric.fold === "single") return inset;
  return w - inset;
}

/** Move an instance across the width so its edge sits on the border line. */
export function snapToBorder(
  geom: InstanceGeometry,
  inst: LayoutInstance,
  fabric: FabricProfile,
): LayoutInstance | null {
  const y = borderLineY(fabric);
  if (y === null) return null;
  const box = geom.shape.box;
  const toFar = y > canvasWidth(fabric) / 2;
  const dy = toFar ? y - (box.y + box.height) : y - box.y;
  return { ...inst, y: inst.y + dy };
}

export function borderOffset(
  geom: InstanceGeometry,
  fabric: FabricProfile,
): number | null {
  const y = borderLineY(fabric);
  if (y === null) return null;
  const box = geom.shape.box;
  const toFar = y > canvasWidth(fabric) / 2;
  return toFar ? y - (box.y + box.height) : y - box.y;
}

/** Bounds helper re-exported for callers that only import layout modules. */
export function shapeBounds(polys: Pt[][]) {
  return bounds(polys.flat());
}

export function optionsFor(
  all: Record<string, PieceLayoutOptions>,
  pieceId: string,
): PieceLayoutOptions {
  return all[pieceId] ?? defaultPieceLayoutOptions();
}
