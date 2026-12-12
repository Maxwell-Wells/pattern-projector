import {
  ChangeEvent,
  Dispatch,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import StepperInput from "@/_components/stepper-input";
import InlineSelect from "@/_components/inline-select";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import { StitchSettings } from "@/_lib/interfaces/stitch-settings";
import { StitchSettingsAction } from "@/_reducers/stitchSettingsReducer";
import { useTileAssembly } from "@/_hooks/use-tile-assembly";
import { getPageNumbers } from "@/_lib/get-page-numbers";
import {
  computeTileLayout,
  getPageOffset,
  isZeroOffset,
  round,
} from "@/_lib/tile-layout";
import {
  alignByRegistration,
  checkSeams,
  detectRegistrationMarks,
  detectTrim,
  loadPageGeometry,
  overlapForTrim,
  PageGeometry,
  RegistrationMark,
  TrimConsensus,
  trimConsensus,
} from "@/_lib/tile-detect";
import {
  GridGuess,
  guessGrid,
  TextItemLike,
  transposeGuess,
} from "@/_lib/tile-grid-guess";
import { formatPoints, mmToPoints, pointsToMm } from "@/_lib/tile-units";

const MAX_TEXT_PAGES = 200;

type Notice = { key: string; values?: Record<string, string | number> };

/** Number field that keeps what the user is typing until it is a number. */
function NumberStepper({
  label,
  value,
  step,
  digits,
  onChange,
  name,
}: {
  label: string;
  value: number;
  step: number;
  digits: number;
  onChange: (value: number) => void;
  name: string;
}) {
  const [draft, setDraft] = useState(value.toFixed(digits));
  useEffect(() => {
    setDraft((d) => (Number(d) === value ? d : value.toFixed(digits)));
  }, [value, digits]);
  return (
    <StepperInput
      inputClassName="w-20"
      label={label}
      name={name}
      value={draft}
      handleChange={(e: ChangeEvent<HTMLInputElement>) => {
        const text = e.target.value.replace(/[^\d.\-]/g, "");
        setDraft(text);
        const n = Number(text);
        if (text !== "" && text !== "-" && Number.isFinite(n)) onChange(n);
      }}
      onStep={(delta) => onChange(round(value + delta, digits))}
      step={step}
    />
  );
}

export default function TileAssemblyPanel({
  stitchSettings,
  dispatchStitchSettings,
  pageCount,
}: {
  stitchSettings: StitchSettings;
  dispatchStitchSettings: Dispatch<StitchSettingsAction>;
  pageCount: number;
}) {
  const typed = useTranslations("TileAssembly");
  // Keys of automatic actions and notices are chosen at run time.
  const t = typed as unknown as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const {
    pdf,
    selectedPage,
    setSelectedPage,
    setPicking,
    showSeams,
    setShowSeams,
    seamReports,
    setSeamReports,
    history,
    setHistory,
  } = useTileAssembly();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [trimResult, setTrimResult] = useState<TrimConsensus | null>(null);
  const [clipToTrim, setClipToTrim] = useState(true);
  const [gridGuess, setGridGuess] = useState<GridGuess | null>(null);
  const [stepMm, setStepMm] = useState(0.5);
  const geometry = useRef(new Map<number, PageGeometry>());
  const geometryPdf = useRef<unknown>(null);

  useEffect(() => {
    setPicking(true);
    return () => setPicking(false);
  }, [setPicking]);

  const pages = getPageNumbers(stitchSettings.pageRange, pageCount);
  const uniquePages = Array.from(new Set(pages.filter((p) => p > 0)));

  const loadGeometry = useCallback(
    async (list: number[]) => {
      if (!pdf) return new Map<number, PageGeometry>();
      if (geometryPdf.current !== pdf) {
        geometry.current = new Map();
        geometryPdf.current = pdf;
      }
      const result = new Map<number, PageGeometry>();
      for (const p of list) {
        let g = geometry.current.get(p);
        if (!g) {
          g = await loadPageGeometry(await pdf.getPage(p));
          geometry.current.set(p, g);
        }
        result.set(p, g);
      }
      return result;
    },
    [pdf],
  );

  function remember(label: string) {
    setHistory([...history, { label, settings: stitchSettings }].slice(-10));
  }

  function undo() {
    const last = history[history.length - 1];
    if (!last) return;
    dispatchStitchSettings({ type: "set", stitchSettings: last.settings });
    setHistory(history.slice(0, -1));
    setNotice({ key: "undone", values: { action: t(last.label) } });
  }

  async function run(name: string, task: () => Promise<void>) {
    setBusy(name);
    setNotice(null);
    try {
      await task();
    } catch (e) {
      console.error(e);
      setNotice({ key: "failed" });
    } finally {
      setBusy(null);
    }
  }

  // Seam check: re-run whenever the layout changes while the overlay is on.
  const settingsKey = JSON.stringify([
    stitchSettings.pageRange,
    stitchSettings.lineCount,
    stitchSettings.lineDirection,
    stitchSettings.edgeInsets,
    stitchSettings.pageOffsets,
    stitchSettings.trim,
    pageCount,
  ]);
  useEffect(() => {
    if (!showSeams || !pdf || pageCount === 0) return;
    let cancelled = false;
    const list = Array.from(
      new Set(
        getPageNumbers(stitchSettings.pageRange, pageCount).filter(
          (p) => p > 0,
        ),
      ),
    );
    loadGeometry(list)
      .then((geo) => {
        if (cancelled) return;
        const layout = computeTileLayout(
          getPageNumbers(stitchSettings.pageRange, pageCount),
          (p) => geo.get(p),
          stitchSettings,
        );
        setSeamReports(checkSeams(layout, geo));
      })
      .catch(console.error);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsKey, showSeams, pdf, loadGeometry, setSeamReports]);

  function detectOverlap() {
    run("detectOverlap", async () => {
      const geo = await loadGeometry(uniquePages);
      const result = trimConsensus(
        uniquePages.map((p) => ({
          page: p,
          detection: detectTrim(geo.get(p)!),
        })),
      );
      setTrimResult(result);
      if (!result) {
        setNotice({ key: "noTrim" });
      }
    });
  }

  function applyTrim(result: TrimConsensus) {
    remember("detectOverlap");
    const overlap = overlapForTrim(result.margins);
    const m = result.margins;
    dispatchStitchSettings({
      type: "set",
      stitchSettings: {
        ...stitchSettings,
        edgeInsets: {
          horizontal: round(overlap.horizontal),
          vertical: round(overlap.vertical),
        },
        trim: clipToTrim
          ? {
              top: round(m.top),
              right: round(m.right),
              bottom: round(m.bottom),
              left: round(m.left),
            }
          : null,
      },
    });
    setShowSeams(true);
    setTrimResult(null);
    setNotice({
      key: "trimApplied",
      values: {
        horizontal: formatPoints(overlap.horizontal),
        vertical: formatPoints(overlap.vertical),
      },
    });
  }

  function alignMarks() {
    run("alignMarks", async () => {
      const geo = await loadGeometry(uniquePages);
      const marks = new Map<number, RegistrationMark[]>();
      let total = 0;
      for (const p of uniquePages) {
        const found = detectRegistrationMarks(geo.get(p)!);
        marks.set(p, found);
        total += found.length;
      }
      if (total === 0) {
        setNotice({ key: "noMarks" });
        return;
      }
      const layout = computeTileLayout(
        pages,
        (p) => geo.get(p),
        stitchSettings,
      );
      const result = alignByRegistration(layout, marks);
      if (result.offsets.size === 0) {
        setNotice({ key: "marksUnmatched", values: { marks: total } });
        return;
      }
      remember("alignMarks");
      const pageOffsets = { ...(stitchSettings.pageOffsets ?? {}) };
      let moved = 0;
      let largest = 0;
      for (const [page, o] of result.offsets) {
        const old = getPageOffset(stitchSettings, page);
        const next = {
          x: round(o.x, 3),
          y: round(o.y, 3),
          rotation: o.rotation,
        };
        const change = Math.hypot(next.x - old.x, next.y - old.y);
        if (change > 0.001) moved++;
        largest = Math.max(largest, change);
        if (isZeroOffset(next)) delete pageOffsets[String(page)];
        else pageOffsets[String(page)] = next;
      }
      dispatchStitchSettings({
        type: "set",
        stitchSettings: { ...stitchSettings, pageOffsets },
      });
      setShowSeams(true);
      const residual = Math.max(0, ...result.seams.map((s) => s.residual));
      setNotice({
        key: "marksAligned",
        values: {
          marks: total,
          joins: result.seams.length,
          allJoins: result.seams.length + result.unmatched.length,
          moved,
          largest: formatPoints(largest),
          residual: formatPoints(residual),
        },
      });
    });
  }

  function guess() {
    run("guessGrid", async () => {
      if (!pdf) return;
      const texts: TextItemLike[][] = [];
      const count = Math.min(pdf.numPages, MAX_TEXT_PAGES);
      for (let p = 1; p <= count; p++) {
        const content = await (await pdf.getPage(p)).getTextContent();
        texts.push(content.items.filter((i) => "str" in i) as TextItemLike[]);
      }
      const result = guessGrid(texts);
      setGridGuess(result);
      if (!result) setNotice({ key: "noGrid" });
    });
  }

  function applyGrid(g: GridGuess) {
    remember("guessGrid");
    dispatchStitchSettings({
      type: "set",
      stitchSettings: {
        ...stitchSettings,
        pageRange: g.pageRange,
        lineCount: g.lineCount,
        lineDirection: g.lineDirection,
      },
    });
    setGridGuess(null);
    setNotice({
      key: "gridApplied",
      values: { rows: g.rows, cols: g.cols },
    });
  }

  const page =
    selectedPage !== null && uniquePages.includes(selectedPage)
      ? selectedPage
      : null;
  const offset = page !== null ? getPageOffset(stitchSettings, page) : null;
  function setOffset(
    change: Partial<{ x: number; y: number; rotation: number }>,
  ) {
    if (page === null || offset === null) return;
    dispatchStitchSettings({
      type: "set-page-offset",
      page,
      offset: { ...offset, ...change },
    });
  }
  const adjustedCount = Object.values(stitchSettings.pageOffsets ?? {}).filter(
    (o) => !isZeroOffset(o),
  ).length;
  const misaligned = seamReports.filter((r) => r.status === "misaligned");
  const measured = seamReports.filter((r) => r.status !== "unknown");

  const smallButton = "!px-2 !py-1 text-xs";
  const sectionTitle =
    "text-sm font-semibold text-gray-900 dark:text-white mt-1";
  const note = "text-xs text-gray-700 dark:text-gray-300 w-full";

  return (
    <div className="flex flex-col gap-2 w-full border-t border-gray-300 dark:border-gray-600 pt-2">
      <h3 className={sectionTitle}>{t("autoTitle")}</h3>
      <div className="flex flex-wrap gap-1">
        <Button className={smallButton} onClick={guess}>
          {busy === "guessGrid" ? t("working") : t("guessGrid")}
        </Button>
        <Button className={smallButton} onClick={detectOverlap}>
          {busy === "detectOverlap" ? t("working") : t("detectOverlap")}
        </Button>
        <Button className={smallButton} onClick={alignMarks}>
          {busy === "alignMarks" ? t("working") : t("alignMarks")}
        </Button>
      </div>

      {gridGuess && (
        <div className={note} role="status">
          <p>
            {t(gridGuess.method === "map" ? "gridFromMap" : "gridFromLabels", {
              rows: gridGuess.rows,
              cols: gridGuess.cols,
              examples: Array.from(gridGuess.labels.values())
                .slice(0, 3)
                .join(", "),
            })}
          </p>
          <p>{t("gridRange", { range: gridGuess.pageRange })}</p>
          {gridGuess.skippedPages.length > 0 && (
            <p>
              {t("gridSkipped", { pages: gridGuess.skippedPages.join(", ") })}
            </p>
          )}
          {gridGuess.conflicts.length > 0 && (
            <p>
              {t("gridConflicts", { pages: gridGuess.conflicts.join(", ") })}
            </p>
          )}
          <div className="flex gap-1 mt-1">
            <Button
              className={smallButton}
              style={ButtonStyle.FILLED}
              onClick={() => applyGrid(gridGuess)}
            >
              {t("apply")}
            </Button>
            <Button
              className={smallButton}
              onClick={() => setGridGuess(transposeGuess(gridGuess))}
            >
              {t("swap")}
            </Button>
            <Button className={smallButton} onClick={() => setGridGuess(null)}>
              {t("dismiss")}
            </Button>
          </div>
        </div>
      )}

      {trimResult && (
        <div className={note} role="status">
          <p>
            {t(
              trimResult.method === "border" ? "foundBorder" : "foundCropMarks",
              {
                found: trimResult.detectedPages.length,
                checked: trimResult.checkedPages.length,
              },
            )}
          </p>
          <p>
            {t("margins", {
              top: formatPoints(trimResult.margins.top),
              right: formatPoints(trimResult.margins.right),
              bottom: formatPoints(trimResult.margins.bottom),
              left: formatPoints(trimResult.margins.left),
            })}
          </p>
          <p>
            {t("overlapWillBe", {
              horizontal: formatPoints(
                overlapForTrim(trimResult.margins).horizontal,
              ),
              vertical: formatPoints(
                overlapForTrim(trimResult.margins).vertical,
              ),
            })}
          </p>
          {trimResult.spread > 1 && (
            <p className="font-semibold">
              {t("pagesDiffer", { spread: formatPoints(trimResult.spread) })}
            </p>
          )}
          <label className="flex gap-1 items-center mt-1">
            <input
              type="checkbox"
              checked={clipToTrim}
              onChange={(e) => setClipToTrim(e.target.checked)}
            />
            {t("clipToTrim")}
          </label>
          <div className="flex gap-1 mt-1">
            <Button
              className={smallButton}
              style={ButtonStyle.FILLED}
              onClick={() => applyTrim(trimResult)}
            >
              {t("apply")}
            </Button>
            <Button className={smallButton} onClick={() => setTrimResult(null)}>
              {t("dismiss")}
            </Button>
          </div>
        </div>
      )}

      {notice && (
        <p className={note} role="status">
          {t(notice.key, notice.values)}
        </p>
      )}

      {stitchSettings.trim && (
        <div className={`${note} flex items-center justify-between gap-1`}>
          <span>
            {t("trimActive", {
              top: formatPoints(stitchSettings.trim.top),
              left: formatPoints(stitchSettings.trim.left),
            })}
          </span>
          <Button
            className={smallButton}
            onClick={() => {
              remember("removeTrim");
              dispatchStitchSettings({ type: "set-trim", trim: null });
            }}
          >
            {t("removeTrim")}
          </Button>
        </div>
      )}

      {history.length > 0 && (
        <Button className={smallButton} onClick={undo}>
          {t("undo", { action: t(history[history.length - 1].label) })}
        </Button>
      )}

      <label className="flex gap-2 items-center text-sm text-gray-900 dark:text-white">
        <input
          type="checkbox"
          checked={showSeams}
          onChange={(e) => setShowSeams(e.target.checked)}
        />
        {t("showSeams")}
      </label>
      {showSeams && measured.length > 0 && (
        <p className={note} role="status">
          {misaligned.length === 0
            ? t("seamsOk", { joins: measured.length })
            : t("seamsMisaligned", {
                count: misaligned.length,
                joins: measured.length,
                list: misaligned
                  .map((r) => `${r.a}–${r.b}: ${formatPoints(r.median)}`)
                  .join(", "),
              })}
        </p>
      )}

      <h3 className={sectionTitle}>{t("adjustTitle")}</h3>
      <div className="flex gap-2 items-center">
        <label
          htmlFor="tile-page"
          className="text-sm text-gray-900 dark:text-white"
        >
          {t("page")}
        </label>
        <InlineSelect
          id="tile-page"
          name="tile-page"
          value={page === null ? "" : String(page)}
          options={[
            { value: "", label: "–" },
            ...uniquePages.map((p) => ({
              value: String(p),
              label: String(p),
            })),
          ]}
          handleChange={(e) =>
            setSelectedPage(
              e.target.value === "" ? null : Number(e.target.value),
            )
          }
        />
      </div>
      <p className={note}>{t("clickHint")}</p>
      {page !== null && offset !== null && (
        <>
          <div className="flex gap-2 items-center">
            <label
              htmlFor="tile-step"
              className="text-sm text-gray-900 dark:text-white"
            >
              {t("step")}
            </label>
            <InlineSelect
              id="tile-step"
              name="tile-step"
              value={String(stepMm)}
              options={[0.1, 0.5, 1, 5].map((s) => ({
                value: String(s),
                label: `${s} mm`,
              }))}
              handleChange={(e) => setStepMm(Number(e.target.value))}
            />
          </div>
          <NumberStepper
            name="tile-x"
            label={t("moveRight")}
            value={round(pointsToMm(offset.x), 2)}
            step={stepMm}
            digits={2}
            onChange={(mm) => setOffset({ x: round(mmToPoints(mm), 3) })}
          />
          <NumberStepper
            name="tile-y"
            label={t("moveDown")}
            value={round(pointsToMm(offset.y), 2)}
            step={stepMm}
            digits={2}
            onChange={(mm) => setOffset({ y: round(mmToPoints(mm), 3) })}
          />
          <NumberStepper
            name="tile-rotation"
            label={t("rotate")}
            value={offset.rotation}
            step={0.05}
            digits={2}
            onChange={(deg) =>
              setOffset({ rotation: Math.max(-5, Math.min(5, deg)) })
            }
          />
          <Button
            className={smallButton}
            onClick={() => setOffset({ x: 0, y: 0, rotation: 0 })}
          >
            {t("resetPage")}
          </Button>
        </>
      )}
      {adjustedCount > 0 && (
        <div className={`${note} flex items-center justify-between gap-1`}>
          <span>{t("adjustedPages", { count: adjustedCount })}</span>
          <Button
            className={smallButton}
            onClick={() => {
              remember("resetAll");
              dispatchStitchSettings({ type: "reset-page-offsets" });
            }}
          >
            {t("resetAll")}
          </Button>
        </div>
      )}
    </div>
  );
}
