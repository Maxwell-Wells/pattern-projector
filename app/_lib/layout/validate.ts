/**
 * Layout pre-flight (LAY-13). Specific, rare issues (D#23): one issue per
 * real problem, naming the pieces involved, never a generic per-piece list.
 * The user can accept an issue knowingly; accepted issues stay listed but
 * don't count towards the status.
 */
import { MirrorRule, Piece, materialKey } from "@/_lib/pieces/model";
import { clearance, hitsCircle, insideCanvas } from "./collision";
import {
  borderOffset,
  garmentCount,
  isOnFold,
  napLocked,
  optionsFor,
} from "./instances";
import { MatchPointRef, matchErrors } from "./matching";
import {
  LayoutDoc,
  LayoutInstance,
  MaterialLayout,
  PT_PER_MM,
  canvasWidth,
  shrinkFactors,
} from "./model";
import { PlanContext, geometryOf, matchRefsOf } from "./plan";
import { InstanceGeometry } from "./instances";

export type Severity = "error" | "warning" | "info";

export interface LayoutIssue {
  /** Stable key, used to accept the issue. */
  key: string;
  severity: Severity;
  /** Message id (Layout.issue.<code>). */
  code: string;
  params: Record<string, string | number>;
  instanceIds: string[];
  accepted?: boolean;
}

export const MATCH_TOLERANCE = 2 * PT_PER_MM;
export const BORDER_TOLERANCE = 1 * PT_PER_MM;
export const FOLD_TOLERANCE = 0.5 * PT_PER_MM;

/** Name used in messages: "3 Sleeve" or "Sleeve". */
export type NameOf = (piece: Piece) => string;

export function validateLayout(
  ctx: PlanContext,
  layout: MaterialLayout,
  nameOf: NameOf,
): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const { fabric, settings } = ctx;
  const width = canvasWidth(fabric);
  const geoms = new Map<string, InstanceGeometry>();
  const name = (inst: LayoutInstance) => {
    const p = ctx.pieces.get(inst.pieceId);
    return p ? nameOf(p) : "?";
  };

  // Not placed: one issue per piece cut.
  const unplaced = new Map<string, LayoutInstance[]>();
  const perCut = new Map<string, LayoutInstance[]>();
  for (const inst of layout.instances) {
    const k = `${inst.pieceId}|${inst.cutId}`;
    perCut.set(k, [...(perCut.get(k) ?? []), inst]);
    if (!inst.placed) {
      unplaced.set(k, [...(unplaced.get(k) ?? []), inst]);
      continue;
    }
    const g = geometryOf(ctx, inst);
    if (g) geoms.set(inst.id, g);
  }
  for (const [k, list] of Array.from(unplaced.entries())) {
    issues.push({
      key: `notPlaced:${k}`,
      severity: "error",
      code: "notPlaced",
      params: {
        piece: name(list[0]),
        count: list.length,
        total: perCut.get(k)?.length ?? list.length,
      },
      instanceIds: list.map((i) => i.id),
    });
  }

  const placed = layout.instances.filter((i) => geoms.has(i.id));

  // Overlaps and blade gap (D#14).
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i];
    const ga = geoms.get(a.id) as InstanceGeometry;
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j];
      const gb = geoms.get(b.id) as InstanceGeometry;
      const c = clearance(ga.shape, gb.shape, settings.gap);
      if (c === "ok") continue;
      issues.push({
        key: `${c}:${a.id}:${b.id}`,
        severity: c === "overlap" ? "error" : "warning",
        code: c,
        params: {
          a: name(a),
          b: name(b),
          gap: Math.round((settings.gap / PT_PER_MM) * 10) / 10,
        },
        instanceIds: [a.id, b.id],
      });
    }
  }

  // Off the fabric.
  for (const inst of placed) {
    const g = geoms.get(inst.id) as InstanceGeometry;
    if (!insideCanvas(g.shape, 0, width, 0.5)) {
      issues.push({
        key: `offFabric:${inst.id}`,
        severity: "error",
        code: "offFabric",
        params: { piece: name(inst) },
        instanceIds: [inst.id],
      });
    }
  }
  if (fabric.length > 0) {
    const past = placed.filter((inst) => {
      const b = (geoms.get(inst.id) as InstanceGeometry).shape.box;
      return b.x + b.width > fabric.length + 0.5;
    });
    if (past.length > 0) {
      issues.push({
        key: `pastLength`,
        severity: "error",
        code: "pastLength",
        params: { pieces: past.map(name).join(", ") },
        instanceIds: past.map((i) => i.id),
      });
    }
  }

  // Flaws (FAB-02).
  for (const f of fabric.flaws) {
    for (const inst of placed) {
      const g = geoms.get(inst.id) as InstanceGeometry;
      if (!hitsCircle(g.shape, f, f.radius)) continue;
      const hidden = optionsFor(ctx.options, inst.pieceId).hidden;
      if (f.severity === "hiddenOk" && hidden) continue;
      issues.push({
        key: `flaw:${f.id}:${inst.id}`,
        severity: f.severity === "avoid" ? "error" : "warning",
        code: f.severity === "avoid" ? "flaw" : "flawVisible",
        params: { piece: name(inst), note: f.note },
        instanceIds: [inst.id],
      });
    }
  }

  // Per piece: grain, nap, fold, mirroring, border.
  const reportedNoGrain = new Set<string>();
  for (const inst of layout.instances) {
    const piece = ctx.pieces.get(inst.pieceId);
    if (!piece) continue;
    const opts = optionsFor(ctx.options, piece.id);
    if (!piece.grainline && !reportedNoGrain.has(piece.id)) {
      reportedNoGrain.add(piece.id);
      issues.push({
        key: `noGrainline:${piece.id}`,
        severity: "warning",
        code: "noGrainline",
        params: { piece: nameOf(piece) },
        instanceIds: layout.instances
          .filter((i) => i.pieceId === piece.id)
          .map((i) => i.id),
      });
    }
    if (!inst.placed) continue;
    if (inst.flip180 && napLocked(piece, fabric, opts)) {
      issues.push({
        key: `nap:${inst.id}`,
        severity: "error",
        code: "nap",
        params: { piece: name(inst) },
        instanceIds: [inst.id],
      });
    }
    if (Math.abs(inst.extraRotation) > settings.grainTolerance + 1e-6) {
      issues.push({
        key: `grainOff:${inst.id}`,
        severity: "warning",
        code: "grainOff",
        params: {
          piece: name(inst),
          deg: Math.round(inst.extraRotation * 10) / 10,
        },
        instanceIds: [inst.id],
      });
    }
    const g = geoms.get(inst.id);
    if (piece.onFold) {
      if (!piece.foldLine) {
        issues.push({
          key: `foldNoLine:${inst.id}`,
          severity: "error",
          code: "foldNoLine",
          params: { piece: name(inst) },
          instanceIds: [inst.id],
        });
      } else if (fabric.fold === "lengthwise") {
        if (g && !isOnFold(g, FOLD_TOLERANCE)) {
          issues.push({
            key: `notOnFold:${inst.id}`,
            severity: "error",
            code: "notOnFold",
            params: { piece: name(inst) },
            instanceIds: [inst.id],
          });
        }
      } else if (!inst.unfold) {
        issues.push({
          key: `halfPiece:${inst.id}`,
          severity: "error",
          code: "halfPiece",
          params: { piece: name(inst) },
          instanceIds: [inst.id],
        });
      }
    }
    if (opts.alignToBorder && g) {
      const off = borderOffset(g, fabric);
      if (off !== null && Math.abs(off) > BORDER_TOLERANCE) {
        issues.push({
          key: `border:${inst.id}`,
          severity: "warning",
          code: "border",
          params: {
            piece: name(inst),
            mm: Math.round((Math.abs(off) / PT_PER_MM) * 10) / 10,
          },
          instanceIds: [inst.id],
        });
      }
    }
  }

  // Pair mirroring on single layer (LAY-02): "two left sleeves".
  for (const [k, list] of Array.from(perCut.entries())) {
    const piece = ctx.pieces.get(list[0].pieceId);
    const cut = piece?.cuts.find((c) => c.id === list[0].cutId);
    if (!piece || !cut) continue;
    const garments = garmentCount(piece, layout.production);
    const total = cut.quantity * garments;
    if (fabric.fold === "single") {
      if (cut.mirrorRule !== MirrorRule.Pair || piece.onFold) continue;
      const mirrored = list.filter((i) => i.mirrored).length;
      const normal = list.length - mirrored;
      if (
        Math.abs(normal - mirrored) > 1 ||
        (list.length % 2 === 0 && normal !== mirrored)
      ) {
        issues.push({
          key: `pair:${k}`,
          severity: "error",
          code: "pair",
          params: { piece: nameOf(piece), left: normal, right: mirrored },
          instanceIds: list.map((i) => i.id),
        });
      }
    } else if (!piece.onFold && total % 2 === 1) {
      issues.push({
        key: `oddOnFold:${k}`,
        severity: "warning",
        code: "oddOnFold",
        params: { piece: nameOf(piece), count: total },
        instanceIds: list.map((i) => i.id),
      });
    }
  }

  // Matching (LAY-05).
  const refs: MatchPointRef[] = [];
  for (const inst of placed) {
    refs.push(
      ...matchRefsOf(ctx, inst, geoms.get(inst.id) as InstanceGeometry),
    );
  }
  const byInst = new Map<string, number>();
  for (const e of matchErrors(refs, fabric)) {
    const err = Math.max(Math.abs(e.dx ?? 0), Math.abs(e.dy ?? 0));
    if (err > MATCH_TOLERANCE) {
      byInst.set(e.instanceId, Math.max(byInst.get(e.instanceId) ?? 0, err));
    }
  }
  for (const [id, err] of Array.from(byInst.entries())) {
    const inst = placed.find((i) => i.id === id) as LayoutInstance;
    issues.push({
      key: `match:${id}`,
      severity: "warning",
      code: "match",
      params: {
        piece: name(inst),
        mm: Math.round((err / PT_PER_MM) * 10) / 10,
      },
      instanceIds: [id],
    });
  }

  // Judgement calls and scale factors, shown not hidden (D#1, D#22).
  const s = shrinkFactors(fabric);
  if (s.length !== 1 || s.width !== 1) {
    issues.push({
      key: "shrinkage",
      severity: "info",
      code: "shrinkage",
      params: {
        length: Math.round((s.length - 1) * 1000) / 10,
        width: Math.round((s.width - 1) * 1000) / 10,
      },
      instanceIds: [],
    });
  }
  if (fabric.followPrint && fabric.skewDeg !== 0) {
    issues.push({
      key: "followPrint",
      severity: "info",
      code: "followPrint",
      params: { deg: fabric.skewDeg },
      instanceIds: [],
    });
  }

  const accepted = new Set(layout.accepted);
  return issues.map((i) => ({ ...i, accepted: accepted.has(i.key) }));
}

/** Materials used by pieces that have no fabric/layout yet (LAY-08, LAY-13). */
export function unassignedMaterials(
  pieces: Piece[],
  doc: Pick<LayoutDoc, "layouts">,
): string[] {
  const keys = new Set<string>();
  for (const p of pieces) for (const c of p.cuts) keys.add(materialKey(c));
  return Array.from(keys).filter((k) => !doc.layouts[k]?.fabricId);
}

export type LayoutStatus = "red" | "amber" | "green";

export function layoutStatus(issues: LayoutIssue[]): LayoutStatus {
  const open = issues.filter((i) => !i.accepted);
  if (open.some((i) => i.severity === "error")) return "red";
  if (open.some((i) => i.severity === "warning")) return "amber";
  return "green";
}
