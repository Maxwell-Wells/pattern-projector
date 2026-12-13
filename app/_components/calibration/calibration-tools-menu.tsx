import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { IconButton } from "@/_components/buttons/icon-button";
import Tooltip from "@/_components/tooltip/tooltip";
import { visible } from "@/_components/theme/css-functions";
import useOnClickOutside from "@/_hooks/use-on-click-outside";
import StraightenIcon from "@/_icons/straighten-icon";
import { CalibrationTools } from "@/_hooks/use-calibration-tools";
import { getThicknessCorrection } from "@/_lib/calibration-corrections";
import { VerificationStatus } from "./profiles-modal";

/** Header dropdown with the calibration tools. */
export default function CalibrationToolsMenu({
  tools,
  isCalibrating,
}: {
  tools: CalibrationTools;
  isCalibrating: boolean;
}) {
  const t = useTranslations("CalibrationTools");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOnClickOutside(ref, () => setOpen(false));
  const { active } = tools;
  const thickness = getThicknessCorrection(tools.thickness, { x: 0, y: 0 });

  const item = (label: string, onClick: () => void, disabled = false) => (
    <button
      key={label}
      type="button"
      role="menuitem"
      disabled={disabled}
      className="block w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50 rounded-md"
      onClick={() => {
        setOpen(false);
        onClick();
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="relative inline-block" ref={ref}>
      <Tooltip description={t("menu")} disabled={open}>
        <IconButton
          onClick={() => setOpen(!open)}
          active={thickness.active}
          aria-haspopup="menu"
          aria-expanded={open}
        >
          <StraightenIcon ariaLabel={t("menu")} />
        </IconButton>
      </Tooltip>
      <div
        className={`absolute mt-2 w-80 bg-white dark:bg-gray-800 rounded-md shadow-lg z-20 ${visible(open)}`}
        role="menu"
      >
        {active && (
          <div className="px-4 py-2 text-sm border-b dark:border-gray-600 dark:text-gray-200">
            <div className="font-semibold">
              {t("profileLabel", { name: active.name })}
            </div>
            <div className="text-xs">
              <VerificationStatus profile={active} />
            </div>
          </div>
        )}
        {isCalibrating && item(t("profiles"), () => tools.open("profiles"))}
        {isCalibrating && item(t("wizard"), () => tools.open("wizard"))}
        {isCalibrating && item(t("verify"), () => tools.open("verify"))}
        {isCalibrating && item(t("referenceMarks"), () => tools.open("marks"))}
        {item(
          tools.referenceMarks.length
            ? t("driftCheck")
            : t("driftCheckNoMarks"),
          () => tools.open("drift"),
        )}
        {item(t("thickness"), () => tools.open("thickness"))}
        {thickness.active &&
          item(t("thicknessTurnOff"), () =>
            tools.setThickness({ ...tools.thickness, enabled: false }),
          )}
      </div>
    </div>
  );
}
