/**
 * End-of-session summary (TRK-05): what was cut in this session, what is
 * left per material, and the notes that matter next time. Pure.
 */
import { Material, Piece, cutCount, materialKey } from "@/_lib/pieces/model";
import { MATERIALS } from "@/_lib/pieces/model";
import { ProjectNote } from "./model";

export interface SummaryLine {
  pieceId: string;
  title: string;
  quantity: number;
  /** Copies cut in total / copies still to cut. */
  cut: number;
  left: number;
}

export interface SummaryMaterial {
  key: string;
  material: Material;
  customMaterial?: string;
  cutThisSession: SummaryLine[];
  remaining: SummaryLine[];
  cut: number;
  total: number;
}

export interface SessionSummary {
  since: number;
  materials: SummaryMaterial[];
  cut: number;
  total: number;
  cutThisSession: number;
  notes: ProjectNote[];
}

export function sessionSummary(
  pieces: Piece[],
  notes: ProjectNote[],
  since: number,
  titleOf: (p: Piece) => string = (p) =>
    p.number ? `${p.number}. ${p.name}` : p.name,
): SessionSummary {
  const groups = new Map<string, SummaryMaterial>();
  let cutThisSession = 0;
  const remainingIds = new Set<string>();
  for (const p of pieces) {
    if (p.recutOf) continue;
    for (const c of p.cuts) {
      const key = materialKey(c);
      let g = groups.get(key);
      if (!g) {
        g = {
          key,
          material: c.material,
          customMaterial:
            c.material === Material.Custom ? c.customMaterial : undefined,
          cutThisSession: [],
          remaining: [],
          cut: 0,
          total: 0,
        };
        groups.set(key, g);
      }
      const done = Math.min(cutCount(c), c.quantity);
      const now = c.cutAt.filter((t) => t !== null && t >= since).length;
      g.cut += done;
      g.total += c.quantity;
      cutThisSession += now;
      const line = {
        pieceId: p.id,
        title: titleOf(p),
        quantity: c.quantity,
        cut: done,
        left: c.quantity - done,
      };
      if (now > 0) g.cutThisSession.push({ ...line, cut: now });
      if (line.left > 0) {
        g.remaining.push(line);
        remainingIds.add(p.id);
      }
    }
  }
  const materials = Array.from(groups.values()).sort(
    (a, b) =>
      MATERIALS.indexOf(a.material) - MATERIALS.indexOf(b.material) ||
      (a.customMaterial ?? "").localeCompare(b.customMaterial ?? ""),
  );
  const relevant = notes.filter(
    (n) =>
      n.createdAt >= since ||
      n.scope.kind === "project" ||
      (n.scope.pieceId !== null && remainingIds.has(n.scope.pieceId)),
  );
  return {
    since,
    materials,
    cut: materials.reduce((s, m) => s + m.cut, 0),
    total: materials.reduce((s, m) => s + m.total, 0),
    cutThisSession,
    notes: relevant,
  };
}
