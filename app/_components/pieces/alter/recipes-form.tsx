"use client";

import { useState } from "react";
import { useLocalState } from "@/_hooks/use-local-state";
import {
  Piece,
  RECIPES_KEY,
  Recipe,
  appliedTaggedOps,
  parseRecipes,
  recipeFromOps,
  serializeRecipes,
} from "@/_lib/pieces";
import { PiecesT } from "../piece-text";
import {
  Field,
  buttonClass,
  fmt,
  hintClass,
  inputClass,
  primaryClass,
  ptTo,
} from "./ui";
import { useAlterations } from "./use-alterations";
import WizardForm from "./wizard-form";

/** Standard adjustments saved as a recipe and replayed with guided placement (EDIT-04). */
export default function RecipesForm({
  t,
  piece,
}: {
  t: PiecesT;
  piece: Piece;
}) {
  const a = useAlterations();
  const unit = a.unit;
  const [recipes, setRecipes] = useLocalState<Recipe[]>(
    RECIPES_KEY,
    parseRecipes,
    serializeRecipes,
  );
  const [name, setName] = useState("");
  const [run, setRun] = useState<{ id: string; step: number } | null>(null);
  const tagged = appliedTaggedOps(piece);
  const active = run ? recipes.find((r) => r.id === run.id) : undefined;

  if (run && active) {
    const step = active.steps[run.step];
    if (!step) {
      return (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-bold">
            {t("alter.recipes.done", { name: active.name })}
          </p>
          <button
            type="button"
            className={buttonClass}
            onClick={() => setRun(null)}
          >
            {t("alter.recipes.close")}
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-bold">
          {t("alter.recipes.step", {
            name: active.name,
            i: run.step + 1,
            n: active.steps.length,
          })}
        </p>
        <p className={hintClass}>{t("alter.recipes.guided")}</p>
        <WizardForm
          t={t}
          piece={piece}
          wizardId={step.wizard}
          locked
          initialAmount={step.amount}
          initialOpts={step.opts}
          onApplied={() => setRun({ id: run.id, step: run.step + 1 })}
        />
        <div className="flex gap-1">
          <button
            type="button"
            className={buttonClass}
            onClick={() => setRun({ id: run.id, step: run.step + 1 })}
          >
            {t("alter.recipes.skip")}
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() => setRun(null)}
          >
            {t("alter.recipes.stop")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className={hintClass}>{t("alter.recipes.help")}</p>
      <Field label={t("alter.recipes.name")}>
        <input
          className={inputClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <button
        type="button"
        className={primaryClass}
        disabled={tagged.length === 0}
        onClick={() => {
          const r = recipeFromOps(name, tagged);
          if (r) {
            setRecipes([...recipes, r]);
            setName("");
          }
        }}
      >
        {t("alter.recipes.save", { n: tagged.length })}
      </button>
      {recipes.length === 0 && (
        <p className={hintClass}>{t("alter.recipes.none")}</p>
      )}
      {recipes.map((r) => (
        <div
          key={r.id}
          className="border border-gray-300 dark:border-gray-600 rounded-md p-1.5 text-xs flex flex-col gap-1"
        >
          <p className="font-bold">{r.name}</p>
          <ul className="list-disc pl-4">
            {r.steps.map((s, i) => (
              <li key={i}>
                {t(`alter.wizard.${s.wizard}.title`)}:{" "}
                {fmt(ptTo(s.amount, unit), 2)} {unit}
              </li>
            ))}
          </ul>
          <div className="flex gap-1">
            <button
              type="button"
              className={buttonClass}
              onClick={() => setRun({ id: r.id, step: 0 })}
            >
              {t("alter.recipes.apply")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => setRecipes(recipes.filter((x) => x.id !== r.id))}
            >
              {t("alter.remove")}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
