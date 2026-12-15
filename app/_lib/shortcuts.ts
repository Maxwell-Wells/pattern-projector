/**
 * Central keyboard shortcut registry.
 *
 * Every keyboard shortcut in the app is listed here with its action, the
 * feature that owns it and the mode in which it is active. Handlers that are
 * not remappable read their keys from here (see `shortcutKeys`), and the
 * remappable table controls (`table-controls.ts`) contribute their default
 * bindings. `shortcuts.spec.ts` fails if two shortcuts share a key in modes
 * that can be active at the same time. The final map is documented in
 * docs/shortcuts.md.
 *
 * Keys use the table-controls token format: `Key:<key>` where single
 * characters are lower case and Shift+letter is written `Key:Shift+x`;
 * named keys keep their case (`Key:PageDown`, `Key:Shift+ArrowUp`).
 * Ctrl/Cmd chords are written `Key:Ctrl+z`. Shortcuts never fire while
 * typing in a text field, using a menu or a dialog (see `use-key-down.ts`
 * and `use-table-controls.ts`).
 */

import {
  ACTION_META,
  Bindings,
  CONTROL_ACTIONS,
  ControlAction,
  PresetId,
  getDefaultBindings,
  getPreset,
} from "@/_lib/table-controls";
import { DRAWING_KEYS } from "@/_lib/drawing-claim";

export type ShortcutMode =
  /** Anywhere on the calibrate page. */
  | "always"
  /** While calibrating (the grid is shown). */
  | "calibrating"
  /** While projecting a pattern. */
  | "projecting"
  /** Projecting with pattern pieces available (pieces not disabled). */
  | "pieces"
  /** A piece-creation tool is active (polygon, lasso…). */
  | "pieceCreate"
  /** Marking mode is on (Shift+M). */
  | "marking"
  /** A marking tool is placing points. */
  | "markingTool"
  /** A niche-mode tool is placing points. */
  | "nicheTool"
  /** The layout planner dialog is open (captures its keys first). */
  | "layoutPlanner";

/**
 * Modes in which a drawing interaction is in progress. The drawing tool owns
 * Escape/Enter/Backspace/Delete then, and the remappable table controls
 * yield those keys (see `drawing-claim.ts`).
 */
export const DRAWING_MODES: ShortcutMode[] = [
  "pieceCreate",
  "markingTool",
  "nicheTool",
];

/**
 * Sets of modes that can be active at the same time. A key may appear only
 * once among the (non-routed) shortcuts of the modes in each set.
 */
export const CONCURRENT_MODES: ShortcutMode[][] = [
  ["always", "calibrating"],
  ["always", "projecting", "pieces", "marking"],
  ["always", "projecting", "pieces", "pieceCreate"],
  ["always", "projecting", "pieces", "marking", "markingTool"],
  ["always", "projecting", "pieces", "nicheTool"],
  ["always", "layoutPlanner"],
];

export interface Shortcut {
  id: string;
  keys: string[];
  /** What the shortcut does, in plain English (docs and tests). */
  action: string;
  /** Feature (branch) that owns it. */
  feature: string;
  modes: ShortcutMode[];
  /**
   * The key is shared with another shortcut on purpose and exactly one
   * handler acts, decided by state (e.g. Escape cancels the innermost
   * tool). Routed shortcuts are skipped by the duplicate check.
   */
  routed?: string;
  /** Remappable in the controls dialog. */
  remappable?: boolean;
}

/** Shortcuts that are not remappable table-control bindings. */
export const FIXED_SHORTCUTS: Shortcut[] = [
  // Undo / redo (feat-persist-lines-undo)
  {
    id: "history.undo",
    keys: ["Key:Ctrl+z"],
    action: "Undo pattern move or line change",
    feature: "persist-lines-undo",
    modes: ["always"],
  },
  {
    id: "history.redo",
    keys: ["Key:Ctrl+Shift+z", "Key:Ctrl+y"],
    action: "Redo",
    feature: "persist-lines-undo",
    modes: ["always"],
  },

  // Calibration
  {
    id: "calibration.cornerNext",
    keys: ["Key:Tab"],
    action: "Select the next calibration corner",
    feature: "main",
    modes: ["calibrating"],
  },
  {
    id: "calibration.cornerMove",
    keys: ["Key:ArrowUp", "Key:ArrowDown", "Key:ArrowLeft", "Key:ArrowRight"],
    action: "Move the selected calibration corner",
    feature: "main",
    modes: ["calibrating"],
  },
  {
    id: "calibration.deselect",
    keys: ["Key:Escape"],
    action: "Deselect the calibration corner",
    feature: "main",
    modes: ["calibrating"],
  },
  {
    id: "calibration.driftCheck",
    keys: ["Key:d"],
    action: "Toggle the drift check",
    feature: "calibration-profiles",
    modes: ["always"],
  },
  {
    id: "calibration.testKit",
    keys: ["Key:t"],
    action: "Toggle the test kit overlay",
    feature: "calibration-verification",
    modes: ["projecting"],
  },

  // Pattern pieces (feat-piece-model). Next/previous, mark cut / undo cut
  // and nudging go through the table controls (see `routing` below).
  {
    id: "pieces.next",
    keys: ["Key:n"],
    action: "Next piece in cutting order",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.previous",
    keys: ["Key:p"],
    action: "Previous piece in cutting order",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.markCut",
    keys: ["Key:x"],
    action: "Mark the selected piece cut",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.focus",
    keys: ["Key:Shift+f"],
    action: "Focus mode on/off",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.rotateLeft",
    keys: ["Key:["],
    action: "Rotate the selected piece anticlockwise",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.rotateRight",
    keys: ["Key:]"],
    action: "Rotate the selected piece clockwise",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.flipHorizontal",
    keys: ["Key:Shift+h"],
    action: "Flip the selected piece horizontally",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.flipVertical",
    keys: ["Key:Shift+v"],
    action: "Flip the selected piece vertically",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.alignGrain",
    keys: ["Key:a"],
    action: "Align the selected piece's grainline",
    feature: "piece-model",
    modes: ["pieces"],
  },
  {
    id: "pieces.cancel",
    keys: ["Key:Escape"],
    action: "Cancel the tool, leave focus mode, or deselect",
    feature: "piece-model",
    modes: ["pieces"],
    routed: "Escape cancels the innermost tool first",
  },
  {
    id: "pieces.closePolygon",
    keys: ["Key:Enter"],
    action: "Close the piece outline",
    feature: "piece-model",
    modes: ["pieceCreate"],
  },
  {
    id: "pieces.removePoint",
    keys: ["Key:Backspace"],
    action: "Remove the last outline point",
    feature: "piece-model",
    modes: ["pieceCreate"],
  },

  // Marking (feat-marking)
  {
    id: "marking.toggle",
    keys: ["Key:Shift+m"],
    action: "Marking mode on/off",
    feature: "marking",
    modes: ["pieces"],
  },
  {
    id: "marking.tick",
    keys: ["Key:y"],
    action: "Tick the current marking off and go to the next",
    feature: "marking",
    modes: ["marking"],
  },
  {
    id: "marking.previous",
    keys: ["Key:j"],
    action: "Previous marking",
    feature: "marking",
    modes: ["marking"],
  },
  {
    id: "marking.wrongSide",
    keys: ["Key:w"],
    action: "Wrong-side view of the selected piece on/off",
    feature: "marking",
    modes: ["marking"],
  },
  {
    id: "marking.cancelTool",
    keys: ["Key:Escape"],
    action: "Cancel the marking tool",
    feature: "marking",
    modes: ["markingTool"],
    routed: "Escape cancels the innermost tool first",
  },
  {
    id: "marking.removePoint",
    keys: ["Key:Backspace"],
    action: "Remove the last marking point",
    feature: "marking",
    modes: ["markingTool"],
  },

  // Niche modes (feat-niche-modes)
  {
    id: "niche.finish",
    keys: ["Key:Enter"],
    action: "Finish the outline or zone",
    feature: "niche-modes",
    modes: ["nicheTool"],
  },
  {
    id: "niche.removePoint",
    keys: ["Key:Backspace"],
    action: "Remove the last point",
    feature: "niche-modes",
    modes: ["nicheTool"],
  },
  {
    id: "niche.cancel",
    keys: ["Key:Escape"],
    action: "Cancel the niche tool",
    feature: "niche-modes",
    modes: ["nicheTool"],
    routed: "Escape cancels the innermost tool first",
  },

  // Layout planner (feat-layout)
  {
    id: "layoutPlanner.move",
    keys: [
      "Key:ArrowUp",
      "Key:ArrowDown",
      "Key:ArrowLeft",
      "Key:ArrowRight",
      "Key:Shift+ArrowUp",
      "Key:Shift+ArrowDown",
      "Key:Shift+ArrowLeft",
      "Key:Shift+ArrowRight",
    ],
    action: "Move the selected piece in the layout (Shift: 10 mm)",
    feature: "layout",
    modes: ["layoutPlanner"],
  },
  {
    id: "layoutPlanner.unplace",
    keys: ["Key:Delete"],
    action: "Take the selected piece off the layout",
    feature: "layout",
    modes: ["layoutPlanner"],
  },
  {
    id: "layoutPlanner.close",
    keys: ["Key:Escape"],
    action: "Leave the current tool, or close the planner",
    feature: "layout",
    modes: ["layoutPlanner"],
  },
];

/**
 * What the remappable line actions do in each context. The same keys
 * (Page Up/Down on a clicker, a pedal, numpad 9/3, gamepad LB/RB, …) drive
 * the thing being worked on.
 */
export const ROUTING: Partial<Record<ControlAction, string>> = {
  "line.next":
    "Next layout section while projecting a layout; otherwise next piece when there are pieces; otherwise next line",
  "line.previous":
    "Previous layout section / previous piece / previous line, as for next",
  "line.markCut":
    "Mark the selected piece cut; with no piece selected, mark the selected line cut",
  "line.restoreCut":
    "Undo the selected piece's last cut; with no piece selected, restore the last cut line",
  "nudge.up": "Nudge the selected piece, or the whole pattern",
  "nudge.down": "Nudge the selected piece, or the whole pattern",
  "nudge.left": "Nudge the selected piece, or the whole pattern",
  "nudge.right": "Nudge the selected piece, or the whole pattern",
};

/** Default table-control bindings, as registry entries. */
export function tableControlShortcuts(
  bindings: Bindings = getDefaultBindings(),
): Shortcut[] {
  return CONTROL_ACTIONS.filter((a) => bindings[a].length > 0).map((a) => ({
    id: `controls.${a}`,
    keys: bindings[a],
    action: ROUTING[a] ?? a,
    feature: "table-controls",
    modes: ACTION_META[a].projectOnly
      ? ["projecting"]
      : ["projecting", "calibrating"],
    remappable: true,
  }));
}

export function allShortcuts(): Shortcut[] {
  return [...FIXED_SHORTCUTS, ...tableControlShortcuts()];
}

/** The registry with a table-control preset's bindings instead of the defaults. */
export function presetShortcuts(id: PresetId): Shortcut[] {
  return [...FIXED_SHORTCUTS, ...tableControlShortcuts(getPreset(id))];
}

/** Keys shared by shortcuts whose modes can be active together. */
export function findConflicts(
  shortcuts: Shortcut[] = allShortcuts(),
): { key: string; ids: string[]; modes: ShortcutMode[] }[] {
  const conflicts: { key: string; ids: string[]; modes: ShortcutMode[] }[] = [];
  const seen = new Set<string>();
  for (const modes of CONCURRENT_MODES) {
    const byKey = new Map<string, string[]>();
    const drawing = modes.some((m) => DRAWING_MODES.includes(m));
    for (const s of shortcuts) {
      if (s.routed) continue;
      if (!s.modes.some((m) => modes.includes(m))) continue;
      for (const k of s.keys) {
        // Table controls yield the drawing keys to an active drawing tool.
        if (drawing && s.remappable && DRAWING_KEYS.includes(k)) continue;
        byKey.set(k, [...(byKey.get(k) ?? []), s.id]);
      }
    }
    byKey.forEach((ids, key) => {
      const unique = Array.from(new Set(ids));
      const tag = `${key}|${unique.sort().join(",")}`;
      if (unique.length > 1 && !seen.has(tag)) {
        seen.add(tag);
        conflicts.push({ key, ids: unique, modes });
      }
    });
  }
  return conflicts;
}

/**
 * `KeyboardEvent.key` values for a fixed shortcut, for `useKeyDown`.
 * `Key:Shift+f` -> "F", `Key:f` -> "f", `Key:PageDown` -> "PageDown".
 */
export function shortcutKeys(id: string): string[] {
  const s = FIXED_SHORTCUTS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown shortcut ${id}`);
  return s.keys
    .filter((k) => k.startsWith("Key:") && !k.startsWith("Key:Ctrl+"))
    .map((k) => {
      const v = k.slice(4);
      if (v.startsWith("Shift+")) {
        const rest = v.slice(6);
        return rest.length === 1 ? rest.toUpperCase() : rest;
      }
      return v;
    });
}
