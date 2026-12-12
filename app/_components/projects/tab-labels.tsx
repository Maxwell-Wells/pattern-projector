"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { usePieces } from "@/_hooks/use-pieces";
import { useProject } from "@/_hooks/use-project";
import {
  SHEET_PRESETS,
  buildLabelPdf,
  buildLabels,
  pageCount,
} from "@/_lib/projects/labels";
import { edgesByLength } from "@/_lib/projects/chalk";
import { materialName, usePiecesT } from "../pieces/piece-text";
import {
  Field,
  buttonClass,
  download,
  inputClass,
  primaryButtonClass,
  useProjectsT,
} from "./ui";

/** TRK-02 label sheet, TRK-03 chalk text and LRN-02 warning settings. */
export default function LabelsTab() {
  const t = useProjectsT();
  const pt = usePiecesT();
  const locale = useLocale();
  const pieces = usePieces();
  const {
    project,
    update,
    chalk,
    setChalk,
    warningSettings,
    setWarningSettings,
  } = useProject();
  const [preset, setPreset] = useState(SHEET_PRESETS[0].id);
  const [perCopy, setPerCopy] = useState(false);
  const [qr, setQr] = useState(true);
  const [guides, setGuides] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const sheet = SHEET_PRESETS.find((p) => p.id === preset) ?? SHEET_PRESETS[0];
  const list = pieces.pieces.filter((p) => !p.recutOf);

  const labels = () =>
    buildLabels(list, {
      perCopy,
      qr,
      firstIsLeft: chalk.firstIsLeft,
      projectName: project?.name ?? "",
      linkBase: project && qr ? `${window.location.origin}/${locale}` : null,
      projectId: project?.id ?? "",
      materialName: (m, c) =>
        materialName(pt, { material: m, customMaterial: c }),
      untitled: pt("untitled"),
    });
  const count = labels().length;

  const sel = pieces.selected;
  const spec = sel && project ? project.pieceLabels[sel.id] : undefined;
  const edgeCount = sel ? edgesByLength(sel.outline).length : 0;
  const setSpec = (s: { text?: string; edge?: number }) =>
    sel &&
    update((p) => ({
      ...p,
      pieceLabels: {
        ...p.pieceLabels,
        [sel.id]: { ...p.pieceLabels[sel.id], ...s },
      },
    }));

  return (
    <>
      <h3 className="font-bold">{t("labels.sheetTitle")}</h3>
      <p className="text-xs">{t("labels.sheetHelp")}</p>
      <Field label={t("labels.preset")}>
        <select
          className={inputClass}
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
        >
          {SHEET_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {t(`labels.presets.${p.id}`)}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={perCopy}
          onChange={(e) => setPerCopy(e.target.checked)}
        />
        {t("labels.perCopy")}
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={qr}
          disabled={!project}
          onChange={(e) => setQr(e.target.checked)}
        />
        {t("labels.qr")}
      </label>
      {qr && <p className="text-xs">{t("labels.qrHelp")}</p>}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={guides}
          onChange={(e) => setGuides(e.target.checked)}
        />
        {t("labels.guides")}
      </label>
      <button
        className={primaryButtonClass}
        disabled={busy || count === 0}
        onClick={async () => {
          setBusy(true);
          setError(false);
          try {
            const bytes = await buildLabelPdf(labels(), sheet, {
              qr: qr && !!project,
              guides,
            });
            download(
              new Blob([bytes], { type: "application/pdf" }),
              `${(project?.name ?? "pattern").replace(/[^\w.-]+/g, "_")}-labels.pdf`,
            );
          } catch (e) {
            console.error(e);
            setError(true);
          }
          setBusy(false);
        }}
      >
        {t("labels.make", { labels: count, pages: pageCount(count, sheet) })}
      </button>
      {count === 0 && <p className="text-xs">{t("labels.noPieces")}</p>}
      {error && <p className="text-xs text-red-700">{t("labels.failed")}</p>}

      <h3 className="font-bold mt-2">{t("chalk.title")}</h3>
      <p className="text-xs">{t("chalk.help")}</p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={chalk.enabled}
          onChange={(e) => setChalk({ enabled: e.target.checked })}
        />
        {t("chalk.show")}
      </label>
      <Field label={t("chalk.size", { mm: chalk.sizeMm })}>
        <input
          type="range"
          min={6}
          max={40}
          step={1}
          value={chalk.sizeMm}
          onChange={(e) => setChalk({ sizeMm: Number(e.target.value) })}
        />
      </Field>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={chalk.firstIsLeft}
          onChange={(e) => setChalk({ firstIsLeft: e.target.checked })}
        />
        {t("chalk.firstIsLeft")}
      </label>
      {sel && project && (
        <div className="flex flex-col gap-1 border border-gray-300 dark:border-gray-700 rounded p-1">
          <Field label={t("chalk.customText")}>
            <input
              className={inputClass}
              value={spec?.text ?? ""}
              placeholder={t("chalk.autoText")}
              onChange={(e) => setSpec({ text: e.target.value })}
            />
          </Field>
          <div className="flex items-center gap-1">
            <span className="text-xs grow">
              {t("chalk.edge", {
                n: ((spec?.edge ?? 0) % Math.max(1, edgeCount)) + 1,
                total: edgeCount,
              })}
            </span>
            <button
              className={buttonClass}
              onClick={() =>
                setSpec({
                  edge:
                    ((spec?.edge ?? 0) - 1 + edgeCount) %
                    Math.max(1, edgeCount),
                })
              }
            >
              ‹
            </button>
            <button
              className={buttonClass}
              onClick={() =>
                setSpec({
                  edge: ((spec?.edge ?? 0) + 1) % Math.max(1, edgeCount),
                })
              }
            >
              ›
            </button>
          </div>
        </div>
      )}

      <h3 className="font-bold mt-2">{t("warning.title")}</h3>
      <p className="text-xs">{t("warning.help")}</p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={warningSettings.enabled}
          onChange={(e) => setWarningSettings({ enabled: e.target.checked })}
        />
        {t("warning.enabled")}
      </label>
      <Field label={t("warning.layers")}>
        <select
          className={inputClass}
          value={warningSettings.layers}
          onChange={(e) =>
            setWarningSettings({
              layers: e.target.value === "double" ? "double" : "single",
            })
          }
        >
          <option value="single">{t("warning.single")}</option>
          <option value="double">{t("warning.double")}</option>
        </select>
      </Field>
    </>
  );
}
