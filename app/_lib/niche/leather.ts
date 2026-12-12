/**
 * Leather / irregular-material checks (NICHE-01, FAB-03): quality zones,
 * flaw marks and the hide outline are physical things lying on the table, so
 * they live in table px; piece footprints are transformed to table px by the
 * caller. Pure.
 */
import { pointInPolygon } from "../pieces/geometry";
import type { Pt } from "../pieces/model";
import {
  discTouchesPolygon,
  overlapFraction,
  polygonContained,
  polygonsOverlap,
} from "./polygon";

export type ZoneKind = "prime" | "secondary" | "avoid";
export const ZONE_KINDS: ZoneKind[] = ["prime", "secondary", "avoid"];

export interface Zone {
  id: string;
  kind: ZoneKind;
  points: Pt[];
}

export interface Flaw {
  id: string;
  at: Pt;
  radius: number;
  /** Acceptable under pieces that are hidden (facings, pocketing, under-collar). */
  hiddenOk: boolean;
}

export type ArrowKind = "backbone" | "stretch";

export interface DirectionArrow {
  id: string;
  kind: ArrowKind;
  from: Pt;
  to: Pt;
}

export interface Footprint {
  id: string;
  /** Piece outline in table px. */
  outline: Pt[];
  /** Piece is hidden in the finished item, so flaws marked hiddenOk are fine. */
  hidden?: boolean;
}

export type IssueType = "avoid" | "flaw" | "outside" | "partlyOutside";

export interface Issue {
  pieceId: string;
  type: IssueType;
  /** Id of the zone or flaw involved. */
  refId?: string;
}

export interface Material {
  hide: Pt[] | null;
  zones: Zone[];
  flaws: Flaw[];
}

/** Warnings for every piece that overlaps an avoid zone or flaw or leaves the hide. */
export function checkFootprints(
  footprints: Footprint[],
  material: Material,
): Issue[] {
  const issues: Issue[] = [];
  for (const f of footprints) {
    if (f.outline.length < 3) continue;
    for (const z of material.zones) {
      if (z.kind === "avoid" && z.points.length >= 3) {
        if (polygonsOverlap(f.outline, z.points)) {
          issues.push({ pieceId: f.id, type: "avoid", refId: z.id });
        }
      }
    }
    for (const fl of material.flaws) {
      if (f.hidden && fl.hiddenOk) continue;
      if (discTouchesPolygon(fl.at, fl.radius, f.outline)) {
        issues.push({ pieceId: f.id, type: "flaw", refId: fl.id });
      }
    }
    if (material.hide && material.hide.length >= 3) {
      if (!polygonContained(f.outline, material.hide)) {
        issues.push({
          pieceId: f.id,
          type: polygonsOverlap(f.outline, material.hide)
            ? "partlyOutside"
            : "outside",
        });
      }
    }
  }
  return issues;
}

export interface ZoneCoverage {
  prime: number;
  secondary: number;
  avoid: number;
}

/** Fraction of a footprint's area lying in each kind of zone (zones of one kind are summed, capped at 1). */
export function zoneCoverage(outline: Pt[], zones: Zone[]): ZoneCoverage {
  const out: ZoneCoverage = { prime: 0, secondary: 0, avoid: 0 };
  for (const z of zones) {
    if (z.points.length < 3) continue;
    out[z.kind] = Math.min(1, out[z.kind] + overlapFraction(outline, z.points));
  }
  return out;
}

/** Which zone kind contains a point (avoid wins over prime over secondary). */
export function zoneAt(p: Pt, zones: Zone[]): ZoneKind | null {
  let found: ZoneKind | null = null;
  for (const z of zones) {
    if (z.points.length >= 3 && pointInPolygon(p, z.points)) {
      if (z.kind === "avoid") return "avoid";
      if (z.kind === "prime" || found === null) found = z.kind;
    }
  }
  return found;
}

/**
 * Corners worth marking with an awl or silver pen when pins can't be used:
 * vertices where the outline turns by at least `minTurnDeg`.
 */
export function cornerMarks(poly: Pt[], minTurnDeg = 25): Pt[] {
  const n = poly.length;
  const out: Pt[] = [];
  if (n < 3) return out;
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n];
    const b = poly[i];
    const c = poly[(i + 1) % n];
    const v1 = { x: b.x - a.x, y: b.y - a.y };
    const v2 = { x: c.x - b.x, y: c.y - b.y };
    if (Math.hypot(v1.x, v1.y) === 0 || Math.hypot(v2.x, v2.y) === 0) continue;
    const ang = Math.atan2(
      v1.x * v2.y - v1.y * v2.x,
      v1.x * v2.x + v1.y * v2.y,
    );
    if (Math.abs((ang * 180) / Math.PI) >= minTurnDeg) out.push(b);
  }
  return out;
}

export function mmToTablePx(mm: number): number {
  return (mm / 25.4) * 96;
}

export function tablePxToMm(px: number): number {
  return (px / 96) * 25.4;
}
