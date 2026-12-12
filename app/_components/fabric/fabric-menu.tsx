"use client";

import { useTranslations } from "next-intl";
import { FabricMode, useFabricContext } from "@/_hooks/use-fabric-context";
import { useTransformContext } from "@/_hooks/use-transform-context";
import { sideMenuStyles } from "@/_components/theme/styles";
import {
  LengthInput,
  MenuButton,
  Row,
  Section,
  Select,
} from "@/_components/fabric/menu-controls";
import {
  EDGE_STRAIGHTNESS_MM,
  PARALLEL_TOLERANCE_MM,
} from "@/_components/fabric/fabric-canvas";
import {
  edgeSkewDeg,
  grainEdgeDistances,
  isParallelWithin,
} from "@/_lib/fabric-edge";
import { FabricDirection } from "@/_lib/fabric-advance";
import {
  LengthFormat,
  PX_PER_MM,
  formatFineLength,
  formatLength,
} from "@/_lib/length-format";
import { dist, transformLine, transformPoints } from "@/_lib/geometry";

/** Residuals above this are flagged after re-registration. */
const RESIDUAL_WARNING_MM = 2;
/** Reference points closer than this give a poor rotation estimate. */
const MIN_REF_SPREAD_MM = 100;

export default function FabricMenu() {
  const fabric = useFabricContext();
  const transform = useTransformContext();
  const t = useTranslations("FabricMenu");
  if (!fabric) return null;

  const {
    session,
    mode,
    paused,
    lengthFormat,
    unitOfMeasure,
    grainline,
    lastRegistration,
  } = fabric;
  const fmt = (px: number) => formatLength(px, lengthFormat);

  const grain = grainline ? transformLine(grainline, transform) : null;
  const distances =
    grain && session.edge ? grainEdgeDistances(grain, session.edge) : null;

  const refsMat = transformPoints(session.refs, transform);
  let refSpread = 0;
  for (const a of refsMat)
    for (const b of refsMat) refSpread = Math.max(refSpread, dist(a, b));

  const directionOptions = [
    { value: FabricDirection.Down, label: t("directionDown") },
    { value: FabricDirection.Up, label: t("directionUp") },
    { value: FabricDirection.Left, label: t("directionLeft") },
    { value: FabricDirection.Right, label: t("directionRight") },
  ];
  const directionLabel =
    directionOptions.find((o) => o.value === session.advanceDirection)?.label ??
    "";

  function pickingControls(
    minPoints: number,
    count: number,
    onDone: () => void,
  ) {
    return (
      <Row>
        <MenuButton onClick={onDone} disabled={count < minPoints}>
          {t("done")}
        </MenuButton>
        <MenuButton onClick={fabric!.removeLastPoint} disabled={count === 0}>
          {t("undoPoint")}
        </MenuButton>
        <MenuButton onClick={() => fabric!.setMode(FabricMode.None)}>
          {t("cancel")}
        </MenuButton>
      </Row>
    );
  }

  return (
    <menu
      className={`${sideMenuStyles} !w-80 max-h-[calc(100vh-4rem)] overflow-y-auto scrollbar text-sm`}
    >
      <h1 className="font-semibold">{t("title")}</h1>
      {paused && <p className="text-sm italic">{t("paused")}</p>}
      {fabric.error && <p role="alert">⚠ {t(fabric.error)}</p>}

      <Section title={t("edgeTitle")}>
        {mode === FabricMode.Edge ? (
          <>
            <p>{t("edgeInstructions", { count: fabric.edgeDraft.length })}</p>
            {pickingControls(2, fabric.edgeDraft.length, fabric.finishEdge)}
          </>
        ) : (
          <>
            {session.edge ? (
              <>
                <p>
                  {t("edgeSkew", {
                    skew: edgeSkewDeg(session.edge).toFixed(1),
                  })}
                </p>
                {session.edgeDeviation > EDGE_STRAIGHTNESS_MM * PX_PER_MM && (
                  <p>
                    ⚠{" "}
                    {t("edgeNotStraight", {
                      deviation: fmt(session.edgeDeviation),
                    })}
                  </p>
                )}
              </>
            ) : (
              <p>{t("edgeNone")}</p>
            )}
            <Row>
              <MenuButton
                disabled={paused}
                onClick={() => fabric.setMode(FabricMode.Edge)}
              >
                {session.edge ? t("edgeRemark") : t("edgeMark")}
              </MenuButton>
              {session.edge && (
                <MenuButton onClick={fabric.clearEdge}>{t("clear")}</MenuButton>
              )}
            </Row>
          </>
        )}
      </Section>

      <Section title={t("grainTitle")}>
        {!grainline && <p>{t("grainNone")}</p>}
        {grainline && !session.edge && <p>{t("grainNeedsEdge")}</p>}
        {distances && (
          <>
            <p>
              {t("grainDistances", {
                start: fmt(distances.start),
                end: fmt(distances.end),
              })}
            </p>
            <p>
              {isParallelWithin(distances, PARALLEL_TOLERANCE_MM * PX_PER_MM)
                ? t("parallelOk")
                : distances.crossesEdge
                  ? t("grainCrossesEdge")
                  : t("parallelOff", { difference: fmt(distances.difference) })}
            </p>
          </>
        )}
        <LengthInput
          id="grain-offset"
          label={t("grainOffset")}
          valuePx={session.grainOffset}
          onChange={fabric.setGrainOffset}
          unitOfMeasure={unitOfMeasure}
          placeholder={t("keepCurrent")}
        />
        <MenuButton
          disabled={paused || !grainline || !session.edge}
          onClick={fabric.alignGrainToEdge}
        >
          {t("alignGrain")}
        </MenuButton>
        <Select
          id="length-format"
          label={t("lengthFormat")}
          value={lengthFormat}
          onChange={(v) => fabric.setLengthFormat(v as LengthFormat)}
          options={[
            { value: LengthFormat.MM, label: "mm" },
            { value: LengthFormat.CM, label: "cm" },
            { value: LengthFormat.InchFraction, label: t("inchFraction") },
            { value: LengthFormat.InchDecimal, label: t("inchDecimal") },
          ]}
        />
      </Section>

      <Section title={t("advanceTitle")}>
        <p className="font-semibold">
          {fabric.sections !== null
            ? t("sectionOf", {
                section: fabric.section,
                sections: Math.max(fabric.sections, fabric.section),
              })
            : t("section", { section: fabric.section })}
        </p>
        <Row>
          <LengthInput
            id="advance-distance"
            label={t("advanceDistance")}
            valuePx={session.advanceDistance}
            onChange={fabric.setAdvanceDistance}
            unitOfMeasure={unitOfMeasure}
          />
          <Select
            id="advance-direction"
            value={session.advanceDirection}
            onChange={(v) => fabric.setAdvanceDirection(v as FabricDirection)}
            options={directionOptions}
          />
        </Row>
        {session.advanceDistance ? (
          <p>
            {t("advanceInstructions", {
              distance: fmt(session.advanceDistance),
              direction: directionLabel,
            })}
          </p>
        ) : null}
        <Row>
          <MenuButton
            disabled={paused || !session.advanceDistance}
            onClick={fabric.advance}
          >
            {t("advance")}
          </MenuButton>
          <MenuButton
            disabled={paused || session.history.length === 0}
            onClick={fabric.undoAdvance}
          >
            {t("advanceBack")}
          </MenuButton>
          <MenuButton
            disabled={session.history.length === 0}
            onClick={fabric.resetSections}
          >
            {t("resetSections")}
          </MenuButton>
        </Row>
      </Section>

      <Section title={t("registerTitle")}>
        {mode === FabricMode.Refs ? (
          <>
            <p>{t("refsInstructions", { count: session.refs.length })}</p>
            {pickingControls(2, session.refs.length, () =>
              fabric.setMode(FabricMode.None),
            )}
          </>
        ) : mode === FabricMode.Register ? (
          <>
            <p>{t("registerInstructions")}</p>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="accent-purple-600 h-4 w-4"
                checked={fabric.countRegistrationAsSection}
                onChange={(e) =>
                  fabric.setCountRegistrationAsSection(e.target.checked)
                }
              />
              {t("countAsSection")}
            </label>
            <Row>
              <MenuButton onClick={fabric.applyRegistration}>
                {t("applyRegistration")}
              </MenuButton>
              <MenuButton onClick={() => fabric.setMode(FabricMode.None)}>
                {t("cancel")}
              </MenuButton>
            </Row>
          </>
        ) : (
          <>
            <p>{t("refsCount", { count: session.refs.length })}</p>
            {session.refs.length >= 2 &&
              refSpread < MIN_REF_SPREAD_MM * PX_PER_MM && (
                <p>⚠ {t("refsClose")}</p>
              )}
            <Row>
              <MenuButton
                disabled={paused}
                onClick={() => fabric.setMode(FabricMode.Refs)}
              >
                {session.refs.length > 0 ? t("refsAdd") : t("refsMark")}
              </MenuButton>
              <MenuButton
                disabled={paused || session.refs.length < 2}
                onClick={fabric.startRegister}
              >
                {t("register")}
              </MenuButton>
              {session.refs.length > 0 && (
                <MenuButton onClick={fabric.clearRefs}>{t("clear")}</MenuButton>
              )}
            </Row>
          </>
        )}
        {lastRegistration && (
          <>
            <p>
              {t("registrationResult", {
                distance: fmt(lastRegistration.distance),
                angle: lastRegistration.angleDeg.toFixed(2),
                rms: formatFineLength(lastRegistration.rms, lengthFormat),
                max: formatFineLength(lastRegistration.max, lengthFormat),
                points: lastRegistration.points,
              })}
            </p>
            {lastRegistration.max > RESIDUAL_WARNING_MM * PX_PER_MM && (
              <p>⚠ {t("residualLarge")}</p>
            )}
          </>
        )}
      </Section>
    </menu>
  );
}
