/**
 * Alteration recipes (EDIT-04): the user's standard adjustments, saved by
 * wizard and amount, and replayed on another pattern with the user placing
 * each line (the picks are never guessed).
 */
import { newId } from "../model";
import { AlterOp } from "./types";

export const RECIPES_KEY = "alterationRecipes";

export interface RecipeStep {
  wizard: string;
  /** Signed amount in pt. */
  amount: number;
  opts: Record<string, number | boolean>;
}

export interface Recipe {
  id: string;
  name: string;
  steps: RecipeStep[];
  createdAt: number;
}

export function recipeFromOps(
  name: string,
  ops: AlterOp[],
  now = Date.now(),
): Recipe | null {
  const steps: RecipeStep[] = [];
  for (const op of ops) {
    if (!op.tag) continue;
    steps.push({
      wizard: op.tag.wizard,
      amount: op.tag.amount,
      opts: { ...(op.tag.opts ?? {}) },
    });
  }
  if (steps.length === 0) return null;
  return { id: newId(), name: name.trim() || "Recipe", steps, createdAt: now };
}

export function serializeRecipes(recipes: Recipe[]): string {
  return JSON.stringify({ version: 1, recipes });
}

function num(v: unknown, d = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : d;
}

export function parseRecipes(json: string | null): Recipe[] {
  if (!json) return [];
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  const list = Array.isArray(raw?.recipes) ? raw.recipes : [];
  const out: Recipe[] = [];
  for (const r of list) {
    if (!r || typeof r.id !== "string" || !Array.isArray(r.steps)) continue;
    const steps: RecipeStep[] = [];
    for (const s of r.steps) {
      if (!s || typeof s.wizard !== "string" || !Number.isFinite(s.amount))
        continue;
      const opts: Record<string, number | boolean> = {};
      for (const [k, v] of Object.entries(s.opts ?? {})) {
        if (typeof v === "number" || typeof v === "boolean") opts[k] = v;
      }
      steps.push({ wizard: s.wizard, amount: s.amount, opts });
    }
    if (steps.length === 0) continue;
    out.push({
      id: r.id,
      name: typeof r.name === "string" ? r.name : "Recipe",
      steps,
      createdAt: num(r.createdAt),
    });
  }
  return out;
}

/** Replace the step amounts of a recipe with user-edited ones. */
export function withAmounts(recipe: Recipe, amounts: number[]): Recipe {
  return {
    ...recipe,
    steps: recipe.steps.map((s, i) => ({
      ...s,
      amount: Number.isFinite(amounts[i]) ? amounts[i] : s.amount,
    })),
  };
}
