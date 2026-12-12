/**
 * Bundling cut pieces for sewing (TRK-04): bundles by garment unit or
 * construction step, each with a checklist.
 */
import { newId } from "@/_lib/pieces/model";
import { Bundle } from "./model";
import { CutRequirement, Material, Piece, cutCount } from "@/_lib/pieces/model";

export const itemKey = (pieceId: string, cutId: string) =>
  `${pieceId}:${cutId}`;

const UNITS: { unit: string; words: string[] }[] = [
  { unit: "Sleeves", words: ["sleeve", "cuff", "armhole"] },
  {
    unit: "Collar and facings",
    words: ["collar", "facing", "neck", "placket", "yoke"],
  },
  { unit: "Pockets", words: ["pocket", "welt", "flap"] },
  {
    unit: "Waistband and skirt",
    words: ["waistband", "skirt", "belt", "hem band"],
  },
  { unit: "Trousers", words: ["trouser", "pant", "leg", "crotch", "fly"] },
  {
    unit: "Bodice",
    words: ["bodice", "front", "back", "side", "bust", "dart"],
  },
];

/** Guess the garment unit of a piece from its name. */
export function unitOf(piece: Piece): string {
  const n = piece.name.toLowerCase();
  for (const u of UNITS) if (u.words.some((w) => n.includes(w))) return u.unit;
  return "Other";
}

/** Suggest one bundle per garment unit, in the order the units first occur. */
export function suggestBundles(pieces: Piece[]): Bundle[] {
  const by = new Map<string, string[]>();
  for (const p of pieces) {
    if (p.recutOf) continue;
    const u = unitOf(p);
    const list = by.get(u) ?? [];
    for (const c of p.cuts) list.push(itemKey(p.id, c.id));
    by.set(u, list);
  }
  return Array.from(by, ([name, items]) => ({
    id: newId(),
    name,
    kind: "unit" as const,
    items,
    done: {},
  }));
}

export interface BundleEntry {
  key: string;
  piece: Piece | null;
  cut: CutRequirement | null;
  /** Copies cut / needed. */
  cutCount: number;
  quantity: number;
  complete: boolean;
  checked: boolean;
}

export function bundleEntries(bundle: Bundle, pieces: Piece[]): BundleEntry[] {
  return bundle.items.map((key) => {
    const [pieceId, cutId] = key.split(":");
    const piece = pieces.find((p) => p.id === pieceId) ?? null;
    const cut = piece?.cuts.find((c) => c.id === cutId) ?? null;
    const done = cut ? Math.min(cutCount(cut), cut.quantity) : 0;
    const quantity = cut?.quantity ?? 0;
    return {
      key,
      piece,
      cut,
      cutCount: done,
      quantity,
      complete: !!cut && done >= quantity,
      checked: bundle.done[key] === true,
    };
  });
}

export function bundleProgress(bundle: Bundle, pieces: Piece[]) {
  const e = bundleEntries(bundle, pieces).filter((x) => x.piece);
  return {
    bundled: e.filter((x) => x.checked).length,
    total: e.length,
    cutReady: e.filter((x) => x.complete).length,
  };
}

/** Items (piece × material) that no bundle contains yet. */
export function unassignedItems(bundles: Bundle[], pieces: Piece[]): string[] {
  const used = new Set(bundles.flatMap((b) => b.items));
  const out: string[] = [];
  for (const p of pieces) {
    if (p.recutOf) continue;
    for (const c of p.cuts) {
      const k = itemKey(p.id, c.id);
      if (!used.has(k)) out.push(k);
    }
  }
  return out;
}

export function addToBundle(
  bundles: Bundle[],
  id: string,
  key: string,
): Bundle[] {
  return bundles.map((b) => {
    if (b.id === id)
      return b.items.includes(key) ? b : { ...b, items: [...b.items, key] };
    // A piece lives in one bundle only.
    return b.items.includes(key)
      ? { ...b, items: b.items.filter((k) => k !== key) }
      : b;
  });
}

export function removeFromBundle(
  bundles: Bundle[],
  id: string,
  key: string,
): Bundle[] {
  return bundles.map((b) =>
    b.id === id
      ? {
          ...b,
          items: b.items.filter((k) => k !== key),
          done: Object.fromEntries(
            Object.entries(b.done).filter(([k]) => k !== key),
          ),
        }
      : b,
  );
}

export function toggleChecked(
  bundles: Bundle[],
  id: string,
  key: string,
): Bundle[] {
  return bundles.map((b) => {
    if (b.id !== id) return b;
    const done = { ...b.done };
    if (done[key]) delete done[key];
    else done[key] = true;
    return { ...b, done };
  });
}

export function moveBundle(
  bundles: Bundle[],
  id: string,
  delta: number,
): Bundle[] {
  const i = bundles.findIndex((b) => b.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= bundles.length) return bundles;
  const out = bundles.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Plain-text checklist: "Bundle 1 - Bodice: Front x1, Back x2". */
export function checklistText(
  bundles: Bundle[],
  pieces: Piece[],
  materialLabel: (m: Material, custom?: string) => string,
): string {
  return bundles
    .map((b, i) => {
      const items = bundleEntries(b, pieces)
        .filter((e) => e.piece && e.cut)
        .map((e) => {
          const mat =
            e.cut!.material === Material.Shell
              ? ""
              : ` (${materialLabel(e.cut!.material, e.cut!.customMaterial)})`;
          return `${e.checked ? "[x]" : "[ ]"} ${e.piece!.name || e.piece!.number} x${e.quantity}${mat}`;
        });
      return `Bundle ${i + 1} - ${b.name}:\n${items.join("\n")}`;
    })
    .join("\n\n");
}
