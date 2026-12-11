import { useTranslations } from "next-intl";
import { useState } from "react";
import Modal from "@/_components/modal/modal";
import { ModalTitle } from "@/_components/modal/modal-title";
import { ModalText } from "@/_components/modal/modal-text";
import { ModalActions } from "@/_components/modal/modal-actions";
import { Button } from "@/_components/buttons/button";
import {
  ThicknessSettings,
  ThicknessUnit,
  getThicknessCorrection,
  lensHeightFromMeasurement,
} from "@/_lib/calibration-corrections";
import { Point } from "@/_lib/point";
import { NumberField } from "./docked-card";

const PRESETS_MM: [
  "presetQuilt" | "presetFur" | "presetPlies" | "presetFoam5" | "presetFoam10",
  number,
][] = [
  ["presetQuilt", 5],
  ["presetFur", 20],
  ["presetPlies", 6],
  ["presetFoam5", 5],
  ["presetFoam10", 10],
];

function unitLabel(u: ThicknessUnit) {
  return u === "MM" ? "mm" : "in";
}

function round(n: number, u: ThicknessUnit) {
  return u === "MM" ? Math.round(n * 10) / 10 : Math.round(n * 1000) / 1000;
}

export default function ThicknessModal({
  settings,
  onChange,
  onClose,
  profileName,
  gridCenter,
  calibrationUnit,
}: {
  settings: ThicknessSettings;
  onChange: (s: ThicknessSettings) => void;
  onClose: () => void;
  profileName: string;
  gridCenter: Point;
  calibrationUnit: string;
}) {
  const t = useTranslations("Thickness");
  const c = useTranslations("CalibrationTools");
  const [lens, setLens] = useState(
    settings.lensHeight ? String(settings.lensHeight) : "",
  );
  const [thick, setThick] = useState(
    settings.materialThickness ? String(settings.materialThickness) : "",
  );
  const [cx, setCx] = useState(String(settings.center?.x ?? gridCenter.x));
  const [cy, setCy] = useState(String(settings.center?.y ?? gridCenter.y));
  const [d, setD] = useState("");
  const [bigL, setBigL] = useState("");
  const [smallL, setSmallL] = useState("");

  const correction = getThicknessCorrection(settings, gridCenter);
  const u = unitLabel(settings.unit);
  const derived = lensHeightFromMeasurement(
    Number(d),
    Number(bigL),
    Number(smallL),
  );
  const calUnit = calibrationUnit.toLowerCase();

  function set(patch: Partial<ThicknessSettings>) {
    onChange({ ...settings, ...patch });
  }

  function changeUnit(unit: ThicknessUnit) {
    if (unit === settings.unit) return;
    const f = unit === "IN" ? 1 / 25.4 : 25.4;
    const lh = round(settings.lensHeight * f, unit);
    const mt = round(settings.materialThickness * f, unit);
    setLens(lh ? String(lh) : "");
    setThick(mt ? String(mt) : "");
    set({ unit, lensHeight: lh, materialThickness: mt });
  }

  function setCenter(x: string, y: string) {
    setCx(x);
    setCy(y);
    const nx = Number(x);
    const ny = Number(y);
    if (x !== "" && y !== "" && Number.isFinite(nx) && Number.isFinite(ny)) {
      set({ center: { x: nx, y: ny } });
    }
  }

  return (
    <Modal open={true}>
      <ModalTitle>{t("title")}</ModalTitle>
      <ModalText>{t("description")}</ModalText>
      <div className="px-4 flex flex-col gap-3 text-sm text-gray-900">
        <label className="flex items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
          {t("enabled")}
        </label>
        <div
          className={`rounded p-2 border-2 ${correction.active ? "border-purple-600 text-purple-800" : "border-gray-300"}`}
          role="status"
        >
          {correction.active
            ? t("factor", {
                factor: correction.factor.toFixed(4),
                percent: ((correction.factor - 1) * 100).toFixed(2),
              })
            : t("factorNone")}
          {settings.enabled && correction.error && (
            <div className="text-red-700">{t(`error${correction.error}`)}</div>
          )}
        </div>
        <label className="flex items-center gap-2">
          <span>{t("unit")}</span>
          <select
            className="p-1.5 border border-gray-300 rounded-lg bg-gray-50"
            value={settings.unit}
            onChange={(e) => changeUnit(e.target.value as ThicknessUnit)}
          >
            <option value="MM">mm</option>
            <option value="IN">in</option>
          </select>
        </label>
        <div>
          <NumberField
            id="lens-height"
            label={t("lensHeight")}
            value={lens}
            suffix={u}
            onChange={(v) => {
              setLens(v);
              set({ lensHeight: Number(v) || 0 });
            }}
          />
          <p className="text-gray-500 mt-1">{t("lensHeightHelp")}</p>
        </div>
        <div>
          <NumberField
            id="material-thickness"
            label={t("materialThickness")}
            value={thick}
            suffix={u}
            onChange={(v) => {
              setThick(v);
              set({ materialThickness: Number(v) || 0 });
            }}
          />
          <p className="text-gray-500 mt-1">{t("materialThicknessHelp")}</p>
          <div className="flex flex-wrap gap-1 mt-1 items-center">
            <span className="text-gray-500">{t("presets")}</span>
            {PRESETS_MM.map(([key, mm]) => (
              <button
                key={key}
                type="button"
                className="px-2 py-0.5 rounded-full border border-purple-600 text-purple-700 hover:bg-purple-50"
                onClick={() => {
                  const v = round(
                    settings.unit === "MM" ? mm : mm / 25.4,
                    settings.unit,
                  );
                  setThick(String(v));
                  set({ materialThickness: v });
                }}
              >
                {t(key)}
              </button>
            ))}
          </div>
        </div>
        <fieldset className="border border-gray-300 rounded p-2">
          <legend className="font-semibold px-1">{t("center")}</legend>
          <p className="text-gray-500 mb-2">{t("centerHelp")}</p>
          <label className="flex items-center gap-2 mb-2">
            <input
              type="checkbox"
              checked={settings.center === null}
              onChange={(e) => {
                if (e.target.checked) {
                  set({ center: null });
                  setCx(String(gridCenter.x));
                  setCy(String(gridCenter.y));
                } else {
                  set({ center: { x: Number(cx), y: Number(cy) } });
                }
              }}
            />
            {t("centerDefault")}
          </label>
          {settings.center !== null && (
            <div className="flex gap-4">
              <NumberField
                id="center-x"
                label={t("centerX")}
                value={cx}
                suffix={calUnit}
                onChange={(v) => setCenter(v, cy)}
              />
              <NumberField
                id="center-y"
                label={t("centerY")}
                value={cy}
                suffix={calUnit}
                onChange={(v) => setCenter(cx, v)}
              />
            </div>
          )}
        </fieldset>
        <details className="border border-gray-300 rounded p-2">
          <summary className="font-semibold cursor-pointer">
            {t("measureTitle")}
          </summary>
          <p className="text-gray-500 my-2">{t("measureText")}</p>
          <div className="flex flex-wrap gap-3">
            <NumberField
              id="measure-d"
              label={t("measureD")}
              value={d}
              suffix={u}
              onChange={setD}
            />
            <NumberField
              id="measure-L"
              label={t("measureL")}
              value={bigL}
              onChange={setBigL}
            />
            <NumberField
              id="measure-l"
              label={t("measureLOnObject")}
              value={smallL}
              onChange={setSmallL}
            />
          </div>
          {derived !== null ? (
            <div className="flex items-center gap-2 mt-2">
              <span>
                {t("measureResult", {
                  height: `${round(derived, settings.unit)} ${u}`,
                })}
              </span>
              <Button
                className="!py-1 !px-2"
                onClick={() => {
                  const v = round(derived, settings.unit);
                  setLens(String(v));
                  set({ lensHeight: v });
                }}
              >
                {t("measureUse")}
              </Button>
            </div>
          ) : (
            bigL !== "" &&
            smallL !== "" && (
              <p className="text-red-700 mt-2">{t("measureInvalid")}</p>
            )
          )}
        </details>
        <p className="text-gray-500">
          {t("perProfile", { name: profileName })}
        </p>
      </div>
      <ModalActions>
        <Button onClick={onClose}>{c("close")}</Button>
      </ModalActions>
    </Modal>
  );
}
