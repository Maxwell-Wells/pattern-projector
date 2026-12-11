import { useTranslations } from "next-intl";
import { IconButton } from "@/_components/buttons/icon-button";
import RotateToHorizontalIcon from "@/_icons/rotate-to-horizontal";
import { visible } from "@/_components/theme/css-functions";
import Tooltip from "@/_components/tooltip/tooltip";
import KeyboardArrowRightIcon from "@/_icons/keyboard-arrow-right";
import DeleteIcon from "@/_icons/delete-icon";
import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import { transformLine } from "@/_lib/geometry";
import { Line } from "@/_lib/interfaces/line";
import { Dispatch, SetStateAction, useState } from "react";
import RotateToAngleIcon from "@/_icons/rotate-to-angle-icon";
import BiasIcon from "@/_icons/bias-icon";
import { lineAngle, lineAtAngle } from "@/_lib/measure-geometry";
import { Point } from "@/_lib/point";
import FlipHorizontalIcon from "@/_icons/flip-horizontal-icon";
import KeyboardArrowLeftIcon from "@/_icons/keyboard-arrow-left";
import ShiftIcon from "@/_icons/shift-icon";
import { subtract } from "@/_lib/point";
import { MenuStates, sideMenuOpen } from "@/_lib/menu-states";

export default function LineMenu({
  selectedLine,
  setSelectedLine,
  lines,
  setLines,
  handleDeleteLine,
  gridCenter,
  setMeasuring,
  menusHidden,
  menuStates,
  reference = null,
  onBiasFromLine = () => {},
}: {
  selectedLine: number;
  setSelectedLine: Dispatch<SetStateAction<number>>;
  lines: Line[];
  setLines: Dispatch<SetStateAction<Line[]>>;
  handleDeleteLine: () => void;
  gridCenter: Point;
  setMeasuring: Dispatch<SetStateAction<boolean>>;
  menusHidden: boolean;
  menuStates: MenuStates;
  /** Table-space reference line (grainline or selvage), if set. */
  reference?: Line | null;
  /** Sets the reference to this (mat-space) line and shows bias guides. */
  onBiasFromLine?: (matLine: Line) => void;
}) {
  const [angleInput, setAngleInput] = useState("45");
  const angleValue = Number(angleInput.trim().replace(",", "."));
  const angleValid = angleInput.trim() !== "" && Number.isFinite(angleValue);
  const t = useTranslations("MeasureCanvas");
  const transformer = useTransformerContext();
  const transform = useTransformContext();

  const selected = selectedLine >= 0 ? lines[selectedLine] : undefined;
  const matLine = selectedLine >= 0 ? getMatLine(selectedLine) : undefined;

  function getMatLine(i: number): Line {
    return transformLine(lines[i], transform);
  }

  function Action({
    description,
    Icon,
    onClick,
  }: {
    description: string;
    Icon: (props: { ariaLabel: string }) => JSX.Element;
    onClick: () => void;
  }) {
    return (
      <Tooltip description={description}>
        <IconButton
          border={true}
          onClick={() => {
            onClick();
            setMeasuring(false);
          }}
        >
          <Icon ariaLabel={description} />
        </IconButton>
      </Tooltip>
    );
  }

  // Rotates (and centres) the pattern so the selected line is at the typed
  // angle, counter-clockwise from the reference line, or from the
  // horizontal when no reference is set.
  function rotateToAngle(line: Line) {
    const referenceAngle = reference ? lineAngle(reference) : 0;
    transformer.align(
      line,
      lineAtAngle(gridCenter, referenceAngle, angleValue),
    );
  }

  const grainLine: Line = [
    gridCenter,
    { x: gridCenter.x + 1, y: gridCenter.y },
  ];

  return (
    // center menu items horizontally
    <menu
      className={`absolute justify-center items-center ${sideMenuOpen(menuStates) ? "left-80" : "left-16"} top-16 flex gap-2 p-2 ${visible(selectedLine >= 0 && !menusHidden)}`}
    >
      <div className="flex flex-col items-center">
        <span>{lines.length}</span>
        <span>{lines.length === 1 ? t("line") : t("lines")}</span>
      </div>
      <Action
        description={t("deleteLine")}
        Icon={DeleteIcon}
        onClick={handleDeleteLine}
      />
      <Action
        description={t("rotateToHorizontal")}
        Icon={RotateToHorizontalIcon}
        onClick={() => {
          if (matLine) {
            transformer.align(matLine, grainLine);
          }
        }}
      />
      <div
        className="flex items-center gap-1"
        onKeyDown={(e) => {
          // Keep typed digits away from the global shortcuts.
          e.stopPropagation();
          if (e.key === "Enter" && matLine && angleValid) {
            rotateToAngle(matLine);
          }
        }}
      >
        <label className="relative">
          <span className="sr-only">{t("angle")}</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label={t("angle")}
            aria-invalid={!angleValid}
            className={`w-16 p-2 pr-5 text-right bg-gray-50 border ${angleValid ? "border-gray-300 dark:border-gray-600" : "border-red-600 border-2"} text-gray-900 text-sm rounded-lg focus:ring-4 focus:outline-none focus:ring-blue-300 dark:bg-black dark:text-white`}
            value={angleInput}
            onChange={(e) =>
              setAngleInput(e.target.value.replace(/[^\d.,\-]/g, ""))
            }
          />
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-sm pointer-events-none">
            °
          </span>
        </label>
        <Tooltip
          description={
            reference ? t("rotateToAngleReference") : t("rotateToAngle")
          }
        >
          <IconButton
            border={true}
            disabled={!angleValid}
            onClick={() => {
              if (matLine) {
                rotateToAngle(matLine);
              }
              setMeasuring(false);
            }}
          >
            <RotateToAngleIcon ariaLabel={t("rotateToAngle")} />
          </IconButton>
        </Tooltip>
      </div>
      <Action
        description={t("biasGuides")}
        Icon={BiasIcon}
        onClick={() => {
          if (matLine) {
            onBiasFromLine(matLine);
          }
        }}
      />
      <Action
        description={t("rotateAndCenterPrevious")}
        Icon={KeyboardArrowLeftIcon}
        onClick={() => {
          if (lines.length > 0) {
            const previous =
              selectedLine <= 0 ? lines.length - 1 : selectedLine - 1;
            setSelectedLine(previous);
            transformer.align(getMatLine(previous), grainLine);
          }
        }}
      />
      <Action
        description={t("rotateAndCenterNext")}
        Icon={KeyboardArrowRightIcon}
        onClick={() => {
          if (lines.length > 0) {
            const next =
              selectedLine + 1 >= lines.length ? 0 : selectedLine + 1;
            setSelectedLine(next);
            transformer.align(getMatLine(next), grainLine);
          }
        }}
      />
      <Action
        description={t("flipAlong")}
        Icon={FlipHorizontalIcon}
        onClick={() => {
          if (matLine) {
            transformer.flipAlong(matLine);
          }
        }}
      />
      <Action
        description={t("translate")}
        Icon={ShiftIcon}
        onClick={() => {
          if (matLine) {
            transformer.translate(subtract(matLine[1], matLine[0]));
            if (selected) {
              const newLines = lines.slice();
              newLines[selectedLine] = [selected[1], selected[0]];
              setLines(newLines);
            }
          }
        }}
      />
    </menu>
  );
}
