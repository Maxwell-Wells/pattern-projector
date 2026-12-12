"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "navigation";

import { Point } from "@/_lib/point";
import {
  LensMode,
  PhotoCalibration,
  imageToWorld,
  worldToImage,
} from "@/_lib/digitize/calibration";
import {
  SHEET_PAPERS,
  sheetMarkers,
  sheetSpec,
} from "@/_lib/digitize/fiducials";
import { buildCalibrationSheetPdf } from "@/_lib/digitize/sheet-pdf";
import {
  PhotoState,
  RefPoint,
  SavedMarks,
  UNITS,
  Unit,
  formatUnit,
  marksKey,
  parseUnit,
  resolveRefs,
} from "@/_lib/digitize/model";
import {
  DEFAULT_TRACE,
  RectifyOutput,
  TraceOptions,
} from "@/_lib/digitize/pipeline";
import { buildDigitizedSvg } from "@/_lib/digitize/svg-export";
import {
  canvasToUrl,
  fileToRgba,
  rgbaToCanvas,
  rgbaToJpegDataUrl,
} from "@/_lib/digitize/browser";
import { putHandoff } from "@/_lib/digitize/handoff";
import { useDigitizeWorker } from "@/_hooks/use-digitize-worker";
import PhotoView from "@/_components/digitize/photo-view";
import CameraCapture from "@/_components/digitize/camera-capture";
import TraceEditor, { TraceDoc } from "@/_components/digitize/trace-editor";
import { RgbaImage } from "@/_lib/digitize/raster";
import { Link } from "navigation";

type Step = "photos" | "reference" | "rectify" | "trace" | "save";
const STEPS: Step[] = ["photos", "reference", "rectify", "trace", "save"];

const btn =
  "px-3 py-1.5 rounded-lg border-2 border-purple-700 text-sm disabled:opacity-40 hover:bg-purple-700 hover:text-white";
const btnOn =
  "px-3 py-1.5 rounded-lg border-2 border-purple-700 bg-purple-700 text-white text-sm disabled:opacity-40";
const field =
  "p-1.5 bg-gray-50 border border-gray-300 rounded-lg text-sm dark:bg-black dark:border-gray-600";

interface Rectified extends RectifyOutput {
  url: string;
  widthMm: number;
  heightMm: number;
}

export default function DigitizePage() {
  const t = useTranslations("DigitizePage");
  const router = useRouter();
  const run = useDigitizeWorker();

  const [step, setStep] = useState<Step>("photos");
  const [photos, setPhotos] = useState<PhotoState[]>([]);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const nextId = useRef(1);
  const [camera, setCamera] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [unit, setUnit] = useState<Unit>("in");
  const [gridSpacing, setGridSpacing] = useState("1");
  const [paper, setPaper] = useState<keyof typeof SHEET_PAPERS>("A4");
  const [lensMode, setLensMode] = useState<LensMode>("none");
  const [lineMode, setLineMode] = useState(false);
  const [sharing, setSharing] = useState<
    | { stage: "here"; sourceId: number }
    | { stage: "there"; sourceId: number; here: Point }
    | null
  >(null);

  const [cals, setCals] = useState<Map<number, PhotoCalibration | null>>(
    new Map(),
  );

  const [dpi, setDpi] = useState("150");
  const [rectified, setRectified] = useState<Rectified | null>(null);

  const [traceOptions, setTraceOptions] = useState<TraceOptions>(DEFAULT_TRACE);
  const [doc, setDocState] = useState<TraceDoc>({
    paths: [],
    notches: [],
    grainline: null,
  });
  const [history, setHistory] = useState<TraceDoc[]>([]);
  const [includePhoto, setIncludePhoto] = useState(true);
  const [fileName, setFileName] = useState("digitized-pattern");

  const current = photos.find((p) => p.id === currentId) ?? null;
  const viewPhoto =
    sharing?.stage === "there"
      ? photos.find((p) => p.id === sharing.sourceId) ?? current
      : current;
  const unitMm = UNITS[unit];
  const spacingMm = (parseUnit(gridSpacing, unit) ?? unitMm) || 25.4;

  /* ---------------- photos ---------------- */

  const addImage = useCallback(
    async (image: RgbaImage, name: string, key: string) => {
      const url = await canvasToUrl(rgbaToCanvas(image));
      const id = nextId.current++;
      let saved: SavedMarks | null = null;
      try {
        const raw = localStorage.getItem(marksKey(key));
        saved = raw ? JSON.parse(raw) : null;
      } catch {}
      const photo: PhotoState = {
        id,
        name,
        key,
        image,
        url,
        mode: saved?.mode ?? "grid",
        refs: (saved?.refs ?? []).map((r, i) => ({ ...r, id: r.id ?? i })),
        lines: saved?.lines ?? [],
        sheetOffset: saved?.sheetOffset ?? { x: 0, y: 0 },
      };
      // Shared references point at photo ids, which change between sessions.
      photo.refs = photo.refs.filter((r) => !r.shared);
      setPhotos((ps) => [...ps, photo]);
      setCurrentId((c) => c ?? id);
    },
    [],
  );

  async function onFiles(files: FileList | null) {
    if (!files) return;
    setMessage(null);
    for (const file of Array.from(files)) {
      try {
        const image = await fileToRgba(file);
        await addImage(image, file.name, `${file.name}:${file.size}`);
      } catch {
        setMessage(t("cannotRead", { name: file.name }));
      }
    }
  }

  function updatePhoto(id: number, patch: Partial<PhotoState>) {
    setPhotos((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function removePhoto(id: number) {
    setPhotos((ps) => ps.filter((p) => p.id !== id));
    setCurrentId((c) => (c === id ? null : c));
    setRectified(null);
  }

  // Remember marked points (never the pixels) so work isn't lost on reload.
  useEffect(() => {
    for (const p of photos) {
      const saved: SavedMarks = {
        mode: p.mode,
        refs: p.refs,
        lines: p.lines,
        sheetOffset: p.sheetOffset,
      };
      try {
        localStorage.setItem(marksKey(p.key), JSON.stringify(saved));
      } catch {}
    }
  }, [photos]);

  useEffect(() => {
    if (currentId === null && photos.length > 0) setCurrentId(photos[0].id);
  }, [photos, currentId]);

  /* ---------------- calibration (live) ---------------- */

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const next = new Map<number, PhotoCalibration | null>();
      for (const p of photos) {
        const references = resolveRefs(p, next);
        if (references.length < 4) {
          next.set(p.id, null);
          continue;
        }
        try {
          const cal = await run<PhotoCalibration | null>({
            op: "calibrate",
            req: {
              width: p.image.width,
              height: p.image.height,
              references,
              lines: p.lines,
              lensMode,
            },
          });
          next.set(p.id, cal);
        } catch {
          next.set(p.id, null);
        }
        if (cancelled) return;
      }
      if (!cancelled) setCals(next);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [photos, lensMode, run]);

  /* ---------------- reference clicks ---------------- */

  function addRef(photo: PhotoState, p: Point) {
    const cal = cals.get(photo.id) ?? null;
    let world: Point | null = null;
    if (photo.mode === "sheet") {
      const markers = sheetMarkers(sheetSpec(paper));
      const m = markers[photo.refs.length];
      if (m) {
        world = {
          x: m.centre.x + photo.sheetOffset.x,
          y: m.centre.y + photo.sheetOffset.y,
        };
      }
    } else if (cal) {
      const w = imageToWorld(cal, p);
      world = {
        x: Math.round(w.x / spacingMm) * spacingMm,
        y: Math.round(w.y / spacingMm) * spacingMm,
      };
    }
    const ref: RefPoint = {
      id: Date.now() + photo.refs.length,
      image: p,
      world,
    };
    updatePhoto(photo.id, { refs: [...photo.refs, ref] });
  }

  function onReferenceClick(p: Point) {
    if (!current) return;
    if (sharing) {
      if (sharing.stage === "here") {
        setSharing({ stage: "there", sourceId: sharing.sourceId, here: p });
      } else {
        const ref: RefPoint = {
          id: Date.now(),
          image: sharing.here,
          world: null,
          shared: { photoId: sharing.sourceId, image: p },
        };
        updatePhoto(current.id, { refs: [...current.refs, ref] });
        setSharing(null);
      }
      return;
    }
    if (lineMode && current.mode === "grid") {
      const lines = current.lines.map((l) => l.slice());
      if (lines.length === 0) lines.push([]);
      lines[lines.length - 1].push(p);
      updatePhoto(current.id, { lines });
      return;
    }
    addRef(current, p);
  }

  async function detect() {
    if (!current) return;
    setBusy(true);
    setMessage(null);
    try {
      const found = await run<{ image: Point; world: Point }[] | null>({
        op: "detectSheet",
        image: current.image,
        spec: sheetSpec(paper),
        offset: current.sheetOffset,
      });
      if (!found) {
        setMessage(t("sheetNotFound"));
      } else {
        updatePhoto(current.id, {
          refs: found.map((f, i) => ({
            id: i,
            image: f.image,
            world: f.world,
          })),
        });
        setMessage(t("sheetFound"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function downloadSheet() {
    const bytes = await buildCalibrationSheetPdf(sheetSpec(paper));
    download(
      new Blob([bytes], { type: "application/pdf" }),
      `calibration-sheet-${paper}.pdf`,
    );
  }

  /* ---------------- rectify ---------------- */

  async function rectify() {
    setBusy(true);
    setMessage(null);
    try {
      const usable = photos
        .map((p) => ({ p, refs: resolveRefs(p, cals) }))
        .filter((x) => x.refs.length >= 4);
      if (usable.length === 0) {
        setMessage(t("needPoints"));
        return;
      }
      const out = await run<RectifyOutput | null>({
        op: "rectify",
        photos: usable.map((x) => ({
          image: x.p.image,
          references: x.refs,
          lines: x.p.lines,
          lensMode,
        })),
        dpi: Math.max(30, Number(dpi) || 150),
      });
      if (!out) {
        setMessage(t("rectifyFailed"));
        return;
      }
      const url = await canvasToUrl(rgbaToCanvas(out.image), "image/png");
      if (rectified) URL.revokeObjectURL(rectified.url);
      setRectified({
        ...out,
        url,
        widthMm: out.image.width / (out.dpi / 25.4),
        heightMm: out.image.height / (out.dpi / 25.4),
      });
      setDocState({ paths: [], notches: [], grainline: null });
      setHistory([]);
    } catch (e) {
      setMessage(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  /* ---------------- trace ---------------- */

  const commitDoc = useCallback((d: TraceDoc) => {
    setDocState((prev) => {
      setHistory((h) => [...h.slice(-30), prev]);
      return d;
    });
  }, []);

  async function trace() {
    if (!rectified) return;
    setBusy(true);
    try {
      const paths = await run<TraceDoc["paths"]>({
        op: "trace",
        image: rectified.image,
        dpi: rectified.dpi,
        bounds: {
          x: 0,
          y: 0,
          width: rectified.widthMm,
          height: rectified.heightMm,
        },
        options: traceOptions,
      });
      commitDoc({ ...doc, paths });
    } catch (e) {
      setMessage(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  /* ---------------- save ---------------- */

  function buildSvg(): string | null {
    if (!rectified) return null;
    return buildDigitizedSvg({
      widthMm: rectified.widthMm,
      heightMm: rectified.heightMm,
      imageHref: includePhoto ? rgbaToJpegDataUrl(rectified.image) : null,
      paths: doc.paths,
      notches: doc.notches,
      grainline: doc.grainline,
    });
  }

  function saveName() {
    return `${fileName.trim().replace(/[^\w\- ]+/g, "") || "digitized-pattern"}.svg`;
  }

  function downloadSvg() {
    const svg = buildSvg();
    if (svg) download(new Blob([svg], { type: "image/svg+xml" }), saveName());
  }

  async function openInProjector() {
    const svg = buildSvg();
    if (!svg) return;
    await putHandoff(saveName(), svg);
    router.push("/calibrate?digitized=1");
  }

  /* ---------------- render ---------------- */

  const photoCal = current ? cals.get(current.id) ?? null : null;
  const readyPhotos = photos.filter((p) => resolveRefs(p, cals).length >= 4);
  const photoRefs = current ? resolveRefs(current, cals) : [];
  const lattice = useMemo(() => {
    if (!current || !photoCal || current.mode !== "grid") return [];
    const refs = photoRefs;
    if (refs.length === 0) return [];
    const xs = refs.map((r) => r.world.x);
    const ys = refs.map((r) => r.world.y);
    const x0 = Math.floor(Math.min(...xs) / spacingMm) * spacingMm;
    const x1 = Math.ceil(Math.max(...xs) / spacingMm) * spacingMm;
    const y0 = Math.floor(Math.min(...ys) / spacingMm) * spacingMm;
    const y1 = Math.ceil(Math.max(...ys) / spacingMm) * spacingMm;
    if ((x1 - x0) / spacingMm > 60 || (y1 - y0) / spacingMm > 60) return [];
    const lines: Point[][] = [];
    const N = 24;
    for (let x = x0; x <= x1 + 1e-6; x += spacingMm) {
      lines.push(
        Array.from({ length: N + 1 }, (_, i) =>
          worldToImage(photoCal, { x, y: y0 + ((y1 - y0) * i) / N }),
        ),
      );
    }
    for (let y = y0; y <= y1 + 1e-6; y += spacingMm) {
      lines.push(
        Array.from({ length: N + 1 }, (_, i) =>
          worldToImage(photoCal, { x: x0 + ((x1 - x0) * i) / N, y }),
        ),
      );
    }
    return lines.filter((l) => l.every((p) => Number.isFinite(p.x)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, photoCal, spacingMm, photos]);

  return (
    <main className="p-4 h-full overflow-y-auto bg-white dark:bg-black text-black dark:text-white">
      <nav className="flex items-center justify-between mb-3 gap-2 flex-wrap">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <div className="flex gap-1 flex-wrap">
          {STEPS.map((s, i) => (
            <button
              key={s}
              type="button"
              className={step === s ? btnOn : btn}
              onClick={() => {
                setStep(s);
                setMessage(null);
              }}
            >
              {i + 1}. {t(`steps.${s}`)}
            </button>
          ))}
        </div>
        <Link href="/" className="text-purple-700 underline text-sm">
          {t("back")}
        </Link>
      </nav>
      <p className="text-xs text-gray-500 mb-2">{t("privacy")}</p>
      {message && (
        <p
          role="status"
          className="mb-2 p-2 rounded bg-yellow-100 text-yellow-900 text-sm"
        >
          {message}
        </p>
      )}

      {step === "photos" && (
        <section className="flex flex-col gap-3 max-w-3xl">
          <p>{t("photosHelp")}</p>
          <div className="flex gap-2 flex-wrap">
            <label className={btnOn + " cursor-pointer"}>
              {t("addPhotos")}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                data-testid="photo-input"
                onChange={(e) => {
                  onFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              className={btn}
              onClick={() => setCamera(true)}
            >
              {t("takePhoto")}
            </button>
            <button type="button" className={btn} onClick={downloadSheet}>
              {t("downloadSheet")}
            </button>
            <select
              className={field}
              value={paper}
              aria-label={t("paper")}
              onChange={(e) =>
                setPaper(e.target.value as keyof typeof SHEET_PAPERS)
              }
            >
              {Object.keys(SHEET_PAPERS).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <p className="text-sm text-gray-500">{t("sheetHelp")}</p>
          <ul className="flex gap-2 flex-wrap">
            {photos.map((p) => (
              <li key={p.id} className="border rounded-lg p-1 w-40 text-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.url}
                  alt={p.name}
                  className="w-full h-24 object-cover rounded"
                />
                <div className="truncate">{p.name}</div>
                <div className="text-gray-500">
                  {p.image.width} x {p.image.height}
                </div>
                <button
                  type="button"
                  className="text-red-700 underline"
                  onClick={() => removePhoto(p.id)}
                >
                  {t("removePhoto")}
                </button>
              </li>
            ))}
          </ul>
          {photos.length > 0 && (
            <button
              type="button"
              className={btnOn + " self-start"}
              onClick={() => setStep("reference")}
            >
              {t("next")}
            </button>
          )}
        </section>
      )}

      {step === "reference" && (
        <section className="grid gap-3 md:grid-cols-[22rem_1fr] h-[78vh]">
          <div className="overflow-y-auto flex flex-col gap-2 text-sm pr-1">
            {photos.length === 0 && <p>{t("noPhotos")}</p>}
            <div className="flex gap-1 flex-wrap">
              {photos.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  className={p.id === currentId ? btnOn : btn}
                  onClick={() => {
                    setCurrentId(p.id);
                    setSharing(null);
                  }}
                >
                  {i + 1}
                  {cals.get(p.id) ?? null ? " ✓" : ""}
                </button>
              ))}
            </div>
            {current && (
              <>
                <div className="flex gap-1">
                  {(["grid", "sheet"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={current.mode === m ? btnOn : btn}
                      onClick={() => updatePhoto(current.id, { mode: m })}
                    >
                      {t(`mode.${m}`)}
                    </button>
                  ))}
                </div>
                <p className="text-gray-500">{t(`modeHelp.${current.mode}`)}</p>
                {current.mode === "grid" ? (
                  <div className="flex gap-2 items-center flex-wrap">
                    <label className="flex gap-1 items-center">
                      {t("unit")}
                      <select
                        className={field}
                        value={unit}
                        onChange={(e) => setUnit(e.target.value as Unit)}
                      >
                        {Object.keys(UNITS).map((u) => (
                          <option key={u}>{u}</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex gap-1 items-center">
                      {t("gridSpacing")}
                      <input
                        className={field + " w-16"}
                        value={gridSpacing}
                        onChange={(e) => setGridSpacing(e.target.value)}
                      />
                    </label>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="flex gap-2 items-center flex-wrap">
                      <select
                        className={field}
                        value={paper}
                        onChange={(e) =>
                          setPaper(e.target.value as keyof typeof SHEET_PAPERS)
                        }
                      >
                        {Object.keys(SHEET_PAPERS).map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                      <label className="flex gap-1 items-center">
                        {t("offsetX")}
                        <input
                          className={field + " w-16"}
                          defaultValue={current.sheetOffset.x}
                          key={`ox${current.id}`}
                          onBlur={(e) =>
                            updatePhoto(current.id, {
                              sheetOffset: {
                                ...current.sheetOffset,
                                x: Number(e.target.value) || 0,
                              },
                            })
                          }
                        />
                      </label>
                      <label className="flex gap-1 items-center">
                        {t("offsetY")}
                        <input
                          className={field + " w-16"}
                          defaultValue={current.sheetOffset.y}
                          key={`oy${current.id}`}
                          onBlur={(e) =>
                            updatePhoto(current.id, {
                              sheetOffset: {
                                ...current.sheetOffset,
                                y: Number(e.target.value) || 0,
                              },
                            })
                          }
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      className={btnOn}
                      onClick={detect}
                      disabled={busy}
                    >
                      {busy ? t("working") : t("detectSheet")}
                    </button>
                  </div>
                )}
                {current.mode === "grid" && (
                  <div className="flex gap-1 flex-wrap">
                    <button
                      type="button"
                      className={lineMode ? btnOn : btn}
                      onClick={() => {
                        setLineMode(!lineMode);
                        setSharing(null);
                      }}
                    >
                      {t("lineMode")}
                    </button>
                    {lineMode && (
                      <button
                        type="button"
                        className={btn}
                        onClick={() =>
                          updatePhoto(current.id, {
                            lines: [...current.lines, []],
                          })
                        }
                      >
                        {t("newLine")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={btn}
                      onClick={() => updatePhoto(current.id, { lines: [] })}
                      disabled={current.lines.length === 0}
                    >
                      {t("clearLines")}
                    </button>
                  </div>
                )}
                {photos.length > 1 && (
                  <div className="flex gap-1 flex-wrap items-center">
                    <span>{t("sharedWith")}</span>
                    {photos
                      .filter(
                        (p) => p.id !== current.id && (cals.get(p.id) ?? null),
                      )
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={sharing?.sourceId === p.id ? btnOn : btn}
                          onClick={() => {
                            setLineMode(false);
                            setSharing({ stage: "here", sourceId: p.id });
                          }}
                        >
                          {photos.indexOf(p) + 1}
                        </button>
                      ))}
                  </div>
                )}
                {sharing && (
                  <p className="p-2 rounded bg-blue-100 text-blue-900">
                    {sharing.stage === "here"
                      ? t("shareStepHere")
                      : t("shareStepThere", {
                          n:
                            photos.findIndex((p) => p.id === sharing.sourceId) +
                            1,
                        })}
                  </p>
                )}
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left">
                      <th>#</th>
                      <th>X ({current.mode === "sheet" ? "mm" : unit})</th>
                      <th>Y ({current.mode === "sheet" ? "mm" : unit})</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {current.refs.map((r, i) => {
                      const u: Unit = current.mode === "sheet" ? "mm" : unit;
                      const resolved = r.shared
                        ? (() => {
                            const c = cals.get(r.shared!.photoId);
                            return c ? imageToWorld(c, r.shared!.image) : null;
                          })()
                        : r.world;
                      return (
                        <tr key={r.id}>
                          <td>{i + 1}</td>
                          {(["x", "y"] as const).map((axis) => (
                            <td key={axis}>
                              <input
                                className={field + " w-20"}
                                disabled={!!r.shared}
                                key={`${r.id}${axis}${u}${resolved ? resolved[axis] : "n"}`}
                                defaultValue={
                                  resolved && Number.isFinite(resolved[axis])
                                    ? formatUnit(resolved[axis], u)
                                    : ""
                                }
                                onBlur={(e) => {
                                  const v = parseUnit(e.target.value, u);
                                  const base = r.world ?? { x: NaN, y: NaN };
                                  const world = {
                                    ...base,
                                    [axis]: v ?? NaN,
                                  } as Point;
                                  updatePhoto(current.id, {
                                    refs: current.refs.map((q) =>
                                      q.id === r.id
                                        ? {
                                            ...q,
                                            world:
                                              Number.isNaN(world.x) &&
                                              Number.isNaN(world.y)
                                                ? null
                                                : world,
                                          }
                                        : q,
                                    ),
                                  });
                                }}
                              />
                            </td>
                          ))}
                          <td>
                            <button
                              type="button"
                              aria-label={t("removePoint")}
                              className="text-red-700"
                              onClick={() =>
                                updatePhoto(current.id, {
                                  refs: current.refs.filter(
                                    (q) => q.id !== r.id,
                                  ),
                                })
                              }
                            >
                              x
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {current.refs.length > 0 && (
                  <button
                    type="button"
                    className={btn + " self-start"}
                    onClick={() =>
                      updatePhoto(current.id, { refs: [], lines: [] })
                    }
                  >
                    {t("clearPoints")}
                  </button>
                )}
                <label className="flex gap-2 items-center">
                  {t("lens")}
                  <select
                    className={field}
                    value={lensMode}
                    onChange={(e) => setLensMode(e.target.value as LensMode)}
                  >
                    <option value="none">{t("lensNone")}</option>
                    <option value="k1">{t("lensK1")}</option>
                    <option value="k1k2">{t("lensK1K2")}</option>
                  </select>
                </label>
                <CalibrationReport cal={photoCal} count={photoRefs.length} />
              </>
            )}
          </div>
          <div className="min-h-[24rem] border rounded-lg overflow-hidden">
            {viewPhoto ? (
              <PhotoView
                href={viewPhoto.url}
                width={viewPhoto.image.width}
                height={viewPhoto.image.height}
                alt={viewPhoto.name}
                onPoint={(p) => onReferenceClick(p)}
              >
                {(px) => (
                  <g>
                    {viewPhoto === current &&
                      lattice.map((l, i) => (
                        <polyline
                          key={i}
                          points={l.map((p) => `${p.x},${p.y}`).join(" ")}
                          fill="none"
                          stroke="#22d3ee"
                          strokeOpacity={0.7}
                          strokeWidth={1}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    {viewPhoto.lines.map((l, li) => (
                      <g key={li}>
                        <polyline
                          points={l.map((p) => `${p.x},${p.y}`).join(" ")}
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth={1.5}
                          vectorEffect="non-scaling-stroke"
                        />
                        {l.map((p, i) => (
                          <circle
                            key={i}
                            cx={p.x}
                            cy={p.y}
                            r={3 * px}
                            fill="#f59e0b"
                          />
                        ))}
                      </g>
                    ))}
                    {viewPhoto.refs.map((r, i) => (
                      <g key={r.id}>
                        <circle
                          cx={r.image.x}
                          cy={r.image.y}
                          r={6 * px}
                          fill="none"
                          stroke="#16a34a"
                          strokeWidth={2}
                          vectorEffect="non-scaling-stroke"
                        />
                        <circle
                          cx={r.image.x}
                          cy={r.image.y}
                          r={1.5 * px}
                          fill="#16a34a"
                        />
                        <text
                          x={r.image.x + 8 * px}
                          y={r.image.y - 8 * px}
                          fontSize={13 * px}
                          fill="#16a34a"
                          stroke="#fff"
                          strokeWidth={3 * px}
                          paintOrder="stroke"
                        >
                          {i + 1}
                        </text>
                      </g>
                    ))}
                    {sharing?.stage === "there" && viewPhoto !== current && (
                      <text
                        x={10 * px}
                        y={20 * px}
                        fontSize={14 * px}
                        fill="#2563eb"
                      >
                        {t("clickSamePoint")}
                      </text>
                    )}
                  </g>
                )}
              </PhotoView>
            ) : (
              <p className="p-4">{t("noPhotos")}</p>
            )}
          </div>
        </section>
      )}

      {step === "rectify" && (
        <section className="flex flex-col gap-3 max-w-4xl">
          <p>{t("rectifyHelp")}</p>
          <ul className="text-sm">
            {photos.map((p, i) => {
              const c = cals.get(p.id) ?? null;
              return (
                <li key={p.id}>
                  {i + 1}. {p.name}:{" "}
                  {c ? <AccuracyLine cal={c} /> : t("notCalibrated")}
                </li>
              );
            })}
          </ul>
          <div className="flex gap-2 items-center flex-wrap">
            <label className="flex gap-1 items-center">
              {t("dpi")}
              <select
                className={field}
                value={dpi}
                onChange={(e) => setDpi(e.target.value)}
              >
                {["75", "100", "150", "200", "300"].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={btnOn}
              onClick={rectify}
              disabled={busy || readyPhotos.length === 0}
            >
              {busy ? t("working") : t("rectify")}
            </button>
          </div>
          <p className="text-sm text-gray-500">{t("flatWarning")}</p>
          {rectified && (
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                {t("rectifiedInfo", {
                  w: rectified.widthMm.toFixed(0),
                  h: rectified.heightMm.toFixed(0),
                  dpi: rectified.dpi.toFixed(0),
                })}
              </p>
              {rectified.clamped && (
                <p className="p-2 rounded bg-yellow-100 text-yellow-900 text-sm">
                  {t("dpiReduced", { dpi: rectified.dpi.toFixed(0) })}
                </p>
              )}
              <div className="h-[55vh] border rounded-lg overflow-hidden">
                <PhotoView
                  href={rectified.url}
                  width={rectified.widthMm}
                  height={rectified.heightMm}
                  alt={t("rectifiedAlt")}
                  cursor="grab"
                />
              </div>
              <button
                type="button"
                className={btnOn + " self-start"}
                onClick={() => setStep("trace")}
              >
                {t("next")}
              </button>
            </div>
          )}
        </section>
      )}

      {step === "trace" &&
        (rectified ? (
          <TraceEditor
            url={rectified.url}
            image={rectified.image}
            widthMm={rectified.widthMm}
            heightMm={rectified.heightMm}
            dpi={rectified.dpi}
            doc={doc}
            setDoc={commitDoc}
            undo={() =>
              setHistory((h) => {
                const prev = h[h.length - 1];
                if (prev) setDocState(prev);
                return h.slice(0, -1);
              })
            }
            canUndo={history.length > 0}
            options={traceOptions}
            setOptions={setTraceOptions}
            onTrace={trace}
            busy={busy}
          />
        ) : (
          <p>{t("needRectified")}</p>
        ))}

      {step === "save" &&
        (rectified ? (
          <section className="flex flex-col gap-3 max-w-xl">
            <p>
              {t("saveInfo", {
                w: rectified.widthMm.toFixed(1),
                h: rectified.heightMm.toFixed(1),
              })}
            </p>
            <ul className="text-sm list-disc pl-5">
              <li>{t("layerReference")}</li>
              <li>{t("layerOutline", { count: doc.paths.length })}</li>
              <li>{t("layerNotches", { count: doc.notches.length })}</li>
              <li>{doc.grainline ? t("layerGrainYes") : t("layerGrainNo")}</li>
            </ul>
            <label className="flex gap-2 items-center">
              <input
                type="checkbox"
                checked={includePhoto}
                onChange={(e) => setIncludePhoto(e.target.checked)}
              />
              {t("includePhoto")}
            </label>
            <label className="flex gap-2 items-center">
              {t("fileName")}
              <input
                className={field}
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
              />
            </label>
            <div className="flex gap-2 flex-wrap">
              <button type="button" className={btnOn} onClick={downloadSvg}>
                {t("downloadSvg")}
              </button>
              <button type="button" className={btnOn} onClick={openInProjector}>
                {t("openInProjector")}
              </button>
            </div>
            <p className="text-sm text-gray-500">{t("openHelp")}</p>
          </section>
        ) : (
          <p>{t("needRectified")}</p>
        ))}

      {camera && (
        <CameraCapture
          onClose={() => setCamera(false)}
          onCapture={(image, name) => {
            setCamera(false);
            addImage(image, name, `${name}:${Date.now()}`);
          }}
        />
      )}
    </main>
  );
}

function AccuracyLine({ cal }: { cal: PhotoCalibration }) {
  const t = useTranslations("DigitizePage");
  return (
    <span>
      {cal.estimatedAccuracyMm !== null
        ? t("accuracy", { mm: cal.estimatedAccuracyMm.toFixed(1) })
        : t("accuracyUnknown")}
      {", "}
      {t("fitRms", { mm: cal.rmsMm.toFixed(2) })}
      {", "}
      {t("mmPerPixel", { mm: cal.mmPerPixel.toFixed(2) })}
    </span>
  );
}

function CalibrationReport({
  cal,
  count,
}: {
  cal: PhotoCalibration | null;
  count: number;
}) {
  const t = useTranslations("DigitizePage");
  if (!cal)
    return <p className="text-gray-500">{t("pointsNeeded", { count })}</p>;
  return (
    <div className="p-2 rounded border text-sm">
      <AccuracyLine cal={cal} />
      {cal.lineRmsMm !== null && (
        <div>{t("lineStraightness", { mm: cal.lineRmsMm.toFixed(2) })}</div>
      )}
      {(cal.lens.k1 !== 0 || cal.lens.k2 !== 0) && (
        <div>
          {t("lensEstimate", {
            k1: cal.lens.k1.toFixed(3),
            k2: cal.lens.k2.toFixed(3),
          })}
        </div>
      )}
      {cal.warnings.map((w) => (
        <div key={w} className="text-yellow-800 dark:text-yellow-300">
          {t(`warning.${w}`)}
        </div>
      ))}
    </div>
  );
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
