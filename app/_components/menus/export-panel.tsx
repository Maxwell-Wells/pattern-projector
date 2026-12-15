"use client";

/**
 * Export panel (AFT-05): true-scale PDF, tiled PDF (Letter/A4), SVG (mm),
 * DXF (AAMA layers) and a layout image of the pieces as currently arranged.
 * Exports are personal copies; the designer's copyright is always kept (D#26).
 */
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { usePieces } from "@/_hooks/use-pieces";
import { useOptionalSeams } from "@/_hooks/use-seams";
import { withCutLine } from "@/_lib/pieces/seam";
import { Layers } from "@/_lib/layers";
import { StitchSettings } from "@/_lib/interfaces/stitch-settings";
import { buildExportModel, fitsPdfPage } from "@/_lib/export/scene";
import { buildSvg } from "@/_lib/export/svg";
import { buildDxf } from "@/_lib/export/dxf";
import { PaperName } from "@/_lib/export/tiling";
import {
  buildTiledPdf,
  buildTrueScalePdf,
  PdfSource,
  TrueScaleInput,
} from "@/_lib/export/pdf";
import {
  captureRasters,
  detectCopyright,
  downloadBlob,
  renderLayoutPng,
  toRasterClips,
} from "@/_lib/export/browser";

interface Options {
  paper: PaperName;
  orientation: "auto" | "portrait" | "landscape";
  marginMm: number;
  overlapMm: number;
  skipBlank: boolean;
  testSquares: boolean;
  vector: boolean;
  extraCredit: string;
}

const DEFAULTS: Options = {
  paper: "letter",
  orientation: "auto",
  marginMm: 12,
  overlapMm: 10,
  skipBlank: true,
  testSquares: true,
  vector: true,
  extraCredit: "",
};

const key = (name: string) => `exportOptions:${name}`;

const inputClass =
  "p-1.5 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-md dark:bg-black dark:border-gray-600 dark:text-white w-full";
const buttonClass =
  "px-2 py-1.5 text-sm rounded-md border border-gray-400 dark:border-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40 text-left";

type Kind = "pdf" | "tiled" | "svg" | "dxf" | "png";

export default function ExportPanel({
  file,
  stitchSettings,
  layers,
}: {
  file: File | null;
  stitchSettings: StitchSettings;
  layers: Layers;
}) {
  const t = useTranslations("Export");
  const pieces = usePieces();
  const seams = useOptionalSeams();
  const fileName = file?.name ?? "default";
  const [opts, setOpts] = useState<Options>(DEFAULTS);
  const [copyright, setCopyright] = useState<string[]>([]);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key(fileName));
      setOpts({ ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) });
    } catch {
      setOpts(DEFAULTS);
    }
  }, [fileName]);
  useEffect(() => {
    if (file) detectCopyright(file).then(setCopyright);
    else setCopyright([]);
  }, [file]);

  const update = (patch: Partial<Options>) => {
    const next = { ...opts, ...patch };
    setOpts(next);
    try {
      localStorage.setItem(key(fileName), JSON.stringify(next));
    } catch {
      // storage full: the options just aren't remembered
    }
  };

  const base = fileName.replace(/\.(pdf|svg)$/i, "");
  const isPdf = !!file && file.type === "application/pdf";
  const empty = pieces.pieces.length === 0;

  function model(testSquares: boolean) {
    // With a seam allowance on, the cut line is exported as the outline.
    const cut = pieces.pieces.map((p) =>
      withCutLine(p, seams?.geometry.get(p.id)),
    );
    return buildExportModel(cut, {
      patternScale: pieces.patternScale,
      sourceName: fileName,
      testSquares,
      copyright,
      extraCredit: opts.extraCredit,
      exportedAt: new Date(),
    });
  }

  async function pdfInput(
    m: ReturnType<typeof model>,
  ): Promise<TrueScaleInput> {
    const hasRaster = m.pieces.some((p) => p.raster);
    const input: TrueScaleInput = { model: m };
    if (!hasRaster) return input;
    if (isPdf && opts.vector && file) {
      const source: PdfSource = {
        bytes: new Uint8Array(await file.arrayBuffer()),
        stitch: stitchSettings,
        layers,
      };
      input.source = source;
    } else {
      const container = pieces.sourceRef.current;
      if (!container) throw new Error(t("error.noSource"));
      const caps = await captureRasters(
        pieces.pieces,
        container,
        pieces.patternScale,
        300,
      );
      input.rasters = await toRasterClips(caps);
    }
    return input;
  }

  async function run(kind: Kind) {
    setBusy(kind);
    setMessage(null);
    try {
      const m = model(
        kind === "pdf" || kind === "png" ? opts.testSquares : false,
      );
      if (kind === "svg") {
        downloadBlob(buildSvg(m), `${base}-pieces.svg`, "image/svg+xml");
      } else if (kind === "dxf") {
        downloadBlob(buildDxf(m), `${base}-pieces.dxf`, "application/dxf");
      } else if (kind === "png") {
        const caps = pieces.sourceRef.current
          ? await captureRasters(
              pieces.pieces,
              pieces.sourceRef.current,
              pieces.patternScale,
              150,
            )
          : new Map();
        downloadBlob(
          await renderLayoutPng(m, caps),
          `${base}-layout.png`,
          "image/png",
        );
      } else if (kind === "pdf") {
        if (!fitsPdfPage(m)) throw new Error(t("error.tooLarge"));
        const input = await pdfInput(m);
        downloadBlob(
          await buildTrueScalePdf(input),
          `${base}-true-scale.pdf`,
          "application/pdf",
        );
      } else {
        const input = await pdfInput(m);
        const r = await buildTiledPdf(input, {
          paper: opts.paper,
          orientation: opts.orientation,
          marginMm: opts.marginMm,
          overlapMm: opts.overlapMm,
          skipBlank: opts.skipBlank,
        });
        downloadBlob(
          r.bytes,
          `${base}-tiled-${opts.paper}.pdf`,
          "application/pdf",
        );
        setMessage(t("tiledDone", { pages: r.printed.length }));
      }
    } catch (e) {
      console.error(e);
      const msg = e instanceof Error ? e.message : String(e);
      setMessage(
        /encrypt|password/i.test(msg)
          ? t("error.encrypted")
          : t("error.failed", { message: msg }),
      );
    } finally {
      setBusy(null);
    }
  }

  const buttons: { kind: Kind; label: string; help: string }[] = [
    { kind: "pdf", label: t("pdf"), help: t("pdfHelp") },
    { kind: "tiled", label: t("tiled"), help: t("tiledHelp") },
    { kind: "svg", label: t("svg"), help: t("svgHelp") },
    { kind: "dxf", label: t("dxf"), help: t("dxfHelp") },
    { kind: "png", label: t("png"), help: t("pngHelp") },
  ];

  return (
    <menu className="flex flex-col gap-2 p-2 w-80 max-h-[calc(100vh-4rem)] overflow-y-auto items-stretch bg-white dark:bg-black border-b border-r border-gray-200 dark:border-gray-700 text-sm">
      <h2 className="font-bold">{t("title")}</h2>
      <p className="text-xs text-gray-600 dark:text-gray-300">{t("intro")}</p>
      {empty && (
        <p className="text-xs text-red-700 dark:text-red-300">
          {t("noPieces")}
        </p>
      )}
      {pieces.patternScale !== 1 && (
        <p className="text-xs text-red-700 dark:text-red-300">
          {t("scaleWarning", { scale: (pieces.patternScale * 100).toFixed(1) })}
        </p>
      )}

      <fieldset className="flex flex-col gap-1">
        <legend className="text-xs font-medium">{t("options")}</legend>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={opts.testSquares}
            onChange={(e) => update({ testSquares: e.target.checked })}
          />
          {t("testSquares")}
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={opts.vector && isPdf}
            disabled={!isPdf}
            onChange={(e) => update({ vector: e.target.checked })}
          />
          {isPdf ? t("vector") : t("rasterOnly")}
        </label>
        <div className="flex gap-2">
          <label className="flex flex-col text-xs w-full">
            {t("paper")}
            <select
              className={inputClass}
              value={opts.paper}
              onChange={(e) => update({ paper: e.target.value as PaperName })}
            >
              <option value="letter">Letter</option>
              <option value="a4">A4</option>
            </select>
          </label>
          <label className="flex flex-col text-xs w-full">
            {t("orientation")}
            <select
              className={inputClass}
              value={opts.orientation}
              onChange={(e) =>
                update({
                  orientation: e.target.value as Options["orientation"],
                })
              }
            >
              <option value="auto">{t("auto")}</option>
              <option value="portrait">{t("portrait")}</option>
              <option value="landscape">{t("landscape")}</option>
            </select>
          </label>
        </div>
        <div className="flex gap-2">
          <label className="flex flex-col text-xs w-full">
            {t("margin")}
            <input
              type="number"
              min={8}
              max={40}
              className={inputClass}
              value={opts.marginMm}
              onChange={(e) =>
                update({
                  marginMm: Math.min(
                    40,
                    Math.max(8, Number(e.target.value) || 12),
                  ),
                })
              }
            />
          </label>
          <label className="flex flex-col text-xs w-full">
            {t("overlap")}
            <input
              type="number"
              min={0}
              max={40}
              className={inputClass}
              value={opts.overlapMm}
              onChange={(e) =>
                update({
                  overlapMm: Math.min(
                    40,
                    Math.max(0, Number(e.target.value) || 0),
                  ),
                })
              }
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={opts.skipBlank}
            onChange={(e) => update({ skipBlank: e.target.checked })}
          />
          {t("skipBlank")}
        </label>
      </fieldset>

      <fieldset className="flex flex-col gap-1">
        <legend className="text-xs font-medium">{t("credit")}</legend>
        {copyright.length > 0 ? (
          <ul className="text-xs list-disc pl-4" data-testid="export-copyright">
            {copyright.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-gray-600 dark:text-gray-300">
            {t("noCopyright", { file: fileName })}
          </p>
        )}
        <p className="text-xs text-gray-600 dark:text-gray-300">
          {t("creditKept")}
        </p>
        <input
          className={inputClass}
          placeholder={t("extraCredit")}
          value={opts.extraCredit}
          onChange={(e) => update({ extraCredit: e.target.value })}
        />
      </fieldset>

      <div className="flex flex-col gap-1">
        {buttons.map((b) => (
          <button
            key={b.kind}
            type="button"
            className={buttonClass}
            disabled={empty || busy !== null}
            onClick={() => run(b.kind)}
            title={b.help}
          >
            <span className="font-medium">
              {busy === b.kind ? t("working") : b.label}
            </span>
            <span className="block text-xs text-gray-600 dark:text-gray-300">
              {b.help}
            </span>
          </button>
        ))}
      </div>
      {message && (
        <p role="status" className="text-xs">
          {message}
        </p>
      )}
      <p className="text-xs text-gray-600 dark:text-gray-300">
        {t("personal")}
      </p>
    </menu>
  );
}
