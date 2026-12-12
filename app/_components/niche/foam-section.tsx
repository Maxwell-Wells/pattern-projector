"use client";

import { useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useNiche } from "@/_hooks/use-niche";
import {
  bevelLabel,
  bevelSetback,
  mirroredPair,
  setAllBevels,
  setBevel,
} from "@/_lib/niche";
import { useNicheT } from "./niche-text";
import {
  Check,
  Field,
  NumField,
  Section,
  buttonClass,
  helpClass,
  inputClass,
} from "./ui";

export function FoamSection() {
  const t = useNicheT();
  const pieces = usePieces();
  const niche = useNiche();
  const f = niche.settings.foam;
  const setF = (patch: Partial<typeof f>) =>
    niche.updateSettings((s) => ({ ...s, foam: { ...s.foam, ...patch } }));
  const selected = pieces.selected;
  const [edge, setEdge] = useState(1);
  const [deg, setDeg] = useState(f.defaultBevelDeg);
  const [dir, setDir] = useState<"out" | "in">("out");
  const edgeCount = selected?.outline.length ?? 0;
  const bevels = selected?.niche?.bevels ?? [];
  const edgeIdx = Math.min(Math.max(edge, 1), Math.max(edgeCount, 1)) - 1;

  const patch = (next: typeof bevels) =>
    selected &&
    pieces.updatePiece(selected.id, (p) => ({
      ...p,
      niche: { ...p.niche, bevels: next.length ? next : undefined },
    }));

  return (
    <Section title={t("foam.title")}>
      <p className={helpClass}>{t("foam.help")}</p>
      <NumField
        label={t("foam.thickness")}
        value={f.thicknessMm}
        allowZero
        onChange={(v) => setF({ thicknessMm: v })}
      />
      <p className={helpClass}>{t("foam.thicknessNote")}</p>
      <Check
        label={t("foam.showBevels")}
        checked={f.showBevels}
        onChange={(v) => setF({ showBevels: v })}
      />
      {selected ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-bold">
            {t("foam.edges", { count: edgeCount })}
          </p>
          <div className="flex gap-2">
            <NumField
              label={t("foam.edge")}
              value={edgeIdx + 1}
              min={1}
              max={edgeCount}
              step={1}
              onChange={(v) => {
                const e = Math.round(v);
                setEdge(e);
                niche.setHighlight({
                  pieceId: selected.id,
                  edge: Math.min(Math.max(e, 1), edgeCount) - 1,
                });
              }}
            />
            <NumField
              label={t("foam.angle")}
              value={deg}
              min={0}
              max={89}
              allowZero
              onChange={(v) => {
                setDeg(v);
                setF({ defaultBevelDeg: v || f.defaultBevelDeg });
              }}
            />
          </div>
          <Field label={t("foam.direction")}>
            <select
              className={inputClass}
              value={dir}
              onChange={(e) => setDir(e.target.value === "in" ? "in" : "out")}
            >
              <option value="out">{t("foam.dirOut")} ↗</option>
              <option value="in">{t("foam.dirIn")} ↖</option>
            </select>
          </Field>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className={buttonClass}
              onClick={() =>
                patch(setBevel(bevels, { edge: edgeIdx, deg, dir }))
              }
            >
              {t("foam.setEdge")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => patch(setAllBevels(edgeCount, deg, dir))}
            >
              {t("foam.setAll")}
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={bevels.length === 0}
              onClick={() => patch([])}
            >
              {t("foam.clear")}
            </button>
          </div>
          {bevels.length > 0 && (
            <ul className="text-xs flex flex-col gap-0.5">
              {bevels.length > 12 ? (
                <li>
                  {t("foam.bevelCount", { count: bevels.length })}{" "}
                  {bevelLabel(bevels[0])}
                </li>
              ) : (
                bevels.map((b) => (
                  <li
                    key={b.edge}
                    className="flex items-center gap-1"
                    onMouseEnter={() =>
                      niche.setHighlight({ pieceId: selected.id, edge: b.edge })
                    }
                    onMouseLeave={() => niche.setHighlight(null)}
                  >
                    <span className="flex-1">
                      {t("foam.edgeItem", { edge: b.edge + 1 })}:{" "}
                      {bevelLabel(b)}
                      {f.thicknessMm > 0 &&
                        ` (${Math.round(bevelSetback(f.thicknessMm, b.deg) * 10) / 10} mm)`}
                    </span>
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() =>
                        patch(bevels.filter((x) => x.edge !== b.edge))
                      }
                    >
                      {t("delete")}
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              const { original, copy } = mirroredPair(
                selected,
                pieces.pieces,
                24,
              );
              pieces.updatePiece(selected.id, () => original);
              pieces.addPiece(copy, false);
            }}
          >
            {t("foam.mirror")}
          </button>
          <p className={helpClass}>{t("foam.mirrorHelp")}</p>
        </div>
      ) : (
        <p className={helpClass}>{t("selectPiece")}</p>
      )}
    </Section>
  );
}
