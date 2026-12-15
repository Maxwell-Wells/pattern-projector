/**
 * Table controls: a registry of at-the-table actions and a pure mapping from
 * input tokens (keyboard keys, numpad codes, gamepad buttons/axes) to actions.
 *
 * Everything in this file is side-effect free so that it can be unit tested.
 * React wiring lives in `_hooks/use-table-controls.ts` and
 * `_components/table-controls.tsx`.
 *
 * Token format:
 *  - `Key:<key>`   KeyboardEvent.key. Single characters are lower-cased; named
 *                  keys (PageDown, ArrowLeft, F5…) keep their case and get a
 *                  `Shift+` prefix when Shift is held.
 *  - `Code:<code>` KeyboardEvent.code, used for the numeric keypad so that a
 *                  binding works regardless of the NumLock state.
 *  - `Pad:<n>`     Gamepad button n (standard mapping).
 *  - `Axis:<n>+` / `Axis:<n>-`  Gamepad axis n pushed past the threshold.
 */

import { Point } from "@/_lib/point";
import { CM } from "@/_lib/unit";

export const CONTROL_ACTIONS = [
  "line.previous",
  "line.next",
  "line.markCut",
  "line.restoreCut",
  "line.flipAlong",
  "line.toggleTool",
  "nudge.up",
  "nudge.down",
  "nudge.left",
  "nudge.right",
  "nudgeLarge.up",
  "nudgeLarge.down",
  "nudgeLarge.left",
  "nudgeLarge.right",
  "view.rotate90",
  "view.flipHorizontal",
  "view.flipVertical",
  "view.recenter",
  "view.magnify",
  "view.zoomOut",
  "display.invertTheme",
  "overlay.toggleAll",
  "overlay.grid",
  "overlay.border",
  "overlay.paper",
  "overlay.flipLines",
  "lock.toggle",
  "status.toggle",
] as const;

export type ControlAction = (typeof CONTROL_ACTIONS)[number];

export type ControlGroup = "line" | "nudge" | "view" | "display" | "lock";

export interface ActionMeta {
  group: ControlGroup;
  /** Holding the key/button repeats the action (only nudges). */
  repeatable: boolean;
  /** Only available while projecting (not while calibrating). */
  projectOnly: boolean;
  /** Moves the projection: unavailable while zoomed out or magnifying. */
  needsNormalView: boolean;
  /** Allowed while locked by default. */
  lockAllowedByDefault: boolean;
}

function meta(
  group: ControlGroup,
  opts: Partial<Omit<ActionMeta, "group">> = {},
): ActionMeta {
  return {
    group,
    repeatable: false,
    projectOnly: true,
    needsNormalView: false,
    lockAllowedByDefault: false,
    ...opts,
  };
}

const moving = { needsNormalView: true };

export const ACTION_META: Record<ControlAction, ActionMeta> = {
  "line.previous": meta("line", { ...moving, lockAllowedByDefault: true }),
  "line.next": meta("line", { ...moving, lockAllowedByDefault: true }),
  "line.markCut": meta("line", { lockAllowedByDefault: true }),
  "line.restoreCut": meta("line", { lockAllowedByDefault: true }),
  "line.flipAlong": meta("line", moving),
  "line.toggleTool": meta("line"),
  "nudge.up": meta("nudge", { ...moving, repeatable: true }),
  "nudge.down": meta("nudge", { ...moving, repeatable: true }),
  "nudge.left": meta("nudge", { ...moving, repeatable: true }),
  "nudge.right": meta("nudge", { ...moving, repeatable: true }),
  "nudgeLarge.up": meta("nudge", { ...moving, repeatable: true }),
  "nudgeLarge.down": meta("nudge", { ...moving, repeatable: true }),
  "nudgeLarge.left": meta("nudge", { ...moving, repeatable: true }),
  "nudgeLarge.right": meta("nudge", { ...moving, repeatable: true }),
  "view.rotate90": meta("view", moving),
  "view.flipHorizontal": meta("view", moving),
  "view.flipVertical": meta("view", moving),
  "view.recenter": meta("view", moving),
  "view.magnify": meta("view"),
  "view.zoomOut": meta("view"),
  "display.invertTheme": meta("display", {
    projectOnly: false,
    lockAllowedByDefault: true,
  }),
  "overlay.toggleAll": meta("display", { lockAllowedByDefault: true }),
  "overlay.grid": meta("display", { lockAllowedByDefault: true }),
  "overlay.border": meta("display", { lockAllowedByDefault: true }),
  "overlay.paper": meta("display", { lockAllowedByDefault: true }),
  "overlay.flipLines": meta("display", { lockAllowedByDefault: true }),
  "lock.toggle": meta("lock", { lockAllowedByDefault: true }),
  "status.toggle": meta("display", { lockAllowedByDefault: true }),
};

export function isControlAction(a: unknown): a is ControlAction {
  return (
    typeof a === "string" && (CONTROL_ACTIONS as readonly string[]).includes(a)
  );
}

export function isNudge(action: ControlAction): boolean {
  return ACTION_META[action].group === "nudge";
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

export interface KeyEventLike {
  key: string;
  code?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}

const MODIFIER_KEYS = [
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "AltGraph",
  "CapsLock",
  "NumLock",
  "OS",
  "Fn",
  "Unidentified",
  "Dead",
  "Process",
];

/**
 * Candidate tokens for a keyboard event, most specific first. Returns an empty
 * list for modifier-only presses and for Ctrl/Alt/Meta chords (so that
 * copy/paste and browser shortcuts keep working).
 */
export function keyTokensFromEvent(e: KeyEventLike): string[] {
  if (e.ctrlKey || e.altKey || e.metaKey) return [];
  if (!e.key || MODIFIER_KEYS.includes(e.key)) return [];
  const tokens: string[] = [];
  if (e.code && e.code.startsWith("Numpad")) {
    tokens.push(`Code:${e.code}`);
  }
  let key = e.key === " " ? "Space" : e.key;
  if (key.length === 1) {
    const lower = key.toLowerCase();
    // Shift+letter is its own shortcut (e.g. Shift+H flips a piece while H
    // flips the whole pattern), so it doesn't trigger the plain letter.
    key = e.shiftKey && /^[a-z]$/.test(lower) ? `Shift+${lower}` : lower;
  } else if (e.shiftKey) {
    key = `Shift+${key}`;
  }
  tokens.push(`Key:${key}`);
  return tokens;
}

/** Token used when capturing a key for a new binding: the most specific. */
export function keyTokenFromEvent(e: KeyEventLike): string | null {
  return keyTokensFromEvent(e)[0] ?? null;
}

export const AXIS_THRESHOLD = 0.5;

/** Tokens for all buttons/axes currently active on a gamepad. */
export function gamepadTokens(
  pressed: readonly boolean[],
  axes: readonly number[],
  threshold = AXIS_THRESHOLD,
): string[] {
  const tokens: string[] = [];
  pressed.forEach((p, i) => {
    if (p) tokens.push(`Pad:${i}`);
  });
  axes.forEach((v, i) => {
    if (v >= threshold) tokens.push(`Axis:${i}+`);
    else if (v <= -threshold) tokens.push(`Axis:${i}-`);
  });
  return tokens;
}

/** Is this a gamepad button or axis token (as opposed to a key)? */
export function isGamepadToken(token: string): boolean {
  return token.startsWith("Pad:") || token.startsWith("Axis:");
}

/**
 * Settings after binding `token` in Controls: binding a gamepad input turns
 * gamepad listening on, since that is the moment the user asks for it.
 */
export function settingsAfterBinding(
  settings: ControlsSettings,
  token: string,
): ControlsSettings {
  return isGamepadToken(token) && !settings.gamepadEnabled
    ? { ...settings, gamepadEnabled: true }
    : settings;
}

/** Tokens active now that weren't active before (edge detection). */
export function newlyActive(
  previous: ReadonlySet<string>,
  current: readonly string[],
): string[] {
  return current.filter((t) => !previous.has(t));
}

export const REPEAT_DELAY_MS = 400;
export const REPEAT_INTERVAL_MS = 120;

/** Should a held gamepad input fire a repeat now? */
export function isRepeatDue(
  heldSince: number,
  lastFired: number,
  now: number,
  delay = REPEAT_DELAY_MS,
  interval = REPEAT_INTERVAL_MS,
): boolean {
  return now - heldSince >= delay && now - lastFired >= interval;
}

const PAD_NAMES: Record<number, string> = {
  0: "A",
  1: "B",
  2: "X",
  3: "Y",
  4: "LB",
  5: "RB",
  6: "LT",
  7: "RT",
  8: "Select",
  9: "Start",
  10: "L3",
  11: "R3",
  12: "D-pad ↑",
  13: "D-pad ↓",
  14: "D-pad ←",
  15: "D-pad →",
  16: "Home",
};

const KEY_NAMES: Record<string, string> = {
  PageUp: "Page Up",
  PageDown: "Page Down",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
  Space: "Space",
  Delete: "Del",
  Backspace: "Backspace",
  Enter: "Enter",
};

/** Human-readable label for a token. */
export function formatToken(token: string): string {
  const idx = token.indexOf(":");
  const kind = token.slice(0, idx);
  const value = token.slice(idx + 1);
  switch (kind) {
    case "Key": {
      const shift = value.startsWith("Shift+");
      const k = shift ? value.slice(6) : value;
      const name = KEY_NAMES[k] ?? (k.length === 1 ? k.toUpperCase() : k);
      return shift ? `Shift+${name}` : name;
    }
    case "Code": {
      const rest = value.replace(/^Numpad/, "");
      const names: Record<string, string> = {
        Add: "+",
        Subtract: "−",
        Multiply: "*",
        Divide: "/",
        Decimal: ".",
        Enter: "Enter",
      };
      return `Numpad ${names[rest] ?? rest}`;
    }
    case "Pad": {
      const n = Number(value);
      return `Gamepad ${PAD_NAMES[n] ?? n}`;
    }
    case "Axis": {
      const n = value.slice(0, -1);
      const dir = value.slice(-1);
      return `Gamepad axis ${n}${dir}`;
    }
    default:
      return token;
  }
}

// ---------------------------------------------------------------------------
// Bindings and presets
// ---------------------------------------------------------------------------

export type Bindings = Record<ControlAction, string[]>;

export function emptyBindings(): Bindings {
  return Object.fromEntries(CONTROL_ACTIONS.map((a) => [a, []])) as any;
}

type Fragment = Partial<Record<ControlAction, string[]>>;

/** Letter shortcuts, shared by every profile. */
const BASE_KEYS: Fragment = {
  "view.flipHorizontal": ["Key:h"],
  "view.flipVertical": ["Key:v"],
  "view.rotate90": ["Key:r"],
  "view.recenter": ["Key:c"],
  "view.magnify": ["Key:m"],
  "view.zoomOut": ["Key:z"],
  "line.toggleTool": ["Key:l"],
  "line.flipAlong": ["Key:f"],
  "line.restoreCut": ["Key:u"],
  "display.invertTheme": ["Key:i"],
  "overlay.grid": ["Key:g"],
  "overlay.toggleAll": ["Key:o"],
  "lock.toggle": ["Key:k"],
  "status.toggle": ["Key:s"],
};

const ARROW_NUDGE: Fragment = {
  "nudge.up": ["Key:ArrowUp"],
  "nudge.down": ["Key:ArrowDown"],
  "nudge.left": ["Key:ArrowLeft"],
  "nudge.right": ["Key:ArrowRight"],
  "nudgeLarge.up": ["Key:Shift+ArrowUp"],
  "nudgeLarge.down": ["Key:Shift+ArrowDown"],
  "nudgeLarge.left": ["Key:Shift+ArrowLeft"],
  "nudgeLarge.right": ["Key:Shift+ArrowRight"],
};

/** Shift+arrows for nudging when plain arrows are used by a pedal/clicker. */
const SHIFT_ARROW_NUDGE: Fragment = {
  "nudge.up": ["Key:Shift+ArrowUp"],
  "nudge.down": ["Key:Shift+ArrowDown"],
  "nudge.left": ["Key:Shift+ArrowLeft"],
  "nudge.right": ["Key:Shift+ArrowRight"],
};

const PRESENTER: Fragment = {
  "line.previous": ["Key:PageUp"],
  "line.next": ["Key:PageDown"],
  "line.markCut": ["Key:b", "Key:."],
  "lock.toggle": ["Key:F5", "Key:Shift+F5"],
};

const PRESENTER_ARROWS: Fragment = {
  "line.previous": ["Key:ArrowLeft"],
  "line.next": ["Key:ArrowRight"],
  "lock.toggle": ["Key:Escape"],
};

const NUMPAD: Fragment = {
  "nudge.up": ["Code:Numpad8"],
  "nudge.down": ["Code:Numpad2"],
  "nudge.left": ["Code:Numpad4"],
  "nudge.right": ["Code:Numpad6"],
  "view.recenter": ["Code:Numpad5"],
  "view.rotate90": ["Code:Numpad7"],
  "line.previous": ["Code:Numpad9"],
  "line.next": ["Code:Numpad3"],
  "line.flipAlong": ["Code:Numpad1"],
  "lock.toggle": ["Code:Numpad0"],
  "line.markCut": ["Code:NumpadDecimal"],
  "view.flipHorizontal": ["Code:NumpadDivide"],
  "view.flipVertical": ["Code:NumpadMultiply"],
  "view.magnify": ["Code:NumpadAdd"],
  "view.zoomOut": ["Code:NumpadSubtract"],
  "display.invertTheme": ["Code:NumpadEnter"],
};

const GAMEPAD: Fragment = {
  "view.rotate90": ["Pad:0"],
  "line.markCut": ["Pad:1"],
  "view.flipHorizontal": ["Pad:2"],
  "view.flipVertical": ["Pad:3"],
  "line.previous": ["Pad:4"],
  "line.next": ["Pad:5"],
  "view.zoomOut": ["Pad:6"],
  "view.magnify": ["Pad:7"],
  "display.invertTheme": ["Pad:8"],
  "lock.toggle": ["Pad:9"],
  "view.recenter": ["Pad:10"],
  "line.flipAlong": ["Pad:11"],
  "nudge.up": ["Pad:12", "Axis:1-"],
  "nudge.down": ["Pad:13", "Axis:1+"],
  "nudge.left": ["Pad:14", "Axis:0-"],
  "nudge.right": ["Pad:15", "Axis:0+"],
};

const PEDAL_2: Fragment = {
  "line.previous": ["Key:ArrowLeft", "Key:PageUp"],
  "line.next": ["Key:ArrowRight", "Key:PageDown"],
};

const PEDAL_3: Fragment = {
  ...PEDAL_2,
  "line.markCut": ["Key:ArrowDown", "Key:Enter", "Key:b"],
};

/** Merge fragments in order; a token claimed later moves to the later action. */
export function composeBindings(...fragments: Fragment[]): Bindings {
  let result = emptyBindings();
  for (const fragment of fragments) {
    for (const action of CONTROL_ACTIONS) {
      for (const token of fragment[action] ?? []) {
        result = addBinding(result, action, token).bindings;
      }
    }
  }
  return result;
}

export const PRESET_IDS = [
  "default",
  "presenter",
  "pedal2",
  "pedal3",
  "numpad",
  "gamepad",
] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export function getPreset(id: PresetId): Bindings {
  switch (id) {
    case "presenter":
      return composeBindings(
        BASE_KEYS,
        SHIFT_ARROW_NUDGE,
        PRESENTER,
        PRESENTER_ARROWS,
      );
    case "pedal2":
      return composeBindings(BASE_KEYS, SHIFT_ARROW_NUDGE, PEDAL_2);
    case "pedal3":
      return composeBindings(BASE_KEYS, SHIFT_ARROW_NUDGE, PEDAL_3);
    case "numpad":
      return composeBindings(BASE_KEYS, ARROW_NUDGE, NUMPAD);
    case "gamepad":
      return composeBindings(BASE_KEYS, ARROW_NUDGE, GAMEPAD);
    case "default":
    default:
      return composeBindings(
        BASE_KEYS,
        ARROW_NUDGE,
        PRESENTER,
        NUMPAD,
        GAMEPAD,
      );
  }
}

export function getDefaultBindings(): Bindings {
  return getPreset("default");
}

/** Find which action (if any) a token is bound to. */
export function findActionForToken(
  bindings: Bindings,
  token: string,
): ControlAction | null {
  for (const action of CONTROL_ACTIONS) {
    if (bindings[action]?.includes(token)) return action;
  }
  return null;
}

/** Resolve the first candidate token that is bound. */
export function resolveAction(
  bindings: Bindings,
  tokens: readonly string[],
): { action: ControlAction; token: string } | null {
  for (const token of tokens) {
    const action = findActionForToken(bindings, token);
    if (action) return { action, token };
  }
  return null;
}

/**
 * Bind a token to an action. A token can only drive one action, so it is
 * removed from any other action first; `movedFrom` reports that.
 */
export function addBinding(
  bindings: Bindings,
  action: ControlAction,
  token: string,
): { bindings: Bindings; movedFrom: ControlAction | null } {
  const previous = findActionForToken(bindings, token);
  if (previous === action) return { bindings, movedFrom: null };
  const next = { ...bindings };
  if (previous) {
    next[previous] = next[previous].filter((t) => t !== token);
  }
  next[action] = [...(next[action] ?? []), token];
  return { bindings: next, movedFrom: previous };
}

export function removeBinding(
  bindings: Bindings,
  action: ControlAction,
  token: string,
): Bindings {
  return { ...bindings, [action]: bindings[action].filter((t) => t !== token) };
}

const TOKEN_RE = /^(Key|Code|Pad|Axis):.+$/;

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export type NudgeUnit = "auto" | "mm" | "sixteenth";
export type StripEdge = "top" | "bottom" | "left" | "right";

export interface StatusStripSettings {
  enabled: boolean;
  edge: StripEdge;
  /** Cap height of the text on the table, in mm. */
  capHeightMm: number;
}

export interface ControlsSettings {
  nudgeAmount: number;
  nudgeUnit: NudgeUnit;
  largeNudgeMultiplier: number;
  allowNudgeWhileLocked: boolean;
  /** Non-nudge actions that keep working while locked. */
  lockAllowed: ControlAction[];
  requireDoublePressToUnlock: boolean;
  statusStrip: StatusStripSettings;
  showFeedback: boolean;
  beep: boolean;
  gamepadEnabled: boolean;
}

export interface ControlsConfig {
  version: 1;
  profile: PresetId | "custom";
  bindings: Bindings;
  settings: ControlsSettings;
}

export function getDefaultControlsSettings(): ControlsSettings {
  return {
    nudgeAmount: 1,
    nudgeUnit: "auto",
    largeNudgeMultiplier: 10,
    allowNudgeWhileLocked: false,
    lockAllowed: CONTROL_ACTIONS.filter(
      (a) => ACTION_META[a].lockAllowedByDefault,
    ),
    requireDoublePressToUnlock: true,
    statusStrip: { enabled: false, edge: "bottom", capHeightMm: 25 },
    showFeedback: true,
    beep: false,
    // Off until a gamepad button is bound in Controls: a controller or USB
    // pedal whose axis rests off-centre would otherwise creep the pattern.
    gamepadEnabled: false,
  };
}

export function getDefaultControlsConfig(): ControlsConfig {
  return {
    version: 1,
    profile: "default",
    bindings: getDefaultBindings(),
    settings: getDefaultControlsSettings(),
  };
}

export const CONTROLS_STORAGE_KEY = "tableControls";
export const LOCK_STORAGE_KEY = "tableControls:locked";

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max
    ? v
    : fallback;
}

/**
 * Parse stored configuration, tolerating corrupt or older data. Actions
 * missing from the stored bindings (e.g. added in a later version) get their
 * defaults; actions the user deliberately cleared stay cleared.
 */
export function parseControlsConfig(json: string | null): ControlsConfig {
  const defaults = getDefaultControlsConfig();
  if (!json) return defaults;
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    return defaults;
  }
  if (!raw || typeof raw !== "object") return defaults;

  let bindings = emptyBindings();
  const rawBindings = raw.bindings && typeof raw.bindings === "object";
  for (const action of CONTROL_ACTIONS) {
    const stored = rawBindings ? raw.bindings[action] : undefined;
    const tokens: string[] = Array.isArray(stored)
      ? stored.filter((t: unknown) => typeof t === "string" && TOKEN_RE.test(t))
      : defaults.bindings[action];
    for (const token of tokens) {
      // Only add if not already claimed, so stored data can't double-bind.
      if (!findActionForToken(bindings, token)) {
        bindings = addBinding(bindings, action, token).bindings;
      }
    }
  }

  const s =
    raw.settings && typeof raw.settings === "object" ? raw.settings : {};
  const d = defaults.settings;
  const strip =
    s.statusStrip && typeof s.statusStrip === "object" ? s.statusStrip : {};
  const edges: StripEdge[] = ["top", "bottom", "left", "right"];
  const units: NudgeUnit[] = ["auto", "mm", "sixteenth"];
  const settings: ControlsSettings = {
    nudgeAmount: num(s.nudgeAmount, d.nudgeAmount, 0.01, 1000),
    nudgeUnit: units.includes(s.nudgeUnit) ? s.nudgeUnit : d.nudgeUnit,
    largeNudgeMultiplier: num(
      s.largeNudgeMultiplier,
      d.largeNudgeMultiplier,
      1,
      1000,
    ),
    allowNudgeWhileLocked: bool(
      s.allowNudgeWhileLocked,
      d.allowNudgeWhileLocked,
    ),
    lockAllowed: Array.isArray(s.lockAllowed)
      ? s.lockAllowed.filter(isControlAction)
      : d.lockAllowed,
    requireDoublePressToUnlock: bool(
      s.requireDoublePressToUnlock,
      d.requireDoublePressToUnlock,
    ),
    statusStrip: {
      enabled: bool(strip.enabled, d.statusStrip.enabled),
      edge: edges.includes(strip.edge) ? strip.edge : d.statusStrip.edge,
      capHeightMm: num(strip.capHeightMm, d.statusStrip.capHeightMm, 3, 200),
    },
    showFeedback: bool(s.showFeedback, d.showFeedback),
    beep: bool(s.beep, d.beep),
    gamepadEnabled: bool(s.gamepadEnabled, d.gamepadEnabled),
  };

  const profile =
    raw.profile === "custom" || PRESET_IDS.includes(raw.profile)
      ? raw.profile
      : "custom";

  return { version: 1, profile, bindings, settings };
}

// ---------------------------------------------------------------------------
// Gating
// ---------------------------------------------------------------------------

export interface ControlContext {
  calibrating: boolean;
  fileOpen: boolean;
  locked: boolean;
  zoomedOut: boolean;
  magnifying: boolean;
}

/**
 * - `scope`: the action does not apply right now (e.g. calibrating); the key
 *   should be left alone for other handlers.
 * - `locked`: blocked by lock mode.
 * - `view`: blocked because the view is zoomed out or magnified.
 */
export type BlockReason = "scope" | "locked" | "view";

export function getBlockReason(
  action: ControlAction,
  ctx: ControlContext,
  settings: ControlsSettings,
): BlockReason | null {
  const m = ACTION_META[action];
  if (m.projectOnly && (ctx.calibrating || !ctx.fileOpen)) return "scope";
  if (ctx.locked && !isAllowedWhileLocked(action, settings)) return "locked";
  if (m.needsNormalView && (ctx.zoomedOut || ctx.magnifying)) return "view";
  if (action === "view.magnify" && ctx.zoomedOut) return "view";
  if (action === "view.zoomOut" && ctx.magnifying) return "view";
  return null;
}

export function isAllowedWhileLocked(
  action: ControlAction,
  settings: ControlsSettings,
): boolean {
  if (action === "lock.toggle") return true;
  if (isNudge(action)) return settings.allowNudgeWhileLocked;
  return settings.lockAllowed.includes(action);
}

export const UNLOCK_WINDOW_MS = 1500;

/**
 * Unlocking with a remote must be deliberate: optionally require a second
 * press within a short window. Returns "unlock" or "arm" (wait for the
 * second press).
 */
export function unlockDecision(
  armedAt: number | null,
  now: number,
  requireDoublePress: boolean,
  windowMs = UNLOCK_WINDOW_MS,
): "unlock" | "arm" {
  if (!requireDoublePress) return "unlock";
  if (armedAt !== null && now - armedAt <= windowMs) return "unlock";
  return "arm";
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

/** CSS px per mm in pattern/mat space (96 px per inch). */
export const PX_PER_MM = 96 / 25.4;

/** Length of one nudge step in mat-space CSS px. */
export function nudgeStepPx(
  amount: number,
  unit: NudgeUnit,
  calibrationUnit: string,
): number {
  const resolved =
    unit === "auto" ? (calibrationUnit === CM ? "mm" : "sixteenth") : unit;
  return resolved === "mm" ? amount * PX_PER_MM : (amount * 96) / 16;
}

export function nudgeVector(action: ControlAction, stepPx: number): Point {
  const dir = action.split(".")[1];
  switch (dir) {
    case "up":
      return { x: 0, y: -stepPx };
    case "down":
      return { x: 0, y: stepPx };
    case "left":
      return { x: -stepPx, y: 0 };
    case "right":
      return { x: stepPx, y: 0 };
    default:
      return { x: 0, y: 0 };
  }
}

export function formatNudgeStep(
  amount: number,
  unit: NudgeUnit,
  calibrationUnit: string,
): string {
  const resolved =
    unit === "auto" ? (calibrationUnit === CM ? "mm" : "sixteenth") : unit;
  if (resolved === "mm") return `${+amount.toFixed(2)} mm`;
  return `${+amount.toFixed(2)}/16"`;
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Approximate screen px per mm on the table from the calibration corners
 * (top-left, top-right, bottom-right, bottom-left) and the grid size.
 */
export function estimateScreenPxPerMm(
  points: readonly Point[],
  width: number,
  height: number,
  calibrationUnit: string,
): number {
  const fallback = PX_PER_MM;
  if (points.length !== 4 || width <= 0 || height <= 0) return fallback;
  const mmPerUnit = calibrationUnit === CM ? 10 : 25.4;
  const w = (dist(points[0], points[1]) + dist(points[3], points[2])) / 2;
  const h = (dist(points[0], points[3]) + dist(points[1], points[2])) / 2;
  const v = (w / (width * mmPerUnit) + h / (height * mmPerUnit)) / 2;
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

/** Cap height is roughly 0.7em for common sans-serif fonts. */
export const CAP_HEIGHT_RATIO = 0.7;

export function statusFontPx(capHeightMm: number, screenPxPerMm: number) {
  const px = (capHeightMm * screenPxPerMm) / CAP_HEIGHT_RATIO;
  return Math.round(Math.min(400, Math.max(12, px)));
}

// ---------------------------------------------------------------------------
// Line navigation
// ---------------------------------------------------------------------------

export function nextIndex(selected: number, count: number): number {
  if (count <= 0) return -1;
  return selected < 0 || selected + 1 >= count ? 0 : selected + 1;
}

export function previousIndex(selected: number, count: number): number {
  if (count <= 0) return -1;
  return selected <= 0 ? count - 1 : selected - 1;
}
