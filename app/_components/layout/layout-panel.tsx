"use client";

/**
 * Side-menu panel for fabric layouts: choose the material (LAY-08), see the
 * pre-flight status (LAY-13), open the planner, and project the layout on
 * the table section by section. Layout mode is opt-in: the normal views are
 * untouched until "Project layout" is switched on.
 */
import { useLayout } from "@/_hooks/use-layout";
import { usePiecesT } from "@/_components/pieces/piece-text";
import { napLocked, shrinkageActive } from "@/_lib/layout";
import {
  activeButtonClass,
  buttonClass,
  fmtLen,
  lenUnit,
  materialLabel,
  useLayoutT,
} from "./layout-text";

export default function LayoutPanel() {
  const L = useLayout();
  const t = useLayoutT();
  const pt = usePiecesT();
  const u = lenUnit(L.unitOfMeasure);
  const f = L.fabric;
  const inst = L.layout?.instances.find((i) => i.id === L.selectedInstance);
  const piece = inst ? L.pieceById.get(inst.pieceId) : undefined;
  const open = L.issues.filter((i) => !i.accepted && i.severity !== "info");

  return (
    <menu className="flex flex-col gap-2 p-2 w-80 max-h-[calc(100vh-4rem)] overflow-y-auto items-stretch bg-white dark:bg-black border-b border-r border-gray-200 dark:border-gray-700 text-sm">
      <h2 className="font-bold">{t("title")}</h2>
      {L.materials.length === 0 ? (
        <p className="text-xs">{t("noPieces")}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {L.materials.map((k) => (
              <button
                key={k}
                type="button"
                className={`${buttonClass} ${k === L.activeKey ? activeButtonClass : ""}`}
                onClick={() => L.setActiveMaterial(k)}
              >
                {materialLabel(pt, k)}
              </button>
            ))}
          </div>
          <p className="text-xs">
            {f
              ? t("fabricLine", {
                  name: f.name || t("fabric.unnamed"),
                  width: fmtLen(f.width, u),
                  fold: t(
                    f.fold === "single"
                      ? "fabric.foldSingle"
                      : "fabric.foldLengthwise",
                  ),
                })
              : t("chooseFabric")}
          </p>
          {f && shrinkageActive(f) && (
            <p className="text-xs font-bold text-amber-700">
              {t("shrinkActive", {
                length: f.shrinkLength,
                width: f.shrinkWidth,
              })}
            </p>
          )}
          <button
            type="button"
            className={buttonClass}
            onClick={() => L.setPlannerOpen(true)}
          >
            {t("openPlanner")}
          </button>
          {f && L.stats && (
            <p className="text-xs">
              {t("statsLine", {
                placed: L.stats.placed,
                total: L.stats.total,
                eff: Math.round(L.stats.efficiency * 100),
              })}{" "}
              · {t("usedLength", { length: fmtLen(L.stats.usedLength, u) })}
            </p>
          )}
          {f && (
            <div className="text-xs" role="status">
              <p className="font-bold">
                {L.status === "green"
                  ? `✓ ${t("check.green")}`
                  : L.status === "amber"
                    ? `! ${t("check.amber")}`
                    : `✗ ${t("check.red")}`}
              </p>
              <ul className="list-disc pl-4">
                {open.slice(0, 4).map((i) => (
                  <li key={i.key}>{t(`issue.${i.code}`, i.params)}</li>
                ))}
                {open.length > 4 && (
                  <li>{t("moreIssues", { count: open.length - 4 })}</li>
                )}
              </ul>
            </div>
          )}
          {f && (
            <fieldset className="border border-gray-300 dark:border-gray-600 rounded p-2 flex flex-col gap-1">
              <legend className="text-xs font-bold px-1">
                {t("proj.title")}
              </legend>
              <label className="flex gap-1 items-center">
                <input
                  type="checkbox"
                  checked={L.projecting}
                  onChange={(e) => L.setProjecting(e.target.checked)}
                />
                {t("proj.toggle")}
              </label>
              <p className="text-xs text-gray-500">{t("proj.help")}</p>
              {L.projecting && (
                <>
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={L.placeFabricAtCorner}
                  >
                    {t("proj.corner")}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={L.section <= 0}
                      onClick={() => L.setSection(L.section - 1)}
                    >
                      ‹ {t("proj.prev")}
                    </button>
                    <span className="flex-1 text-center text-xs">
                      {t("proj.section", {
                        n: L.section + 1,
                        total: L.sections,
                      })}
                    </span>
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={L.section >= L.sections - 1}
                      onClick={() => L.setSection(L.section + 1)}
                    >
                      {t("proj.next")} ›
                    </button>
                  </div>
                  {L.sections > 1 && (
                    <p className="text-xs">
                      {t("proj.sectionHelp", {
                        length: fmtLen(L.tableLength, u),
                      })}
                    </p>
                  )}
                  <button
                    type="button"
                    className={`${buttonClass} ${L.tool === "flaw" ? activeButtonClass : ""}`}
                    onClick={() =>
                      L.setTool(L.tool === "flaw" ? "none" : "flaw")
                    }
                  >
                    {t("flaws.tool")}
                  </button>
                  {L.tool === "flaw" && (
                    <p className="text-xs">{t("flaws.toolHelpTable")}</p>
                  )}
                  {inst && piece && (
                    <div className="flex flex-wrap gap-1 items-center">
                      <span className="text-xs font-bold w-full">
                        {piece.name || piece.number}
                      </span>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => {
                          if (!napLocked(piece, f, L.optionsOf(piece.id)))
                            L.updateInstance(inst.id, {
                              flip180: !inst.flip180,
                            });
                        }}
                        disabled={napLocked(piece, f, L.optionsOf(piece.id))}
                      >
                        {t("rotate180")}
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() =>
                          L.updateInstance(inst.id, { locked: !inst.locked })
                        }
                      >
                        {inst.locked ? t("unlock") : t("lock")}
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={L.undo}
                        disabled={!L.canUndo}
                      >
                        {t("undo")}
                      </button>
                    </div>
                  )}
                  <p className="text-xs text-gray-500">{t("proj.dragHelp")}</p>
                </>
              )}
            </fieldset>
          )}
          {L.storageError && (
            <p className="text-xs font-bold text-red-600">
              {t("storageError")}
            </p>
          )}
        </>
      )}
    </menu>
  );
}
