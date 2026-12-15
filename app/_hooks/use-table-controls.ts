import { useEffect, useRef, useState } from "react";
import { yieldToDrawing } from "@/_lib/drawing-claim";
import {
  Bindings,
  ControlAction,
  gamepadTokens,
  isRepeatDue,
  keyTokensFromEvent,
  newlyActive,
  resolveAction,
  ACTION_META,
} from "@/_lib/table-controls";

export type ControlSource = "keyboard" | "gamepad";

/**
 * Called when a bound input fires. Return false if the action does not apply
 * right now, so the key press is left alone for other handlers.
 */
export type ControlHandler = (
  action: ControlAction,
  source: ControlSource,
  repeat: boolean,
) => boolean;

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== "string") {
    return false;
  }
  const el = target as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") {
    const type = (el as HTMLInputElement).type;
    return !["checkbox", "radio", "button", "range", "file"].includes(type);
  }
  return el.isContentEditable;
}

function readGamepadTokens(): string[] {
  if (typeof navigator === "undefined" || !navigator.getGamepads) return [];
  const tokens = new Set<string>();
  for (const pad of Array.from(navigator.getGamepads())) {
    if (!pad || !pad.connected) continue;
    const pressed = pad.buttons.map((b) => b.pressed || b.value > 0.5);
    for (const t of gamepadTokens(pressed, Array.from(pad.axes))) {
      tokens.add(t);
    }
  }
  return Array.from(tokens);
}

/** Names of connected gamepads (re-rendered on connect/disconnect). */
export function useConnectedGamepads(): string[] {
  const [pads, setPads] = useState<string[]>([]);
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    const update = () =>
      setPads(
        Array.from(navigator.getGamepads())
          .filter((p): p is Gamepad => !!p && p.connected)
          .map((p) => p.id),
      );
    update();
    window.addEventListener("gamepadconnected", update);
    window.addEventListener("gamepaddisconnected", update);
    return () => {
      window.removeEventListener("gamepadconnected", update);
      window.removeEventListener("gamepaddisconnected", update);
    };
  }, []);
  return pads;
}

/**
 * Poll gamepads and call `onTokens` with newly pressed tokens, plus held
 * tokens due for auto-repeat. Runs only while a gamepad is connected.
 */
export function useGamepadTokens(
  enabled: boolean,
  onTokens: (tokens: string[], repeat: boolean) => void,
) {
  const pads = useConnectedGamepads();
  const callback = useRef(onTokens);
  callback.current = onTokens;

  useEffect(() => {
    if (!enabled || pads.length === 0) return;
    let raf = 0;
    // Ignore whatever is already held when polling starts, including on
    // first connect: an axis that rests off-centre (a drifting stick, a USB
    // pedal reporting -1) must never count as a press and creep the pattern.
    let previous = new Set<string>(readGamepadTokens());
    const held = new Map<string, { since: number; last: number }>();
    const loop = () => {
      const now = performance.now();
      const current = readGamepadTokens();
      const fresh = newlyActive(previous, current);
      if (fresh.length) callback.current(fresh, false);
      for (const t of fresh) held.set(t, { since: now, last: now });
      const repeats: string[] = [];
      for (const t of current) {
        const h = held.get(t);
        if (h && !fresh.includes(t) && isRepeatDue(h.since, h.last, now)) {
          h.last = now;
          repeats.push(t);
        }
      }
      if (repeats.length) callback.current(repeats, true);
      for (const t of Array.from(held.keys())) {
        if (!current.includes(t)) held.delete(t);
      }
      previous = new Set(current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [enabled, pads.length]);

  return pads;
}

/**
 * Global keyboard and gamepad listener that maps inputs to actions through
 * the user's bindings.
 */
export function useTableControls({
  bindings,
  enabled,
  gamepadEnabled,
  onAction,
}: {
  bindings: Bindings;
  enabled: boolean;
  gamepadEnabled: boolean;
  onAction: ControlHandler;
}) {
  const handler = useRef(onAction);
  handler.current = onAction;
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return;
      // An active drawing tool owns Escape/Enter/Backspace/Delete.
      const resolved = resolveAction(
        bindingsRef.current,
        yieldToDrawing(keyTokensFromEvent(e)),
      );
      if (!resolved) return;
      const { action } = resolved;
      if (e.repeat && !ACTION_META[action].repeatable) {
        e.preventDefault();
        return;
      }
      if (handler.current(action, "keyboard", e.repeat)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);

  return useGamepadTokens(enabled && gamepadEnabled, (tokens, repeat) => {
    for (const token of tokens) {
      const resolved = resolveAction(bindingsRef.current, [token]);
      if (!resolved) continue;
      if (repeat && !ACTION_META[resolved.action].repeatable) continue;
      handler.current(resolved.action, "gamepad", repeat);
    }
  });
}
