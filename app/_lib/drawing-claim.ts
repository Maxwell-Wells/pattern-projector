/**
 * Drawing tools take precedence over the remappable table controls.
 *
 * While a drawing interaction is in progress (a piece outline, a marking
 * tool, a niche-mode tool) it owns Escape, Enter, Backspace and Delete:
 * finish, cancel, remove the last point. Some opt-in presets bind those keys
 * too (the presenter preset sends Esc for lock, the 3-pedal preset Enter for
 * mark cut). Each active tool claims the keys here; the table controls drop
 * those tokens while any claim is held.
 */

/** Table-control tokens that a drawing tool owns while it is active. */
export const DRAWING_KEYS: readonly string[] = [
  "Key:Escape",
  "Key:Enter",
  "Key:Backspace",
  "Key:Delete",
];

const claims = new Set<string>();

/** Turn one owner's claim on or off. */
export function setDrawingClaim(owner: string, active: boolean): void {
  if (active) claims.add(owner);
  else claims.delete(owner);
}

export function isDrawingActive(): boolean {
  return claims.size > 0;
}

/** The tokens the table controls may still act on. */
export function yieldToDrawing(
  tokens: string[],
  drawing: boolean = isDrawingActive(),
): string[] {
  return drawing ? tokens.filter((t) => !DRAWING_KEYS.includes(t)) : tokens;
}
