/**
 * A small, pure, generic undo/redo history.
 *
 * Every function returns a new History and never mutates its input, so it can
 * be used directly inside a React reducer.
 *
 * Continuous gestures (dragging the pattern, dragging a line end, holding an
 * arrow key) produce many intermediate values. Pushes that share a `key` and
 * arrive within `windowMs` of the previous push are coalesced into a single
 * undo step, so one undo reverts the whole gesture.
 */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** Coalescing key of the most recent push, or null if the last change can't be extended. */
  lastKey: string | null;
  /** Timestamp (ms) of the most recent push. */
  lastTime: number;
}

export interface HistoryOptions<T> {
  /** Returns true when two values are equivalent. Equal pushes are ignored. */
  equals?: (a: T, b: T) => boolean;
  /** Maximum number of undo steps kept. Older steps are dropped. */
  limit?: number;
}

export interface PushOptions {
  /** Pushes with the same key within windowMs are merged into one undo step. */
  key?: string;
  /** Current time in ms. Defaults to Date.now(). */
  now?: number;
  /** Coalescing window in ms. Defaults to DEFAULT_COALESCE_MS. */
  windowMs?: number;
}

export const DEFAULT_HISTORY_LIMIT = 100;
export const DEFAULT_COALESCE_MS = 1000;

const defaultEquals = <T>(a: T, b: T) => Object.is(a, b);

export function createHistory<T>(
  present: T,
  past: T[] = [],
  future: T[] = [],
): History<T> {
  return { past, present, future, lastKey: null, lastTime: 0 };
}

/** Records a new value. Clears the redo stack. */
export function push<T>(
  history: History<T>,
  value: T,
  options: PushOptions = {},
  historyOptions: HistoryOptions<T> = {},
): History<T> {
  const equals = historyOptions.equals ?? defaultEquals;
  const limit = historyOptions.limit ?? DEFAULT_HISTORY_LIMIT;
  const now = options.now ?? Date.now();
  const windowMs = options.windowMs ?? DEFAULT_COALESCE_MS;
  const key = options.key ?? null;

  if (equals(history.present, value)) {
    // Nothing changed, but keep extending an ongoing gesture.
    if (key !== null && key === history.lastKey) {
      return { ...history, lastTime: now };
    }
    return history;
  }

  const coalesce =
    key !== null &&
    key === history.lastKey &&
    now - history.lastTime <= windowMs &&
    history.past.length > 0;

  if (coalesce) {
    const past = history.past;
    // If the gesture returned to where it started, drop the step entirely.
    if (equals(past[past.length - 1], value)) {
      return {
        past: past.slice(0, -1),
        present: value,
        future: [],
        lastKey: null,
        lastTime: now,
      };
    }
    return {
      past,
      present: value,
      future: [],
      lastKey: key,
      lastTime: now,
    };
  }

  const past = [...history.past, history.present];
  return {
    past: past.length > limit ? past.slice(past.length - limit) : past,
    present: value,
    future: [],
    lastKey: key,
    lastTime: now,
  };
}

/** Replaces the present value without recording an undo step. */
export function replacePresent<T>(history: History<T>, value: T): History<T> {
  return { ...history, present: value, lastKey: null };
}

/** Ends any ongoing coalescing, so the next push is always a new step. */
export function checkpoint<T>(history: History<T>): History<T> {
  return history.lastKey === null ? history : { ...history, lastKey: null };
}

export function canUndo<T>(history: History<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: History<T>): boolean {
  return history.future.length > 0;
}

export function undo<T>(history: History<T>): History<T> {
  if (!canUndo(history)) {
    return history;
  }
  const past = history.past.slice(0, -1);
  const present = history.past[history.past.length - 1];
  return {
    past,
    present,
    future: [history.present, ...history.future],
    lastKey: null,
    lastTime: history.lastTime,
  };
}

export function redo<T>(history: History<T>): History<T> {
  if (!canRedo(history)) {
    return history;
  }
  const [present, ...future] = history.future;
  return {
    past: [...history.past, history.present],
    present,
    future,
    lastKey: null,
    lastTime: history.lastTime,
  };
}

/** Keeps at most `max` steps on each side of the present, nearest first. */
export function trim<T>(history: History<T>, max: number): History<T> {
  return {
    ...history,
    past: history.past.slice(Math.max(0, history.past.length - max)),
    future: history.future.slice(0, max),
  };
}
