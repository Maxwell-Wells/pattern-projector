"use client";

/**
 * Fabric profile editor (FAB-01, FAB-02 list, FAB-04, FAB-05, LAY-07).
 * Edits a draft and saves on every change (the library is small).
 */
import { ReactNode } from "react";
import { useLayout } from "@/_hooks/use-layout";
import { FabricProfile, newFabricProfile } from "@/_lib/layout";
import {
  LayoutT,
  buttonClass,
  fmtLen,
  fromUnit,
  inputClass,
  labelClass,
  lenUnit,
  materialLabel,
  toUnit,
} from "./layout-text";
import { usePiecesT } from "@/_components/pieces/piece-text";

function F({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={labelClass}>
      {label}
      {children}
    </label>
  );
}

export default function FabricEditor({ t }: { t: LayoutT }) {
  const L = useLayout();
  const pt = usePiecesT();
  const u = lenUnit(L.unitOfMeasure);
  const f = L.fabric;
  const key = L.activeKey;

  const set = (patch: Partial<FabricProfile>) => {
    if (f) L.saveFabric({ ...f, ...patch });
  };
  const len = (v: number) => Number(toUnit(v, u).toFixed(2));
  const numIn = (
    value: number,
    onChange: (v: number) => void,
    step = 0.1,
    min = 0,
  ) => (
    <input
      type="number"
      className={inputClass}
      value={value}
      step={step}
      min={min}
      onChange={(e) => {
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) onChange(v);
      }}
    />
  );

  function createFabric() {
    if (!key) return;
    const n = newFabricProfile({
      name: `${materialLabel(pt, key)} ${L.fabrics.length + 1}`,
      width: u === "cm" ? fromUnit(150, "cm") : fromUnit(58, "in"),
    });
    L.saveFabric(n);
    L.assignFabric(key, n.id);
  }

  return (
    <div className="flex flex-col gap-2">
      <F
        label={t("fabric.assign", {
          material: key ? materialLabel(pt, key) : "",
        })}
      >
        <div className="flex gap-1">
          <select
            className={inputClass}
            value={f?.id ?? ""}
            onChange={(e) => key && L.assignFabric(key, e.target.value || null)}
          >
            <option value="">{t("fabric.none")}</option>
            {L.fabrics.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name || t("fabric.unnamed")} · {fmtLen(x.width, u)}
              </option>
            ))}
          </select>
          <button type="button" className={buttonClass} onClick={createFabric}>
            {t("fabric.new")}
          </button>
        </div>
      </F>
      {f && (
        <>
          <F label={t("fabric.name")}>
            <input
              className={inputClass}
              value={f.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </F>
          <div className="flex gap-2">
            <F label={t("fabric.width", { unit: u })}>
              {numIn(
                len(f.width),
                (v) => v > 0 && set({ width: fromUnit(v, u) }),
              )}
            </F>
            <F label={t("fabric.length", { unit: u })}>
              {numIn(len(f.length), (v) => set({ length: fromUnit(v, u) }))}
            </F>
          </div>
          <p className="text-xs text-gray-500">{t("fabric.widthHelp")}</p>
          <div className="flex gap-2">
            <F label={t("fabric.fold")}>
              <select
                className={inputClass}
                value={f.fold}
                onChange={(e) =>
                  set({ fold: e.target.value as FabricProfile["fold"] })
                }
              >
                <option value="lengthwise">{t("fabric.foldLengthwise")}</option>
                <option value="single">{t("fabric.foldSingle")}</option>
              </select>
            </F>
            <F label={t("fabric.nap")}>
              <select
                className={inputClass}
                value={
                  f.nap === "none"
                    ? "none"
                    : f.napDirection === 1
                      ? "right"
                      : "left"
                }
                onChange={(e) =>
                  set(
                    e.target.value === "none"
                      ? { nap: "none" }
                      : {
                          nap: "oneWay",
                          napDirection: e.target.value === "right" ? 1 : -1,
                        },
                  )
                }
              >
                <option value="none">{t("fabric.napNone")}</option>
                <option value="right">{t("napRight")}</option>
                <option value="left">{t("napLeft")}</option>
              </select>
            </F>
          </div>
          <div className="flex gap-2">
            <F label={t("fabric.repeatH", { unit: u })}>
              {numIn(len(f.repeatH), (v) => set({ repeatH: fromUnit(v, u) }))}
            </F>
            <F label={t("fabric.repeatV", { unit: u })}>
              {numIn(len(f.repeatV), (v) => set({ repeatV: fromUnit(v, u) }))}
            </F>
            <F label={t("fabric.repeatType")}>
              <select
                className={inputClass}
                value={f.repeatType}
                onChange={(e) =>
                  set({
                    repeatType: e.target.value as FabricProfile["repeatType"],
                  })
                }
              >
                <option value="straight">{t("fabric.straight")}</option>
                <option value="halfDrop">{t("fabric.halfDrop")}</option>
              </select>
            </F>
          </div>
          <div className="flex gap-2">
            <F label={t("fabric.stretch")}>
              <select
                className={inputClass}
                value={f.stretchDirection}
                onChange={(e) =>
                  set({
                    stretchDirection: e.target
                      .value as FabricProfile["stretchDirection"],
                  })
                }
              >
                {(["none", "width", "length", "both"] as const).map((x) => (
                  <option key={x} value={x}>
                    {t(`fabric.stretchDir.${x}`)}
                  </option>
                ))}
              </select>
            </F>
            <F label={t("fabric.stretchPercent")}>
              {numIn(f.stretchPercent, (v) => set({ stretchPercent: v }), 1)}
            </F>
          </div>
          <div className="flex gap-2">
            <F label={t("fabric.rightSide")}>
              <select
                className={inputClass}
                value={f.rightSide}
                onChange={(e) =>
                  set({ rightSide: e.target.value as "up" | "down" })
                }
              >
                <option value="up">{t("fabric.rightUp")}</option>
                <option value="down">{t("fabric.rightDown")}</option>
              </select>
            </F>
            <F label={t("fabric.rightSideNotes")}>
              <input
                className={inputClass}
                value={f.rightSideNotes}
                onChange={(e) => set({ rightSideNotes: e.target.value })}
              />
            </F>
          </div>
          <fieldset className="border border-amber-500 rounded p-1.5 flex flex-col gap-1">
            <legend className="text-xs font-bold px-1">
              {t("fabric.shrinkage")}
            </legend>
            <div className="flex gap-2">
              <F label={t("fabric.shrinkLength")}>
                {numIn(
                  f.shrinkLength,
                  (v) => set({ shrinkLength: Math.min(49, v) }),
                  0.5,
                )}
              </F>
              <F label={t("fabric.shrinkWidth")}>
                {numIn(
                  f.shrinkWidth,
                  (v) => set({ shrinkWidth: Math.min(49, v) }),
                  0.5,
                )}
              </F>
            </div>
            <label className="flex gap-1 items-start text-xs">
              <input
                type="checkbox"
                checked={f.compensateShrinkage}
                onChange={(e) => set({ compensateShrinkage: e.target.checked })}
              />
              {t("fabric.compensate")}
            </label>
          </fieldset>
          <fieldset className="border border-gray-400 rounded p-1.5 flex flex-col gap-1">
            <legend className="text-xs font-bold px-1">
              {t("fabric.skew")}
            </legend>
            <F label={t("fabric.skewDeg")}>
              {numIn(
                f.skewDeg,
                (v) => set({ skewDeg: Math.max(-45, Math.min(45, v)) }),
                0.5,
                -45,
              )}
            </F>
            <label className="flex gap-1 items-start text-xs">
              <input
                type="radio"
                checked={!f.followPrint}
                onChange={() => set({ followPrint: false })}
              />
              {t("fabric.followGrain")}
            </label>
            <label className="flex gap-1 items-start text-xs">
              <input
                type="radio"
                checked={f.followPrint}
                onChange={() => set({ followPrint: true })}
              />
              {t("fabric.followPrint")}
            </label>
          </fieldset>
          <div className="flex gap-2">
            <F label={t("fabric.border")}>
              <select
                className={inputClass}
                value={f.border.edge}
                onChange={(e) =>
                  set({
                    border: {
                      ...f.border,
                      edge: e.target.value as FabricProfile["border"]["edge"],
                    },
                  })
                }
              >
                <option value="none">{t("fabric.borderNone")}</option>
                {f.fold === "single" && (
                  <option value="near">{t("fabric.borderNear")}</option>
                )}
                <option value="far">{t("fabric.borderFar")}</option>
              </select>
            </F>
            <F label={t("fabric.borderInset", { unit: u })}>
              {numIn(len(f.border.inset), (v) =>
                set({ border: { ...f.border, inset: fromUnit(v, u) } }),
              )}
            </F>
          </div>
          <F label={t("fabric.notes")}>
            <textarea
              className={inputClass}
              rows={2}
              value={f.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </F>
          <div>
            <h4 className="text-xs font-bold">
              {t("flaws.title", { count: f.flaws.length })}
            </h4>
            <p className="text-xs text-gray-500">{t("flaws.help")}</p>
            <ul className="flex flex-col gap-1 mt-1">
              {f.flaws.map((fl, i) => (
                <li key={fl.id} className="flex gap-1 items-center text-xs">
                  <span className="w-5">{i + 1}.</span>
                  <select
                    className={inputClass}
                    value={fl.severity}
                    onChange={(e) =>
                      set({
                        flaws: f.flaws.map((x) =>
                          x.id === fl.id
                            ? {
                                ...x,
                                severity: e.target.value as typeof fl.severity,
                              }
                            : x,
                        ),
                      })
                    }
                  >
                    <option value="avoid">{t("flaws.avoid")}</option>
                    <option value="hiddenOk">{t("flaws.hiddenOk")}</option>
                  </select>
                  <input
                    className={inputClass}
                    placeholder={t("flaws.note")}
                    value={fl.note}
                    onChange={(e) =>
                      set({
                        flaws: f.flaws.map((x) =>
                          x.id === fl.id ? { ...x, note: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <input
                    type="number"
                    className={`${inputClass} !w-16`}
                    title={t("flaws.radius", { unit: u })}
                    value={len(fl.radius)}
                    step={0.5}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (v > 0)
                        set({
                          flaws: f.flaws.map((x) =>
                            x.id === fl.id
                              ? { ...x, radius: fromUnit(v, u) }
                              : x,
                          ),
                        });
                    }}
                  />
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => L.removeFlaw(fl.id)}
                    aria-label={t("remove")}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className={`${buttonClass} text-red-700`}
            onClick={() => {
              if (window.confirm(t("fabric.deleteConfirm", { name: f.name }))) {
                if (key) L.assignFabric(key, null);
                L.deleteFabric(f.id);
              }
            }}
          >
            {t("fabric.delete")}
          </button>
        </>
      )}
    </div>
  );
}
