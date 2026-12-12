"use client";

import { useMemo, useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useNiche } from "@/_hooks/use-niche";
import { newId, layoutToPattern } from "@/_lib/pieces";
import { apply, invert } from "@/_lib/pieces/geometry";
import {
  LengthUnit,
  QuiltCut,
  UnitPlan,
  cutIdentical,
  flyingGeeseUnit,
  formatInches,
  fussyWindowPiece,
  hstUnit,
  piecesFromCuts,
  pieceCutItems,
  ptToUnit,
  qstUnit,
  squareUnit,
  stripSetUnit,
  unitToPt,
  yardage,
} from "@/_lib/niche";
import { materialName, usePiecesT } from "@/_components/pieces/piece-text";
import { useNicheT } from "./niche-text";
import {
  Field,
  NumField,
  Section,
  buttonClass,
  helpClass,
  inputClass,
} from "./ui";

type UnitKind = "square" | "hst" | "qst" | "geese" | "strips";
const KINDS: UnitKind[] = ["square", "hst", "qst", "geese", "strips"];

const mmToUnit = (mm: number, u: LengthUnit) =>
  u === "cm" ? mm / 10 : mm / 25.4;
const unitToMm = (v: number, u: LengthUnit) => (u === "cm" ? v * 10 : v * 25.4);
const GAP_PT = 14;

export function QuiltingSection() {
  const t = useNicheT();
  const pc = usePiecesT();
  const pieces = usePieces();
  const niche = useNiche();
  const q = niche.settings.quilting;
  const unit = q.unit;
  const setQ = (patch: Partial<typeof q>) =>
    niche.updateSettings((s) => ({
      ...s,
      quilting: { ...s.quilting, ...patch },
    }));

  const allowance = unitToPt(mmToUnit(q.allowanceMm, unit), unit);
  const wof = unitToPt(mmToUnit(q.wofMm, unit), unit);

  const [kind, setKind] = useState<UnitKind>("hst");
  const [finished, setFinished] = useState(unit === "cm" ? 7.5 : 3);
  const [count, setCount] = useState(8);
  const [fabricA, setFabricA] = useState("");
  const [fabricB, setFabricB] = useState("");
  const [subLength, setSubLength] = useState(unit === "cm" ? 6.5 : 2.5);
  const [fussy, setFussy] = useState(unit === "cm" ? 10 : 4);
  const [fussyCount, setFussyCount] = useState(8);
  const [repeat, setRepeat] = useState(8);
  const [msg, setMsg] = useState<string | null>(null);

  const tableCentre = () => {
    try {
      return layoutToPattern(
        apply(invert(pieces.global), pieces.gridCenter),
        pieces.patternScale,
      );
    } catch {
      return { x: 0, y: 0 };
    }
  };

  const fa = fabricA.trim() || t("quilt.fabricDefaultA");
  const fb = fabricB.trim() || t("quilt.fabricDefaultB");

  function plan(): UnitPlan | null {
    const base = { count, allowance, unit, fabricA: fa, fabricB: fb };
    const f = unitToPt(finished, unit);
    switch (kind) {
      case "square":
        return squareUnit({ ...base, finished: f });
      case "hst":
        return hstUnit({ ...base, finished: f });
      case "qst":
        return qstUnit({ ...base, finished: f });
      case "geese":
        return flyingGeeseUnit({ ...base, finishedHeight: f });
      case "strips":
        return stripSetUnit({
          // For strip sets "finished" is the strip's cut width.
          cutWidth: f,
          subLength: unitToPt(subLength, unit),
          count,
          wof,
          unit,
          fabric: fa,
        });
    }
  }

  function generate() {
    const p = plan();
    if (!p) {
      setMsg(t("quilt.tooLong"));
      return;
    }
    const created = piecesFromCuts(
      p.cuts,
      pieces.pieces,
      tableCentre(),
      GAP_PT,
    );
    created.forEach((c, i) => pieces.addPiece(c, i === 0));
    niche.updateDoc((d) => ({
      ...d,
      rotary: [
        ...d.rotary,
        {
          id: newId(),
          title: t(`quilt.kind.${kind}`),
          steps: p.steps,
          done: p.steps.map(() => false),
        },
      ],
    }));
    setMsg(t("quilt.added", { count: created.length, yields: p.yields }));
  }

  const preview = useMemo(plan, [
    kind,
    finished,
    count,
    subLength,
    allowance,
    wof,
    unit,
    fa,
    fb,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useMemo(
    () => pieceCutItems(pieces.pieces, pieces.patternScale),
    [pieces.pieces, pieces.patternScale],
  );
  const yards = useMemo(
    () => yardage(items, { wof, waste: q.wastePercent / 100, unit }),
    [items, wof, q.wastePercent, unit],
  );
  const fabricLabel = (y: { material: any; customMaterial?: string }) =>
    materialName(pc, y);

  const selected = pieces.selected;
  const lists = niche.doc.rotary;

  return (
    <>
      <Section title={t("quilt.title")}>
        <p className={helpClass}>{t("quilt.help")}</p>
        <div className="flex gap-2">
          <Field label={t("quilt.unit")}>
            <select
              className={inputClass}
              value={unit}
              onChange={(e) =>
                setQ({ unit: e.target.value === "cm" ? "cm" : "in" })
              }
            >
              <option value="in">in</option>
              <option value="cm">cm</option>
            </select>
          </Field>
          <NumField
            label={t("quilt.allowance", { unit })}
            value={mmToUnit(q.allowanceMm, unit)}
            onChange={(v) => setQ({ allowanceMm: unitToMm(v, unit) })}
          />
        </div>
        <div className="flex gap-2">
          <NumField
            label={t("quilt.wof", { unit })}
            value={mmToUnit(q.wofMm, unit)}
            onChange={(v) => setQ({ wofMm: unitToMm(v, unit) })}
          />
          <NumField
            label={t("quilt.waste")}
            value={q.wastePercent}
            allowZero
            onChange={(v) => setQ({ wastePercent: v })}
          />
        </div>
      </Section>

      <Section title={t("quilt.units")}>
        <Field label={t("quilt.unitType")}>
          <select
            className={inputClass}
            value={kind}
            onChange={(e) => setKind(e.target.value as UnitKind)}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`quilt.kind.${k}`)}
              </option>
            ))}
          </select>
        </Field>
        <p className={helpClass}>{t(`quilt.kindHelp.${kind}`)}</p>
        <div className="flex gap-2">
          <NumField
            label={
              kind === "strips"
                ? t("quilt.stripWidth", { unit })
                : t("quilt.finished", { unit })
            }
            value={finished}
            onChange={setFinished}
          />
          <NumField
            label={t("quilt.count")}
            value={count}
            step={1}
            onChange={(v) => setCount(Math.round(v))}
          />
        </div>
        {kind === "strips" && (
          <NumField
            label={t("quilt.subLength", { unit })}
            value={subLength}
            onChange={setSubLength}
          />
        )}
        <div className="flex gap-2">
          <Field label={t("quilt.fabricA")}>
            <input
              className={inputClass}
              value={fabricA}
              placeholder={t("quilt.fabricDefaultA")}
              onChange={(e) => setFabricA(e.target.value)}
            />
          </Field>
          {(kind === "hst" || kind === "qst" || kind === "geese") && (
            <Field label={t("quilt.fabricB")}>
              <input
                className={inputClass}
                value={fabricB}
                placeholder={t("quilt.fabricDefaultB")}
                onChange={(e) => setFabricB(e.target.value)}
              />
            </Field>
          )}
        </div>
        {preview ? (
          <ul className="text-xs flex flex-col gap-0.5">
            {preview.cuts.map((c: QuiltCut, i: number) => (
              <li key={i}>
                {t("quilt.cutLine", {
                  count: c.quantity,
                  name: c.name,
                  size: cutSize(c, unit),
                  fabric: c.fabric,
                })}
              </li>
            ))}
            <li className="font-bold">
              {t("quilt.yields", { count: preview.yields })}
            </li>
          </ul>
        ) : (
          <p className="text-xs text-red-600">{t("quilt.tooLong")}</p>
        )}
        <button
          type="button"
          className={buttonClass}
          onClick={generate}
          disabled={!preview}
        >
          {t("quilt.add")}
        </button>
        {msg && <p className="text-xs font-bold">{msg}</p>}
      </Section>

      <Section title={t("quilt.fussyTitle")}>
        <p className={helpClass}>{t("quilt.fussyHelp")}</p>
        <div className="flex gap-2">
          <NumField
            label={t("quilt.finished", { unit })}
            value={fussy}
            onChange={setFussy}
          />
          <NumField
            label={t("quilt.count")}
            value={fussyCount}
            step={1}
            onChange={(v) => setFussyCount(Math.round(v))}
          />
        </div>
        <button
          type="button"
          className={buttonClass}
          onClick={() =>
            pieces.addPiece(
              fussyWindowPiece({
                finished: unitToPt(fussy, unit),
                allowance,
                existing: pieces.pieces,
                at: tableCentre(),
                quantity: fussyCount,
              }),
            )
          }
        >
          {t("quilt.fussyAdd")}
        </button>
      </Section>

      <Section title={t("quilt.repeatTitle")}>
        <p className={helpClass}>{t("quilt.repeatHelp")}</p>
        {selected ? (
          <div className="flex items-end gap-2">
            <NumField
              label={t("quilt.count")}
              value={repeat}
              step={1}
              onChange={(v) => setRepeat(Math.round(v))}
            />
            <button
              type="button"
              className={buttonClass}
              onClick={() =>
                pieces.updatePiece(selected.id, (p) => cutIdentical(p, repeat))
              }
            >
              {t("quilt.repeatApply", { count: repeat })}
            </button>
          </div>
        ) : (
          <p className={helpClass}>{t("selectPiece")}</p>
        )}
      </Section>

      <Section title={t("quilt.rotaryTitle")}>
        {lists.length === 0 && (
          <p className={helpClass}>{t("quilt.rotaryEmpty")}</p>
        )}
        {lists.map((l) => (
          <div key={l.id} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1">
              <span className="flex-1 text-xs font-bold">{l.title}</span>
              <button
                type="button"
                className={buttonClass}
                onClick={() =>
                  niche.updateDoc((d) => ({
                    ...d,
                    rotary: d.rotary.filter((x) => x.id !== l.id),
                  }))
                }
              >
                {t("delete")}
              </button>
            </div>
            <ol className="text-xs flex flex-col gap-0.5">
              {l.steps.map((s, i) => (
                <li key={i}>
                  <label
                    className={`flex items-start gap-1 ${l.done[i] ? "line-through opacity-60" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={l.done[i] === true}
                      onChange={(e) =>
                        niche.updateDoc((d) => ({
                          ...d,
                          rotary: d.rotary.map((x) =>
                            x.id === l.id
                              ? {
                                  ...x,
                                  done: x.done.map((v, j) =>
                                    j === i ? e.target.checked : v,
                                  ),
                                }
                              : x,
                          ),
                        }))
                      }
                    />
                    <span>
                      {i + 1}. {t(`quilt.step.${s.key}`, s.values)}
                    </span>
                  </label>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </Section>

      <Section title={t("quilt.yardageTitle")}>
        <p className={helpClass}>
          {t("quilt.yardageHelp", { waste: q.wastePercent })}
        </p>
        {yards.length === 0 ? (
          <p className={helpClass}>{t("quilt.yardageEmpty")}</p>
        ) : (
          <table className="text-xs w-full">
            <tbody>
              {yards.map((y) => (
                <tr key={y.key}>
                  <td className="pr-2">{fabricLabel(y)}</td>
                  <td className="text-right tabular-nums">
                    {unit === "in"
                      ? t("quilt.yards", {
                          value: Math.round(y.buy * 1000) / 1000,
                        })
                      : t("quilt.metres", {
                          value: Math.round(y.buy * 10) / 10,
                        })}
                    {y.exceedsWidth && " ⚠"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {yards.some((y) => y.exceedsWidth) && (
          <p className="text-xs text-red-600">{t("quilt.exceeds")}</p>
        )}
      </Section>
    </>
  );
}

function cutSize(c: QuiltCut, unit: LengthUnit): string {
  const f = (pt: number) =>
    unit === "in"
      ? formatInches(ptToUnit(pt, "in"))
      : `${Math.round(ptToUnit(pt, "cm") * 10) / 10} cm`;
  return `${f(c.height)} × ${f(c.width)}`;
}
