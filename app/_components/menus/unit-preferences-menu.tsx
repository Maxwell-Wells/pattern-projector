import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { IconButton } from "@/_components/buttons/icon-button";
import Tooltip from "@/_components/tooltip/tooltip";
import { visible } from "@/_components/theme/css-functions";
import useOnClickOutside from "@/_hooks/use-on-click-outside";
import StraightenIcon from "@/_icons/straighten-icon";
import {
  formatInches,
  ImperialPrecision,
  IMPERIAL_PRECISIONS,
  MetricUnit,
  METRIC_UNITS,
  UnitPreferences,
} from "@/_lib/measure-units";

const selectClasses =
  "w-full py-1.5 px-2 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-4 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white dark:focus:ring-blue-800";

/**
 * Header button and dropdown panel for unit display preferences (LRN-05):
 * imperial fractions (1/8, 1/16, 1/32) or decimals, and metric cm or mm.
 */
export default function UnitPreferencesMenu({
  unitPreferences,
  setUnitPreferences,
}: {
  unitPreferences: UnitPreferences;
  setUnitPreferences: (prefs: UnitPreferences) => void;
}) {
  const t = useTranslations("UnitPreferences");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  useOnClickOutside(containerRef, () => setOpen(false));

  const example = 1.375;

  function precisionLabel(p: ImperialPrecision) {
    return p === "decimal"
      ? t("decimal", { example: formatInches(example, p) })
      : t("fraction", {
          denominator: p,
          example: formatInches(example + 1 / 32, p),
        });
  }

  return (
    <div className="relative inline-block" ref={containerRef}>
      <Tooltip description={t("title")} disabled={open}>
        <IconButton
          onClick={() => setOpen(!open)}
          active={open}
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          <StraightenIcon ariaLabel={t("title")} />
        </IconButton>
      </Tooltip>
      <div
        role="dialog"
        aria-label={t("title")}
        className={`absolute mt-2 w-60 p-3 flex flex-col gap-3 bg-white dark:bg-black dark:text-white border border-gray-300 dark:border-gray-600 rounded-md shadow-lg ${visible(open)}`}
      >
        <span className="font-medium">{t("title")}</span>
        <label className="flex flex-col gap-1 text-sm">
          {t("imperial")}
          <select
            className={selectClasses}
            value={unitPreferences.imperialPrecision}
            onChange={(e) =>
              setUnitPreferences({
                ...unitPreferences,
                imperialPrecision: e.target.value as ImperialPrecision,
              })
            }
          >
            {IMPERIAL_PRECISIONS.map((p) => (
              <option key={p} value={p}>
                {precisionLabel(p)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("metric")}
          <select
            className={selectClasses}
            value={unitPreferences.metricUnit}
            onChange={(e) =>
              setUnitPreferences({
                ...unitPreferences,
                metricUnit: e.target.value as MetricUnit,
              })
            }
          >
            {METRIC_UNITS.map((u) => (
              <option key={u} value={u}>
                {t(u)}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-gray-600 dark:text-gray-300">
          {t("inputHelp")}
        </p>
      </div>
    </div>
  );
}
