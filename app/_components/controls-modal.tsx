import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import Modal from "@/_components/modal/modal";
import { ModalTitle } from "@/_components/modal/modal-title";
import { ModalActions } from "@/_components/modal/modal-actions";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import {
  useConnectedGamepads,
  useGamepadTokens,
} from "@/_hooks/use-table-controls";
import {
  ACTION_META,
  CONTROL_ACTIONS,
  ControlAction,
  ControlGroup,
  ControlsConfig,
  ControlsSettings,
  NudgeUnit,
  PRESET_IDS,
  PresetId,
  StripEdge,
  addBinding,
  formatToken,
  getDefaultControlsConfig,
  getPreset,
  isNudge,
  keyTokenFromEvent,
  removeBinding,
  settingsAfterBinding,
} from "@/_lib/table-controls";

const GROUPS: ControlGroup[] = ["line", "nudge", "view", "display", "lock"];

/**
 * CTRL-02: remap any action to any key or gamepad button, pick a preset
 * profile, and configure lock mode and the status strip.
 */
export default function ControlsModal({
  open,
  onClose,
  config,
  setConfig,
}: {
  open: boolean;
  onClose: () => void;
  config: ControlsConfig;
  setConfig: (config: ControlsConfig) => void;
}) {
  const t = useTranslations("TableControls");
  const [capturing, setCapturing] = useState<ControlAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preset, setPreset] = useState<PresetId>("default");
  const pads = useConnectedGamepads();
  const { bindings, settings } = config;

  function bind(action: ControlAction, token: string) {
    const { bindings: next, movedFrom } = addBinding(bindings, action, token);
    setConfig({
      ...config,
      profile: "custom",
      bindings: next,
      settings: settingsAfterBinding(settings, token),
    });
    setNotice(
      movedFrom
        ? t("panel.moved", {
            key: formatToken(token),
            from: t(`actions.${movedFrom}` as any),
            to: t(`actions.${action}` as any),
          })
        : t("panel.bound", {
            key: formatToken(token),
            action: t(`actions.${action}` as any),
          }),
    );
    setCapturing(null);
  }

  function updateSettings(patch: Partial<ControlsSettings>) {
    setConfig({ ...config, settings: { ...settings, ...patch } });
  }

  // Keyboard capture: take the next key press, whatever it is.
  useEffect(() => {
    if (!capturing) return;
    function onKeyDown(e: KeyboardEvent) {
      const token = keyTokenFromEvent(e);
      if (!token) return; // modifier only: wait for the real key
      e.preventDefault();
      e.stopPropagation();
      bind(capturing as ControlAction, token);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  });

  // Gamepad capture.
  useGamepadTokens(open && capturing !== null, (tokens, repeat) => {
    if (!repeat && capturing && tokens[0]) bind(capturing, tokens[0]);
  });

  useEffect(() => {
    if (!open) {
      setCapturing(null);
      setNotice(null);
    }
  }, [open]);

  const strip = settings.statusStrip;
  const selectClass =
    "rounded border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900";

  return (
    <Modal open={open} className="sm:max-w-3xl">
      <div className="text-gray-900" data-testid="controls-panel">
        <ModalTitle>{t("panel.title")}</ModalTitle>
        <div className="px-4 pb-2 max-h-[70vh] overflow-y-auto text-sm">
          <p className="text-gray-600 mb-2">{t("panel.description")}</p>

          <section className="flex flex-wrap items-center gap-2 py-2 border-b">
            <label htmlFor="controls-preset" className="font-semibold">
              {t("panel.profile")}
            </label>
            <select
              id="controls-preset"
              className={selectClass}
              value={preset}
              onChange={(e) => setPreset(e.target.value as PresetId)}
            >
              {PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  {t(`presets.${id}` as any)}
                </option>
              ))}
            </select>
            <Button
              className="!py-1"
              onClick={() => {
                setConfig({
                  ...config,
                  profile: preset,
                  bindings: getPreset(preset),
                  // Choosing the gamepad preset is asking for the gamepad.
                  settings:
                    preset === "gamepad"
                      ? { ...settings, gamepadEnabled: true }
                      : settings,
                });
                setNotice(
                  t("panel.applied", { preset: t(`presets.${preset}` as any) }),
                );
              }}
            >
              {t("panel.apply")}
            </Button>
            <span className="text-gray-600">
              {t("panel.current", {
                preset: t(`presets.${config.profile}` as any),
              })}
            </span>
            <p className="w-full text-gray-600">
              {t(`presetHelp.${preset}` as any)}
            </p>
            <p className="w-full text-gray-600">
              {pads.length
                ? t("panel.gamepadConnected", { name: pads.join(", ") })
                : t("panel.gamepadNone")}
            </p>
          </section>

          {notice && (
            <p role="status" className="my-2 font-semibold text-purple-800">
              {notice}
            </p>
          )}

          <table className="w-full my-2">
            <thead>
              <tr className="text-left text-gray-600">
                <th className="py-1">{t("panel.action")}</th>
                <th className="py-1">{t("panel.bindings")}</th>
                <th className="py-1 text-center">{t("panel.whileLocked")}</th>
              </tr>
            </thead>
            {GROUPS.map((group) => (
              <tbody key={group}>
                <tr>
                  <th
                    colSpan={3}
                    className="pt-3 text-left text-xs uppercase tracking-wide text-gray-500"
                  >
                    {t(`groups.${group}` as any)}
                  </th>
                </tr>
                {CONTROL_ACTIONS.filter(
                  (a) => ACTION_META[a].group === group,
                ).map((action) => (
                  <tr key={action} className="border-t align-top">
                    <td className="py-1 pr-2">
                      {t(`actions.${action}` as any)}
                    </td>
                    <td className="py-1">
                      <div className="flex flex-wrap gap-1 items-center">
                        {bindings[action].map((token) => (
                          <span
                            key={token}
                            className="inline-flex items-center gap-1 rounded bg-gray-100 border border-gray-300 px-1.5"
                          >
                            <kbd>{formatToken(token)}</kbd>
                            <button
                              type="button"
                              className="text-gray-500 hover:text-red-700"
                              aria-label={t("panel.remove", {
                                key: formatToken(token),
                              })}
                              onClick={() =>
                                setConfig({
                                  ...config,
                                  profile: "custom",
                                  bindings: removeBinding(
                                    bindings,
                                    action,
                                    token,
                                  ),
                                })
                              }
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        {capturing === action ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="rounded border-2 border-purple-700 px-1.5 font-semibold text-purple-800">
                              {t("panel.pressKey")}
                            </span>
                            <button
                              type="button"
                              className="underline text-gray-600"
                              onClick={() => setCapturing(null)}
                            >
                              {t("panel.cancel")}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="rounded border border-dashed border-gray-400 px-1.5 text-gray-700 hover:bg-gray-100"
                            onClick={() => {
                              setNotice(null);
                              setCapturing(action);
                            }}
                          >
                            {t("panel.add")}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-1 text-center">
                      {action === "lock.toggle" ? (
                        <span className="text-gray-500">
                          {t("panel.always")}
                        </span>
                      ) : isNudge(action) ? (
                        <span className="text-gray-500">
                          {settings.allowNudgeWhileLocked ? t("on") : t("off")}
                        </span>
                      ) : (
                        <input
                          type="checkbox"
                          aria-label={t("panel.whileLockedFor", {
                            action: t(`actions.${action}` as any),
                          })}
                          checked={settings.lockAllowed.includes(action)}
                          onChange={(e) =>
                            updateSettings({
                              lockAllowed: e.target.checked
                                ? [...settings.lockAllowed, action]
                                : settings.lockAllowed.filter(
                                    (a) => a !== action,
                                  ),
                            })
                          }
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>

          <section className="py-2 border-t grid gap-2 sm:grid-cols-2">
            <h4 className="font-semibold sm:col-span-2">
              {t("panel.nudgeTitle")}
            </h4>
            <label className="flex items-center gap-2">
              {t("panel.nudgeStep")}
              <input
                type="number"
                min="0.01"
                step="any"
                className={`${selectClass} w-20`}
                value={settings.nudgeAmount}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v > 0) updateSettings({ nudgeAmount: v });
                }}
              />
              <select
                className={selectClass}
                value={settings.nudgeUnit}
                onChange={(e) =>
                  updateSettings({ nudgeUnit: e.target.value as NudgeUnit })
                }
              >
                <option value="auto">{t("panel.unitAuto")}</option>
                <option value="mm">mm</option>
                <option value="sixteenth">1/16&quot;</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              {t("panel.largeNudge")}
              <input
                type="number"
                min="1"
                step="1"
                className={`${selectClass} w-20`}
                value={settings.largeNudgeMultiplier}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v >= 1) updateSettings({ largeNudgeMultiplier: v });
                }}
              />
            </label>

            <h4 className="font-semibold sm:col-span-2 pt-2">
              {t("panel.lockTitle")}
            </h4>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.allowNudgeWhileLocked}
                onChange={(e) =>
                  updateSettings({ allowNudgeWhileLocked: e.target.checked })
                }
              />
              {t("panel.allowNudgeWhileLocked")}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.requireDoublePressToUnlock}
                onChange={(e) =>
                  updateSettings({
                    requireDoublePressToUnlock: e.target.checked,
                  })
                }
              />
              {t("panel.doublePressUnlock")}
            </label>

            <h4 className="font-semibold sm:col-span-2 pt-2">
              {t("panel.stripTitle")}
            </h4>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={strip.enabled}
                onChange={(e) =>
                  updateSettings({
                    statusStrip: { ...strip, enabled: e.target.checked },
                  })
                }
              />
              {t("panel.stripEnabled")}
            </label>
            <label className="flex items-center gap-2">
              {t("panel.stripEdge")}
              <select
                className={selectClass}
                value={strip.edge}
                onChange={(e) =>
                  updateSettings({
                    statusStrip: {
                      ...strip,
                      edge: e.target.value as StripEdge,
                    },
                  })
                }
              >
                {(["top", "bottom", "left", "right"] as StripEdge[]).map(
                  (edge) => (
                    <option key={edge} value={edge}>
                      {t(`edges.${edge}` as any)}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="flex items-center gap-2">
              {t("panel.stripSize")}
              <select
                className={selectClass}
                value={strip.capHeightMm}
                onChange={(e) =>
                  updateSettings({
                    statusStrip: {
                      ...strip,
                      capHeightMm: Number(e.target.value),
                    },
                  })
                }
              >
                {Array.from(
                  new Set([10, 15, 20, 25, 30, 40, 50, strip.capHeightMm]),
                )
                  .sort((a, b) => a - b)
                  .map((mm) => (
                    <option key={mm} value={mm}>
                      {t("panel.capHeight", { mm })}
                    </option>
                  ))}
              </select>
            </label>

            <h4 className="font-semibold sm:col-span-2 pt-2">
              {t("panel.feedbackTitle")}
            </h4>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.showFeedback}
                onChange={(e) =>
                  updateSettings({ showFeedback: e.target.checked })
                }
              />
              {t("panel.showFeedback")}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.beep}
                onChange={(e) => updateSettings({ beep: e.target.checked })}
              />
              {t("panel.beep")}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.gamepadEnabled}
                onChange={(e) =>
                  updateSettings({ gamepadEnabled: e.target.checked })
                }
              />
              {t("panel.gamepadEnabled")}
            </label>
          </section>
        </div>
        <ModalActions>
          <Button
            style={ButtonStyle.FILLED}
            onClick={() => {
              setCapturing(null);
              onClose();
            }}
          >
            {t("panel.done")}
          </Button>
          <Button
            onClick={() => {
              setConfig(getDefaultControlsConfig());
              setNotice(t("panel.resetDone"));
            }}
          >
            {t("panel.reset")}
          </Button>
        </ModalActions>
      </div>
    </Modal>
  );
}
