/**
 * Sizing (SIZE-03, SIZE-04): measurement profiles (several people, dated,
 * stored on this device only, D#25) and a size recommendation that compares
 * measurements with a user-entered size chart and with finished garment
 * measurements, showing ease per zone. It advises; it never selects.
 * All measurements are in cm.
 */
import { Piece, Pt, newId } from "../model";
import { dist } from "../geometry";
import { lerp, lineCrossings } from "./chord";
import { pointInPolygon } from "../geometry";

// ---------------------------------------------------------------------------
// Measurement profiles
// ---------------------------------------------------------------------------

export const PROFILES_KEY = "measurementProfiles";
export const CHARTS_KEY = "sizeCharts";

export const STANDARD_MEASUREMENTS = [
  "highBust",
  "bust",
  "underbust",
  "waist",
  "highHip",
  "hip",
  "shoulderWidth",
  "backWidth",
  "napeToWaist",
  "frontLength",
  "armLength",
  "bicep",
  "wrist",
  "neck",
  "rise",
  "thigh",
  "inseam",
  "height",
] as const;

export interface MeasurementRecord {
  id: string;
  /** ISO date yyyy-mm-dd. */
  date: string;
  /** Measurement key to cm. */
  values: Record<string, number>;
  note?: string;
}

export interface MeasurementProfile {
  id: string;
  name: string;
  notes?: string;
  records: MeasurementRecord[];
}

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function newProfile(name: string): MeasurementProfile {
  return { id: newId(), name: name.trim() || "Me", records: [] };
}

export function addRecord(
  profile: MeasurementProfile,
  date: string,
  values: Record<string, number>,
  note?: string,
): MeasurementProfile | null {
  if (!isIsoDate(date)) return null;
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(values)) {
    if (typeof v === "number" && Number.isFinite(v) && v > 0) clean[k] = v;
  }
  if (Object.keys(clean).length === 0) return null;
  const rec: MeasurementRecord = { id: newId(), date, values: clean, note };
  return { ...profile, records: sortRecords([...profile.records, rec]) };
}

export function removeRecord(
  profile: MeasurementProfile,
  id: string,
): MeasurementProfile {
  return { ...profile, records: profile.records.filter((r) => r.id !== id) };
}

/** Newest first. */
export function sortRecords(records: MeasurementRecord[]): MeasurementRecord[] {
  return records
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function latestRecord(
  profile: MeasurementProfile,
): MeasurementRecord | null {
  return sortRecords(profile.records)[0] ?? null;
}

/** Changes from an older record to a newer one, per key present in both. */
export function recordChanges(
  older: MeasurementRecord,
  newer: MeasurementRecord,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of Object.keys(newer.values)) {
    if (k in older.values) out[k] = newer.values[k] - older.values[k];
  }
  return out;
}

export function serializeProfiles(profiles: MeasurementProfile[]): string {
  return JSON.stringify({ version: 1, profiles });
}

export function parseProfiles(json: string | null): MeasurementProfile[] {
  if (!json) return [];
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  const list = Array.isArray(raw?.profiles) ? raw.profiles : [];
  const out: MeasurementProfile[] = [];
  for (const p of list) {
    if (!p || typeof p.id !== "string" || typeof p.name !== "string") continue;
    const records: MeasurementRecord[] = [];
    for (const r of Array.isArray(p.records) ? p.records : []) {
      if (!r || typeof r.id !== "string" || !isIsoDate(r.date)) continue;
      const values: Record<string, number> = {};
      for (const [k, v] of Object.entries(r.values ?? {})) {
        if (typeof v === "number" && Number.isFinite(v) && v > 0) values[k] = v;
      }
      records.push({
        id: r.id,
        date: r.date,
        values,
        note: typeof r.note === "string" ? r.note : undefined,
      });
    }
    out.push({
      id: p.id,
      name: p.name,
      notes: typeof p.notes === "string" ? p.notes : undefined,
      records: sortRecords(records),
    });
  }
  return out;
}

/** Merge imported profiles; ids that already exist are replaced by the import. */
export function mergeProfiles(
  current: MeasurementProfile[],
  imported: MeasurementProfile[],
): MeasurementProfile[] {
  const ids = new Set(imported.map((p) => p.id));
  return [...current.filter((p) => !ids.has(p.id)), ...imported];
}

// ---------------------------------------------------------------------------
// Size charts and recommendation
// ---------------------------------------------------------------------------

export interface ChartSize {
  label: string;
  /** Body measurements this size is for, cm. */
  values: Record<string, number>;
  /** Finished garment measurements of this size, cm (optional). */
  finished?: Record<string, number>;
}

export interface SizeChart {
  id: string;
  name: string;
  sizes: ChartSize[];
  /**
   * Full bust minus high bust (cm) the pattern is drafted for, if the
   * designer says so (e.g. 5 cm for a B cup).
   */
  cupDiff?: number;
}

export function parseCharts(json: string | null): SizeChart[] {
  if (!json) return [];
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  const out: SizeChart[] = [];
  for (const c of Array.isArray(raw?.charts) ? raw.charts : []) {
    if (!c || typeof c.id !== "string" || !Array.isArray(c.sizes)) continue;
    const nums = (o: any) => {
      const r: Record<string, number> = {};
      for (const [k, v] of Object.entries(o ?? {})) {
        if (typeof v === "number" && Number.isFinite(v) && v > 0) r[k] = v;
      }
      return r;
    };
    const sizes: ChartSize[] = [];
    for (const s of c.sizes) {
      if (!s || typeof s.label !== "string") continue;
      sizes.push({
        label: s.label,
        values: nums(s.values),
        finished: s.finished ? nums(s.finished) : undefined,
      });
    }
    out.push({
      id: c.id,
      name: typeof c.name === "string" ? c.name : "Chart",
      sizes,
      cupDiff:
        typeof c.cupDiff === "number" && Number.isFinite(c.cupDiff)
          ? c.cupDiff
          : undefined,
    });
  }
  return out;
}

export function serializeCharts(charts: SizeChart[]): string {
  return JSON.stringify({ version: 1, charts });
}

export interface ZoneCompare {
  zone: string;
  body: number;
  chart: number;
  /** Chart minus body: positive = the size is bigger than you. */
  diff: number;
}

export interface SizeRow {
  label: string;
  zones: ZoneCompare[];
  /** Mean absolute difference over the zones compared; lower is closer. */
  score: number;
}

export interface Recommendation {
  rows: SizeRow[];
  /** Per zone: the closest size not smaller than the body, and the closest not larger. */
  perZone: { zone: string; atLeast?: string; atMost?: string }[];
  /** Zones point to different sizes: blending (SIZE-02) may fit better. */
  blendHint: boolean;
  /** Zones that could not be compared (missing body measurement or chart column). */
  missing: string[];
}

const DEFAULT_ZONES = ["bust", "waist", "hip"];

export function recommendSizes(
  body: Record<string, number>,
  chart: SizeChart,
  zones: string[] = DEFAULT_ZONES,
): Recommendation {
  const usable = zones.filter(
    (z) => body[z] > 0 && chart.sizes.some((s) => s.values[z] > 0),
  );
  const missing = zones.filter((z) => !usable.includes(z));
  const rows: SizeRow[] = chart.sizes.map((s) => {
    const zs: ZoneCompare[] = [];
    for (const z of usable) {
      if (s.values[z] > 0) {
        zs.push({
          zone: z,
          body: body[z],
          chart: s.values[z],
          diff: s.values[z] - body[z],
        });
      }
    }
    const score = zs.length
      ? zs.reduce((a, c) => a + Math.abs(c.diff), 0) / zs.length
      : Infinity;
    return { label: s.label, zones: zs, score };
  });
  rows.sort((a, b) => a.score - b.score);
  const perZone = usable.map((z) => {
    let atLeast: { label: string; d: number } | undefined;
    let atMost: { label: string; d: number } | undefined;
    for (const s of chart.sizes) {
      const v = s.values[z];
      if (!(v > 0)) continue;
      const d = v - body[z];
      if (d >= 0 && (!atLeast || d < atLeast.d))
        atLeast = { label: s.label, d };
      if (d <= 0 && (!atMost || -d < atMost.d))
        atMost = { label: s.label, d: -d };
    }
    return { zone: z, atLeast: atLeast?.label, atMost: atMost?.label };
  });
  const closest = usable.map((z) => {
    let best: { label: string; d: number } | undefined;
    for (const s of chart.sizes) {
      const v = s.values[z];
      if (!(v > 0)) continue;
      const d = Math.abs(v - body[z]);
      if (!best || d < best.d) best = { label: s.label, d };
    }
    return best?.label;
  });
  const blendHint = new Set(closest.filter(Boolean)).size > 1;
  return { rows, perZone, blendHint, missing };
}

export interface EaseRow {
  zone: string;
  body: number;
  finished: number;
  /** Finished minus body, cm. */
  ease: number;
  status: "none" | "below" | "within" | "above";
}

export function easeTable(
  body: Record<string, number>,
  finished: Record<string, number>,
  targets: Record<string, { min?: number; max?: number }> = {},
  zones?: string[],
): EaseRow[] {
  const keys = zones ?? Object.keys(finished);
  const rows: EaseRow[] = [];
  for (const z of keys) {
    if (!(body[z] > 0) || !(finished[z] > 0)) continue;
    const ease = finished[z] - body[z];
    const t = targets[z];
    let status: EaseRow["status"] = "none";
    if (t && (t.min !== undefined || t.max !== undefined)) {
      if (t.min !== undefined && ease < t.min - 1e-9) status = "below";
      else if (t.max !== undefined && ease > t.max + 1e-9) status = "above";
      else status = "within";
    }
    rows.push({ zone: z, body: body[z], finished: finished[z], ease, status });
  }
  return rows;
}

/**
 * Extra bust the pattern does not cover when its drafting cup differs from
 * yours: (full bust - high bust) - drafted difference. perSide is the FBA
 * (or SBA, when negative) amount for each front half. null if unknown.
 */
export function bustAdjustmentHint(
  body: Record<string, number>,
  cupDiff: number | undefined,
): { extra: number; perSide: number } | null {
  if (cupDiff === undefined || !(body.bust > 0) || !(body.highBust > 0))
    return null;
  const extra = body.bust - body.highBust - cupDiff;
  return { extra, perSide: extra / 2 };
}

// ---------------------------------------------------------------------------
// Finished measurements taken from pieces
// ---------------------------------------------------------------------------

/** Length of the line a→b inside the shape (holes excluded). */
export function crossSection(
  outline: Pt[],
  a: Pt,
  b: Pt,
  holes: Pt[][] = [],
): { length: number; spans: number } {
  const span = (poly: Pt[]) => {
    const cs = lineCrossings(poly, a, b);
    const L = dist(a, b);
    let len = 0;
    let n = 0;
    for (let i = 0; i + 1 < cs.length; i++) {
      const mid = lerp(cs[i].pt, cs[i + 1].pt, 0.5);
      if (pointInPolygon(mid, poly)) {
        len += (cs[i + 1].s - cs[i].s) * L;
        n++;
      }
    }
    return { len, n };
  };
  const o = span(outline);
  const length = Math.max(
    0,
    o.len - holes.reduce((acc, h) => acc + span(h).len, 0),
  );
  const spans = o.n;
  return { length, spans };
}

export interface FinishedItem {
  piece: Piece;
  a: Pt;
  b: Pt;
  /** How many times this width appears around the body (a pair of half pieces: 2). */
  count: number;
  /** Seam allowance on each cut edge crossed, pt (0 if the outline is the seam line). */
  seamAllowance: number;
  /** Dart intakes across the line that are sewn out, pt. */
  dartIntake: number;
}

/** Finished circumference at a zone from one or several pieces, in pt. */
export function finishedFromPieces(items: FinishedItem[]): number {
  let total = 0;
  for (const it of items) {
    const { length, spans } = crossSection(
      it.piece.outline,
      it.a,
      it.b,
      it.piece.holes ?? [],
    );
    const net = length - 2 * spans * it.seamAllowance - it.dartIntake;
    total += Math.max(0, net) * it.count;
  }
  return total;
}
