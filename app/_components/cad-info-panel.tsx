import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import { CadDrawing, DXF_UNIT_CHOICES } from "@/_lib/cad";

/**
 * Small info panel for an imported CAD file: the units that were used and
 * where they came from, the piece list, and anything the importer skipped.
 */
export default function CadInfoPanel({
  drawing,
  fileName,
  onUnitsChange,
  className = "",
}: {
  drawing: CadDrawing;
  fileName: string;
  /** mm per drawing unit. For HPGL that's 1 / (plotter units per mm). */
  onUnitsChange: (mmPerUnit: number) => void;
  className?: string;
}) {
  const t = useTranslations("CadMenu");
  const [open, setOpen] = useState(false);
  const isHpgl = drawing.format === "hpgl";
  const [unitsPerMm, setUnitsPerMm] = useState(
    String(Math.round((1 / drawing.units.mmPerUnit) * 1000) / 1000),
  );
  const parsedUnitsPerMm = Number(unitsPerMm);

  return (
    <div
      className={`pointer-events-auto text-sm bg-white dark:bg-black text-black dark:text-white border border-gray-400 dark:border-gray-600 rounded shadow ${className}`}
    >
      <button
        type="button"
        className="w-full text-left px-3 py-1.5 font-semibold"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t("title")}
        <span className="font-normal opacity-70">
          {" "}
          · {t(`format.${drawing.format}`)}
          {drawing.pieces.length > 0 &&
            ` · ${t("pieceCount", { count: drawing.pieces.length })}`}
        </span>
      </button>
      {open && (
        <div className="px-3 pb-3 max-w-xs max-h-[60vh] overflow-y-auto flex flex-col gap-2">
          <div className="break-all opacity-70">{fileName}</div>
          <div>
            <div>
              {t("unitsUsed", {
                units: isHpgl
                  ? t("hpglUnits", {
                      value:
                        Math.round((1 / drawing.units.mmPerUnit) * 1000) / 1000,
                    })
                  : unitName(drawing.units.mmPerUnit, t),
              })}
            </div>
            <div className="opacity-70">
              {t(`source.${drawing.units.source}`)}
            </div>
          </div>
          {isHpgl ? (
            <label className="flex items-center gap-2">
              {t("plotterUnitsPerMm")}
              <input
                className="w-20 px-1 border border-gray-400 bg-transparent"
                type="number"
                min="0"
                step="any"
                value={unitsPerMm}
                onChange={(e) => setUnitsPerMm(e.target.value)}
              />
              <Button
                style={ButtonStyle.OUTLINE}
                className="!py-0.5 !px-2"
                onClick={() =>
                  parsedUnitsPerMm > 0 && onUnitsChange(1 / parsedUnitsPerMm)
                }
              >
                {t("apply")}
              </Button>
            </label>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              {t("changeUnits")}
              {DXF_UNIT_CHOICES.map((u) => (
                <Button
                  key={u.id}
                  className="!py-0.5 !px-2"
                  style={
                    u.mmPerUnit === drawing.units.mmPerUnit
                      ? ButtonStyle.FILLED
                      : ButtonStyle.OUTLINE
                  }
                  onClick={() => onUnitsChange(u.mmPerUnit)}
                >
                  {t(`unit.${u.id}`)}
                </Button>
              ))}
            </div>
          )}
          <div className="opacity-70">
            {t("size", {
              width: Math.round(drawing.widthMm),
              height: Math.round(drawing.heightMm),
            })}
          </div>
          {Object.entries(drawing.annotations).length > 0 && (
            <div className="opacity-70">
              {Object.entries(drawing.annotations)
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ")}
            </div>
          )}
          {drawing.pieces.length > 0 && (
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th className="pr-2">{t("pieceName")}</th>
                  <th className="pr-2">{t("pieceSize")}</th>
                  <th>{t("pieceQuantity")}</th>
                </tr>
              </thead>
              <tbody>
                {drawing.pieces.map((p, i) => (
                  <tr key={`${p.blockName}-${i}`}>
                    <td className="pr-2">{p.name}</td>
                    <td className="pr-2">{p.size ?? ""}</td>
                    <td>{p.quantity ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {drawing.warnings.length > 0 && (
            <ul className="list-disc pl-4 opacity-70">
              {drawing.warnings.map((w, i) => (
                <li key={i}>
                  {t(`warning.${w.key}` as "warning.entitySkipped", w.values)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function unitName(
  mmPerUnit: number,
  t: ReturnType<typeof useTranslations>,
): string {
  const known = DXF_UNIT_CHOICES.find((u) => u.mmPerUnit === mmPerUnit);
  return known ? t(`unit.${known.id}`) : t("customUnit", { mm: mmPerUnit });
}
