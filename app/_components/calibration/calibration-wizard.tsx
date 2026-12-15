import { useTranslations } from "next-intl";
import { ChangeEvent, useCallback, useState } from "react";
import { FullScreenHandle } from "react-full-screen";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import ModalFigure from "@/_components/modal/modal-figure";
import { toggleFullScreen } from "@/_lib/full-screen";
import { Point } from "@/_lib/point";
import { CM, IN } from "@/_lib/unit";
import {
  drawFocusTarget,
  drawKeystoneRectangle,
  drawOrientationCheck,
  testSquareLabel,
} from "@/_lib/calibration-patterns";
import {
  CALIBRATION_GUIDE_STEPS,
  CalibrationGuideStep,
  needsAnswer,
} from "@/_lib/calibration-guide";
import { WIZARD_STORAGE_KEY } from "@/_hooks/use-calibration-tools";
import ProjectionCanvas from "./projection-canvas";
import DockedCard from "./docked-card";
import TestSquare from "./test-square";

const STEPS = CALIBRATION_GUIDE_STEPS;
type Step = CalibrationGuideStep;

/**
 * Guided calibration (CAL-01). Only shown while calibrating; it is a docked,
 * non-modal card so the projected patterns stay visible on the table.
 */
export default function CalibrationWizard({
  fullScreenHandle,
  widthInput,
  heightInput,
  handleWidthChange,
  handleHeightChange,
  unitOfMeasure,
  setUnitOfMeasure,
  points,
  width,
  height,
  strokeColor,
  fillColor,
  invalidCalibration,
  onVerified,
  onFinish,
}: {
  fullScreenHandle: FullScreenHandle;
  widthInput: string;
  heightInput: string;
  handleWidthChange: (e: ChangeEvent<HTMLInputElement>) => void;
  handleHeightChange: (e: ChangeEvent<HTMLInputElement>) => void;
  unitOfMeasure: string;
  setUnitOfMeasure: (u: string) => void;
  points: Point[];
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string;
  invalidCalibration: boolean;
  onVerified: () => void;
  onFinish: (result: "done" | "skipped") => void;
}) {
  const t = useTranslations("Wizard");
  const c = useTranslations("CalibrationTools");
  const tr = useTranslations("Troubleshooting");
  const v = useTranslations("VerifyPrompt");
  const [index, setIndex] = useState(0);
  const [keystoneNo, setKeystoneNo] = useState(false);
  const [verifyFailed, setVerifyFailed] = useState(false);
  const [orientationNo, setOrientationNo] = useState(false);
  const [askSkip, setAskSkip] = useState(false);
  const step: Step = STEPS[index];

  const drawFocus = useCallback(
    (ctx: CanvasRenderingContext2D) => drawFocusTarget(ctx, strokeColor),
    [strokeColor],
  );
  const orientationText = t("orientation.projected");
  const orientationTop = t("orientation.projectedTop");
  const orientationRight = t("orientation.projectedRight");
  const drawOrientation = useCallback(
    (ctx: CanvasRenderingContext2D) =>
      drawOrientationCheck(ctx, strokeColor, {
        text: orientationText,
        top: orientationTop,
        right: orientationRight,
      }),
    [strokeColor, orientationText, orientationTop, orientationRight],
  );
  const drawKeystone = useCallback(
    (ctx: CanvasRenderingContext2D) => drawKeystoneRectangle(ctx, strokeColor),
    [strokeColor],
  );

  function go(s: Step) {
    setIndex(STEPS.indexOf(s));
    setVerifyFailed(false);
    setKeystoneNo(false);
    setOrientationNo(false);
  }

  // On the very first visit, "Skip guide" first asks whether she has done
  // this before, so a newcomer doesn't skip calibration by accident.
  function skip() {
    let firstTime = false;
    try {
      firstTime = localStorage.getItem(WIZARD_STORAGE_KEY) === null;
    } catch (e) {}
    if (firstTime) {
      setAskSkip(true);
    } else {
      onFinish("skipped");
    }
  }

  const nav = (
    <>
      <Button onClick={skip} className="mr-auto">
        {c("skip")}
      </Button>
      {index > 0 && (
        <Button onClick={() => go(STEPS[index - 1])}>{c("back")}</Button>
      )}
      {!needsAnswer(step) && (
        <Button style={ButtonStyle.FILLED} onClick={() => go(STEPS[index + 1])}>
          {c("next")}
        </Button>
      )}
    </>
  );

  const title = (
    <span>
      <span className="text-gray-500 font-normal mr-2">
        {t("stepOf", { step: index + 1, count: STEPS.length })}
      </span>
      {t(`${step}.title`)}
    </span>
  );

  let body = null;
  let actions = nav;
  let projection = null;
  const fieldClass =
    "w-24 p-1.5 bg-gray-50 border border-gray-300 text-gray-900 rounded-lg text-right dark:bg-black dark:border-gray-600 dark:text-white";

  switch (step) {
    case "mount":
      body = (
        <>
          <p>{t("mount.text")}</p>
          <ul className="list-disc ml-5 mt-2 flex flex-col gap-1">
            <li>{t("mount.tip1")}</li>
            <li>{t("mount.tip2")}</li>
            <li>{t("mount.tip3")}</li>
          </ul>
        </>
      );
      break;
    case "connect":
      body = (
        <>
          <p>{t("connect.text")}</p>
          <ul className="list-disc ml-5 mt-2 flex flex-col gap-1">
            <li>{t("connect.extend")}</li>
            <li>{t("connect.mirror")}</li>
            <li>{t("connect.scaling")}</li>
            <li>{t("connect.fullscreen")}</li>
          </ul>
          <div className="mt-2">
            {fullScreenHandle.active ? (
              <span className="text-green-700">
                ✓ {t("connect.isFullscreen")}
              </span>
            ) : (
              <Button onClick={() => toggleFullScreen(fullScreenHandle)}>
                {t("connect.fullscreenButton")}
              </Button>
            )}
          </div>
        </>
      );
      break;
    case "focus":
      projection = (
        <ProjectionCanvas
          draw={drawFocus}
          background={fillColor}
          className="z-[150]"
        />
      );
      body = <p>{t("focus.text")}</p>;
      break;
    case "orientation":
      projection = (
        <ProjectionCanvas
          draw={drawOrientation}
          background={fillColor}
          className="z-[150]"
        />
      );
      body = (
        <>
          <p>{t("orientation.text")}</p>
          <p className="font-semibold mt-2">{t("orientation.question")}</p>
          {orientationNo && (
            <div className="mt-2 rounded border-2 border-amber-500 p-2">
              <p>{t("orientation.noHelp")}</p>
              <p className="mt-1">{t("orientation.noHelpApp")}</p>
            </div>
          )}
        </>
      );
      actions = (
        <>
          {nav}
          <Button onClick={() => setOrientationNo(true)}>
            {t("orientation.no")}
          </Button>
          <Button style={ButtonStyle.FILLED} onClick={() => go("keystone")}>
            {t("orientation.yes")}
          </Button>
        </>
      );
      break;
    case "keystone":
      projection = (
        <ProjectionCanvas
          draw={drawKeystone}
          background={fillColor}
          className="z-[150]"
        />
      );
      body = (
        <>
          <p>{t("keystone.text")}</p>
          {keystoneNo && (
            <p className="mt-2 text-amber-800">{t("keystone.noHelp")}</p>
          )}
          <div className="flex gap-2 mt-2">
            <Button onClick={() => setKeystoneNo(true)}>
              {t("keystone.no")}
            </Button>
            <Button onClick={() => go("size")}>{t("keystone.yes")}</Button>
          </div>
        </>
      );
      break;
    case "size":
      body = (
        <>
          <p>{t("size.text")}</p>
          <div className="flex flex-wrap gap-3 items-center mt-2">
            <label className="flex items-center gap-2">
              {t("size.width")}
              <input
                className={fieldClass}
                type="number"
                min="0"
                value={widthInput}
                onChange={handleWidthChange}
              />
            </label>
            <label className="flex items-center gap-2">
              {t("size.height")}
              <input
                className={fieldClass}
                type="number"
                min="0"
                value={heightInput}
                onChange={handleHeightChange}
              />
            </label>
            <label className="flex items-center gap-2">
              {t("size.unit")}
              <select
                className="p-1.5 border border-gray-300 rounded-lg bg-gray-50 dark:bg-black"
                value={unitOfMeasure}
                onChange={(e) => setUnitOfMeasure(e.target.value)}
              >
                <option value={IN}>in</option>
                <option value={CM}>cm</option>
              </select>
            </label>
          </div>
          <div className="mt-3 rounded border-2 border-amber-500 p-2">
            <p className="font-semibold">⚠ {tr("offByOne.title")}</p>
            <p>{tr("offByOne.description")}</p>
          </div>
        </>
      );
      break;
    case "drag":
      body = (
        <>
          <p>{t("drag.text")}</p>
          {invalidCalibration && (
            <p className="text-red-700 mt-2">{t("drag.invalid")}</p>
          )}
        </>
      );
      break;
    case "verify": {
      const size = testSquareLabel(unitOfMeasure);
      if (!verifyFailed) {
        projection = (
          <TestSquare
            points={points}
            width={width}
            height={height}
            unitOfMeasure={unitOfMeasure}
            color={strokeColor}
            background={fillColor}
          />
        );
        body = (
          <>
            <p>{v("description", { size })}</p>
            <p className="font-semibold mt-2">{v("question", { size })}</p>
          </>
        );
        actions = (
          <>
            {nav}
            <Button onClick={() => setVerifyFailed(true)}>{v("no")}</Button>
            <Button style={ButtonStyle.FILLED} onClick={onVerified}>
              {v("yes")}
            </Button>
          </>
        );
      } else {
        body = (
          <>
            <p className="font-semibold">{t("verify.fixTitle")}</p>
            <p>{t("verify.fixText")}</p>
            {(
              [
                ["offByOne", "/off-by-one.jpg", "size"],
                ["dimensionsSwapped", "/dimensions-swapped.jpg", "size"],
                ["unevenSurface", "/uneven-surface.jpg", "drag"],
                ["dragCorners", "/correct.jpg", "drag"],
              ] as const
            ).map(([key, src, target]) => (
              <details key={key} className="border rounded p-2 mt-2">
                <summary className="cursor-pointer font-semibold">
                  {tr(`${key}.title`)}
                </summary>
                <p className="my-2">{tr(`${key}.description`)}</p>
                <ModalFigure src={src} caption={tr(`${key}.caption`)} />
                <Button className="mt-2" onClick={() => go(target)}>
                  {target === "size"
                    ? t("verify.backToSize")
                    : t("verify.backToDrag")}
                </Button>
              </details>
            ))}
          </>
        );
      }
      break;
    }
  }

  if (askSkip) {
    body = <p>{t("skipCheck.question")}</p>;
    actions = (
      <>
        <Button onClick={() => setAskSkip(false)}>{t("skipCheck.no")}</Button>
        <Button style={ButtonStyle.FILLED} onClick={() => onFinish("skipped")}>
          {t("skipCheck.yes")}
        </Button>
      </>
    );
  }

  return (
    <>
      {projection}
      <DockedCard wide={step !== "drag"} title={title} actions={actions}>
        {body}
      </DockedCard>
    </>
  );
}
