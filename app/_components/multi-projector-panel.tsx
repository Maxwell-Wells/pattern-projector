import { ChangeEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/_components/buttons/button";
import { ButtonColor } from "@/_components/theme/colors";
import {
  BlendCurve,
  MAX_GAMMA,
  MIN_GAMMA,
  MultiProjectorConfig,
  ProjectorProfile,
  addProjector,
  allOverlaps,
  createMultiProjectorConfig,
  regionGaps,
  removeProjector,
  projectorWindowName,
  projectorWindowUrl,
  updateProfile,
  updateRegion,
  TableRegion,
} from "@/_lib/multi-projector";
import {
  DisplayInfo,
  listDisplays,
  openProjectorWindow,
  windowManagementSupported,
} from "@/_lib/window-management";

type Updater = (
  u:
    | MultiProjectorConfig
    | ((p: MultiProjectorConfig | null) => MultiProjectorConfig),
) => void;

const inputClass =
  "p-1 w-16 text-right bg-gray-50 border border-gray-300 rounded dark:bg-black dark:border-gray-600 dark:text-white";

function NumberField({
  label,
  value,
  onChange,
  step = "any",
  className,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  step?: string;
  className?: string;
}) {
  return (
    <label className="flex flex-col text-xs">
      {label}
      <input
        type="number"
        step={step}
        className={className ?? inputClass}
        value={Number.isFinite(value) ? value : ""}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(n)) onChange(n);
        }}
      />
    </label>
  );
}

export default function MultiProjectorPanel({
  config,
  updateConfig,
  profileId,
  isController,
  unitOfMeasure,
  width,
  height,
  seamCheck,
  setSeamCheck,
  onCalibrate,
  onClose,
  buttonColor,
}: {
  config: MultiProjectorConfig | null;
  updateConfig: Updater;
  profileId: string | null;
  isController: boolean;
  unitOfMeasure: string;
  width: number;
  height: number;
  seamCheck: boolean;
  setSeamCheck: (on: boolean) => void;
  onCalibrate: () => void;
  onClose: () => void;
  buttonColor: ButtonColor;
}) {
  const t = useTranslations("MultiProjector");
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [displayError, setDisplayError] = useState<string | null>(null);
  const supported = windowManagementSupported();

  async function detectDisplays() {
    setDisplayError(null);
    try {
      setDisplays(await listDisplays());
    } catch (e) {
      setDisplayError(t("displaysDenied"));
    }
  }

  function openWindow(p: ProjectorProfile) {
    const url = `${projectorWindowUrl(window.location, p.id)}&fs=1`;
    openProjectorWindow(url, projectorWindowName(p.id), p.screen ?? null);
  }

  const enabled = Boolean(config?.enabled);
  const overlaps = config ? allOverlaps(config.profiles) : [];
  const gaps = config ? regionGaps(config.profiles) : [];
  const nameOf = (id: string) =>
    config?.profiles.find((p) => p.id === id)?.name ?? id;
  const unit = unitOfMeasure.toLowerCase();

  return (
    <section
      aria-label={t("title")}
      className="fixed right-2 top-20 bottom-2 w-96 max-w-[95vw] overflow-y-auto z-[160] p-3 text-sm text-left rounded border-2 border-black dark:border-white bg-white dark:bg-black dark:text-white pointer-events-auto"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex justify-between items-center mb-2">
        <h2 className="font-bold text-base">{t("title")}</h2>
        <Button onClick={onClose}>{t("close")}</Button>
      </div>
      <p className="mb-2 text-xs">{t("intro")}</p>
      <label className="flex gap-2 items-center mb-3">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            if (e.target.checked) {
              updateConfig((prev) =>
                prev
                  ? { ...prev, enabled: true }
                  : createMultiProjectorConfig(unitOfMeasure, width, height),
              );
            } else {
              updateConfig((prev) =>
                prev
                  ? { ...prev, enabled: false }
                  : createMultiProjectorConfig(unitOfMeasure, width, height),
              );
              setSeamCheck(false);
            }
          }}
        />
        {t("enable")}
      </label>

      {config && enabled && (
        <>
          <h3 className="font-semibold mb-1">
            {t("projectors")} ({config.unit.toLowerCase()})
          </h3>
          <ul className="flex flex-col gap-2 mb-2">
            {config.profiles.map((p) => {
              const here = p.id === profileId;
              return (
                <li
                  key={p.id}
                  className="border rounded p-2 dark:border-gray-600"
                  data-testid={`projector-${p.id}`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <input
                      aria-label={t("name")}
                      className="p-1 w-20 border rounded bg-gray-50 dark:bg-black dark:border-gray-600"
                      value={p.name}
                      onChange={(e) =>
                        updateConfig(
                          updateProfile(config, p.id, { name: e.target.value }),
                        )
                      }
                    />
                    <span className="text-xs">
                      {p.id === config.controllerId
                        ? t("controller")
                        : t("follower")}
                      {here ? ` · ${t("thisWindow")}` : ""}
                    </span>
                  </div>
                  <div className="flex gap-1 flex-wrap">
                    {(
                      ["x", "y", "width", "height"] as (keyof TableRegion)[]
                    ).map((k) => (
                      <NumberField
                        key={k}
                        label={t(`region.${k}`)}
                        value={p.region[k]}
                        onChange={(n) => {
                          const next = { [k]: n } as Partial<TableRegion>;
                          const merged = { ...p.region, ...next };
                          if (merged.width > 0 && merged.height > 0)
                            updateConfig(updateRegion(config, p.id, next));
                        }}
                      />
                    ))}
                  </div>
                  <div className="flex gap-1 mt-2 flex-wrap">
                    {here ? (
                      <Button onClick={onCalibrate}>{t("calibrate")}</Button>
                    ) : (
                      <Button onClick={() => openWindow(p)} color={buttonColor}>
                        {t("openWindow")}
                      </Button>
                    )}
                    {p.id !== config.controllerId && isController && (
                      <Button
                        onClick={() =>
                          updateConfig(removeProjector(config, p.id))
                        }
                      >
                        {t("remove")}
                      </Button>
                    )}
                  </div>
                  {!here && (
                    <p className="text-xs mt-1">{t("calibrateInWindow")}</p>
                  )}
                  {displays.length > 0 && (
                    <label className="flex flex-col text-xs mt-1">
                      {t("display")}
                      <select
                        className="p-1 border rounded bg-gray-50 dark:bg-black dark:border-gray-600"
                        value={
                          p.screen ? `${p.screen.left},${p.screen.top}` : ""
                        }
                        onChange={(e) => {
                          const d = displays.find(
                            (x) => `${x.left},${x.top}` === e.target.value,
                          );
                          updateConfig(
                            updateProfile(config, p.id, {
                              screen: d
                                ? {
                                    label: d.label,
                                    left: d.left,
                                    top: d.top,
                                    width: d.width,
                                    height: d.height,
                                  }
                                : null,
                            }),
                          );
                        }}
                      >
                        <option value="">{t("displayAny")}</option>
                        {displays.map((d) => (
                          <option
                            key={`${d.left},${d.top}`}
                            value={`${d.left},${d.top}`}
                          >
                            {d.label} ({d.width}x{d.height})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          <Button
            onClick={() => updateConfig(addProjector(config))}
            className="mb-2"
          >
            {t("add")}
          </Button>

          {overlaps.map((o) => (
            <p
              key={`${o.a}-${o.b}`}
              className="text-xs"
              data-testid="overlap-info"
            >
              {t("overlap", {
                a: nameOf(o.a),
                b: nameOf(o.b),
                size: `${Math.round(o.region.width * 100) / 100} ${unit}`,
              })}
            </p>
          ))}
          {gaps.map((g) => (
            <p
              key={`${g.a}-${g.b}`}
              className="text-xs font-semibold"
              role="alert"
            >
              {t("gap", {
                a: nameOf(g.a),
                b: nameOf(g.b),
                size: `${Math.round(g.gap * 100) / 100} ${unit}`,
              })}
            </p>
          ))}

          <h3 className="font-semibold mt-3 mb-1">{t("blending")}</h3>
          <label className="flex gap-2 items-center">
            <input
              type="checkbox"
              checked={config.blend.enabled}
              onChange={(e) =>
                updateConfig({
                  ...config,
                  blend: { ...config.blend, enabled: e.target.checked },
                })
              }
            />
            {t("blendEnable")}
          </label>
          <div className="flex gap-3 mt-1 items-end">
            <label className="flex flex-col text-xs">
              {t("curve")}
              <select
                className="p-1 border rounded bg-gray-50 dark:bg-black dark:border-gray-600"
                value={config.blend.curve}
                onChange={(e) =>
                  updateConfig({
                    ...config,
                    blend: {
                      ...config.blend,
                      curve: e.target.value as BlendCurve,
                    },
                  })
                }
              >
                <option value={BlendCurve.Linear}>{t("curveLinear")}</option>
                <option value={BlendCurve.Smooth}>{t("curveSmooth")}</option>
              </select>
            </label>
            <label className="flex flex-col text-xs">
              {t("gamma")} ({MIN_GAMMA}-{MAX_GAMMA})
              <input
                type="number"
                min={MIN_GAMMA}
                max={MAX_GAMMA}
                step="0.1"
                className={inputClass}
                value={config.blend.gamma}
                onChange={(e) => {
                  const g = Number(e.target.value);
                  if (Number.isFinite(g) && g >= MIN_GAMMA && g <= MAX_GAMMA)
                    updateConfig({
                      ...config,
                      blend: { ...config.blend, gamma: g },
                    });
                }}
              />
            </label>
          </div>
          <p className="text-xs mt-1">{t("gammaHelp")}</p>

          <h3 className="font-semibold mt-3 mb-1">{t("seam")}</h3>
          <label className="flex gap-2 items-center">
            <input
              type="checkbox"
              checked={seamCheck}
              onChange={(e) => setSeamCheck(e.target.checked)}
            />
            {t("seamShow")}
          </label>
          <div className="mt-1">
            <NumberField
              label={`${t("seamSpacing")} (${unit})`}
              value={config.seamGridSpacing}
              onChange={(n) =>
                n > 0 && updateConfig({ ...config, seamGridSpacing: n })
              }
            />
          </div>
          <p className="text-xs mt-1">{t("seamHelp")}</p>

          <h3 className="font-semibold mt-3 mb-1">{t("windows")}</h3>
          {supported ? (
            <>
              <Button onClick={detectDisplays}>{t("detectDisplays")}</Button>
              {displayError && (
                <p className="text-xs mt-1" role="alert">
                  {displayError}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs" data-testid="manual-instructions">
              {t("manual")}
            </p>
          )}
        </>
      )}
    </section>
  );
}
