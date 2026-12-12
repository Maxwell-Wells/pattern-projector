import { useTranslations } from "next-intl";
import { ChangeEvent, Dispatch, useState } from "react";
import { FullScreenHandle } from "react-full-screen";
import { CalibrationTools } from "@/_hooks/use-calibration-tools";
import { useKeyDown } from "@/_hooks/use-key-down";
import { KeyCode } from "@/_lib/key-code";
import { Point } from "@/_lib/point";
import { PointAction } from "@/_reducers/pointsReducer";
import {
  DisplaySettings,
  fillColor,
  strokeColor,
} from "@/_lib/display-settings";
import { ThicknessCorrection } from "@/_lib/calibration-corrections";
import CalibrationWizard from "./calibration-wizard";
import ProfilesModal from "./profiles-modal";
import ThicknessModal from "./thickness-modal";
import MarksOverlay, { MarksMode } from "./marks-overlay";
import TestSquare from "./test-square";
import VerifyPanel from "./verify-panel";

/** Everything the calibration tools draw over the page, chosen by tools.panel. */
export default function CalibrationToolsLayer({
  tools,
  points,
  dispatch,
  width,
  height,
  widthInput,
  heightInput,
  handleWidthChange,
  handleHeightChange,
  unitOfMeasure,
  setUnitOfMeasure,
  displaySettings,
  isCalibrating,
  setIsCalibrating,
  fullScreenHandle,
  invalidCalibration,
  thicknessCorrection,
}: {
  tools: CalibrationTools;
  points: Point[];
  dispatch: Dispatch<PointAction>;
  width: number;
  height: number;
  widthInput: string;
  heightInput: string;
  handleWidthChange: (e: ChangeEvent<HTMLInputElement>) => void;
  handleHeightChange: (e: ChangeEvent<HTMLInputElement>) => void;
  unitOfMeasure: string;
  setUnitOfMeasure: (u: string) => void;
  displaySettings: DisplaySettings;
  isCalibrating: boolean;
  setIsCalibrating: (b: boolean) => void;
  fullScreenHandle: FullScreenHandle;
  invalidCalibration: boolean;
  thicknessCorrection: ThicknessCorrection;
}) {
  const t = useTranslations("Thickness");
  const [driftMode, setDriftMode] = useState<MarksMode>("check");
  const stroke = strokeColor(displaySettings.theme);
  const fill = fillColor(displaySettings.theme);
  const { panel, active } = tools;

  // D: one-key drift check (toggle).
  useKeyDown(
    (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        return;
      }
      if (panel === "drift") {
        tools.close();
      } else if (panel === null) {
        setDriftMode("check");
        tools.open("drift");
      }
    },
    [KeyCode.KeyD],
  );

  const th = tools.thickness;
  const badge = thicknessCorrection.active && !isCalibrating && (
    // Always visible while projecting so a non-1.0 scale is never hidden.
    <div
      className="fixed bottom-2 left-2 z-[140] pointer-events-none px-2 py-1 rounded border-2 text-sm font-semibold"
      style={{ color: "#9333ea", borderColor: "#9333ea", background: fill }}
      data-test-id="thickness-badge"
    >
      {t("badge", {
        factor: thicknessCorrection.factor.toFixed(4),
        thickness: `${th.materialThickness} ${th.unit === "MM" ? "mm" : "in"}`,
      })}
    </div>
  );

  let content = null;
  switch (panel) {
    case "wizard":
      content = isCalibrating && (
        <CalibrationWizard
          fullScreenHandle={fullScreenHandle}
          widthInput={widthInput}
          heightInput={heightInput}
          handleWidthChange={handleWidthChange}
          handleHeightChange={handleHeightChange}
          unitOfMeasure={unitOfMeasure}
          setUnitOfMeasure={setUnitOfMeasure}
          points={points}
          width={width}
          height={height}
          strokeColor={stroke}
          fillColor={fill}
          invalidCalibration={invalidCalibration}
          onVerified={() => {
            tools.markVerified();
            tools.finishWizard("done");
          }}
          onFinish={tools.finishWizard}
        />
      );
      break;
    case "profiles":
      content = <ProfilesModal tools={tools} />;
      break;
    case "thickness":
      content = active && (
        <ThicknessModal
          settings={th}
          onChange={tools.setThickness}
          onClose={tools.close}
          profileName={active.name}
          gridCenter={{ x: width / 2, y: height / 2 }}
          calibrationUnit={unitOfMeasure}
        />
      );
      break;
    case "verify":
      content = active && (
        <>
          <TestSquare
            points={points}
            width={width}
            height={height}
            unitOfMeasure={unitOfMeasure}
            color={stroke}
            background={fill}
          />
          <VerifyPanel
            profileName={active.name}
            reason={tools.verifyReason}
            unitOfMeasure={unitOfMeasure}
            thicknessActive={thicknessCorrection.active}
            onYes={() => {
              tools.markVerified();
              tools.close();
            }}
            onNo={() => {
              setIsCalibrating(true);
              tools.open("wizard");
            }}
            onLater={tools.close}
          />
        </>
      );
      break;
    case "marks":
    case "drift":
      content = (
        <MarksOverlay
          mode={panel === "marks" ? "edit" : driftMode}
          setMode={setDriftMode}
          marks={tools.referenceMarks}
          onMarksChange={tools.setMarks}
          points={points}
          width={width}
          height={height}
          unitOfMeasure={unitOfMeasure}
          color={stroke}
          onApplyReregister={(newPoints) => {
            dispatch({ type: "set", points: newPoints });
            setDriftMode("check");
            // A changed calibration must be checked before it is trusted.
            tools.open("verify");
            setIsCalibrating(true);
          }}
          onRecalibrate={() => {
            tools.close();
            setIsCalibrating(true);
          }}
          onClose={tools.close}
        />
      );
      break;
  }

  return (
    <>
      {badge}
      {content}
    </>
  );
}
