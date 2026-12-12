import "react-pdf/dist/esm/Page/AnnotationLayer.css";
import "react-pdf/dist/esm/Page/TextLayer.css";

import {
  Dispatch,
  MutableRefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";
import { Document, Page, pdfjs } from "react-pdf";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import CustomRenderer from "@/_components/pdf-custom-renderer";
import { getPageNumbers } from "@/_lib/get-page-numbers";
import {
  computeTileLayout,
  hasPageOffsets,
  locateTileInLayout,
} from "@/_lib/tile-layout";
import { useTileAssembly } from "@/_hooks/use-tile-assembly";
import TileOverlay, { tileStyle } from "@/_components/tile-overlay";
import { PDF_TO_CSS_UNITS } from "@/_lib/pixels-per-inch";
import { RenderContext } from "@/_hooks/use-render-context";
import { useTransformerContext } from "@/_hooks/use-transform-context";
import { StitchSettings } from "@/_lib/interfaces/stitch-settings";
import { StitchSettingsAction } from "@/_reducers/stitchSettingsReducer";
import { getLayersFromPdf, Layers } from "@/_lib/layers";
import { LoadStatusEnum } from "@/_lib/load-status-enum";
import { Point } from "@/_lib/point";
import { useTranslations } from "next-intl";
import { MenuStates, getDefaultMenuStates } from "@/_lib/menu-states";
import { SizeIsolation } from "@/_lib/size-isolation";
import { StyleCanvasFactory } from "@/_lib/style-canvas-factory";
import { PatternAnalysis, PatternAnalyzer } from "@/_lib/pattern-analyzer";
import {
  detectTestSquareOnPage,
  getPageGeometry,
} from "@/_lib/pdf-analysis";
import { hitTestStyle, mergeStyles, PageGeometry } from "@/_lib/line-styles";

// Pages analysed for line styles and the test square.
const MAX_ANALYSED_PAGES = 200;

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.js",
  import.meta.url,
).toString();

export default function PdfViewer({
  file,
  layers,
  setLayers,
  setPageCount,
  setLayoutWidth,
  setLayoutHeight,
  dispatchStitchSettings,
  pageCount,
  lineThickness,
  stitchSettings,
  filter,
  magnifying,
  setFileLoadStatus,
  setLineThicknessStatus,
  gridCenter,
  patternScale,
  setMenuStates,
  onPageRendered,
  sizeIsolation,
  invertedTheme,
  onAnalysis,
  analyzerRef,
}: {
  file: any;
  layers: Layers;
  setLayers: (layers: Layers) => void;
  setPageCount: Dispatch<SetStateAction<number>>;
  setLayoutWidth: Dispatch<SetStateAction<number>>;
  setLayoutHeight: Dispatch<SetStateAction<number>>;
  dispatchStitchSettings: Dispatch<StitchSettingsAction>;
  pageCount: number;
  lineThickness: number;
  stitchSettings: StitchSettings;
  filter: string;
  magnifying: boolean;
  setFileLoadStatus: Dispatch<SetStateAction<LoadStatusEnum>>;
  setLineThicknessStatus: Dispatch<SetStateAction<LoadStatusEnum>>;
  gridCenter: Point;
  patternScale: number;
  setMenuStates: Dispatch<SetStateAction<MenuStates>>;
  /** Called whenever a page's pixels have been (re)drawn. */
  onPageRendered?: () => void;
  sizeIsolation: SizeIsolation;
  invertedTheme: boolean;
  onAnalysis: (analysis: PatternAnalysis) => void;
  analyzerRef: MutableRefObject<PatternAnalyzer | null>;
}) {
  const [pageSizes, setPageSize] = useReducer(
    pageSizeReducer,
    new Map<number, { width: number; height: number }>(),
  );
  const transformer = useTransformerContext();
  const t = useTranslations("PdfViewer");
  const tileAssembly = useTileAssembly();
  const { setPdf } = tileAssembly;

  // Forget the document when the viewer goes away or the file changes.
  useEffect(() => () => setPdf(null), [file, setPdf]);

  // pdf.js draws transparency groups on canvases from this factory; it applies
  // the line-style rules there too. Must be stable: options changes reload.
  const options = useMemo(
    () => ({ canvasFactory: new StyleCanvasFactory() }),
    [],
  );
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const geometries = useRef(new Map<number, PageGeometry>());
  const pageProxies = useRef(new Map<number, PDFPageProxy>());
  const onAnalysisRef = useRef(onAnalysis);
  onAnalysisRef.current = onAnalysis;

  async function analyseDocument(docProxy: PDFDocumentProxy) {
    geometries.current = new Map();
    pageProxies.current = new Map();
    let testSquare = null;
    const n = Math.min(docProxy.numPages, MAX_ANALYSED_PAGES);
    for (let i = 1; i <= n; i++) {
      if (pdfRef.current !== docProxy) return;
      try {
        const page = await docProxy.getPage(i);
        const geometry = await getPageGeometry(page);
        geometries.current.set(i, geometry);
        pageProxies.current.set(i, page);
        if (!testSquare) {
          testSquare = await detectTestSquareOnPage(page, geometry);
        }
      } catch (e) {
        // A page that fails to parse still renders as well as pdf.js can.
      }
    }
    if (pdfRef.current !== docProxy) return;
    onAnalysisRef.current({
      styles: mergeStyles(
        Array.from(geometries.current.values()).map((g) => g.styles),
      ),
      testSquare,
    });
  }

  function onDocumentLoadSuccess(docProxy: PDFDocumentProxy) {
    pdfRef.current = docProxy;
    analyseDocument(docProxy);
    const numPages = docProxy.numPages;
    setPdf(docProxy);
    setPageCount(numPages);
    setPageSize({ action: "clear" });
    if (stitchSettings.pageRange.endsWith("-") && numPages > 0) {
      dispatchStitchSettings({
        type: "set-page-range",
        pageRange: stitchSettings.pageRange + numPages,
      });
    }
    getLayersFromPdf(docProxy).then((l) => {
      if (numPages === 1) {
        if (Object.entries(l).length > 1) {
          setMenuStates({ ...getDefaultMenuStates(), layers: true });
        } else {
          setMenuStates(getDefaultMenuStates());
        }
      } else {
        setMenuStates({ ...getDefaultMenuStates(), stitch: true });
      }
      setLayers(l);
    });
  }

  function onPageLoadSuccess(pdfProxy: PDFPageProxy) {
    // Size of the displayed page in points, as the export sees it.
    const viewport = pdfProxy.getViewport({ scale: 1 });
    const userUnit = pdfProxy.userUnit || 1;
    const width = viewport.width * userUnit;
    const height = viewport.height * userUnit;
    setPageSize({
      action: "setPage",
      pageNumber: pdfProxy.pageNumber,
      width,
      height,
    });
    if (pageCount === 1) {
      // Only centres a newly opened file; a restored position is kept.
      transformer.autoCenter(
        gridCenter,
        width * PDF_TO_CSS_UNITS,
        height * PDF_TO_CSS_UNITS,
      );
    }
  }

  function onPageRenderSuccess() {
    onPageRendered?.();
    setFileLoadStatus(LoadStatusEnum.SUCCESS);
    setLineThicknessStatus(LoadStatusEnum.SUCCESS);
  }

  const customTextRenderer = useCallback(({ str }: { str: string }) => {
    return `<span class="pdf-hover-text opacity-0 hover:opacity-100 hover:text-6xl" style="background-color: #FFF; color: #000;">${str}</span>`;
  }, []);

  const pages = getPageNumbers(stitchSettings.pageRange, pageCount);
  const layout = computeTileLayout(
    pages,
    (p) => pageSizes.get(p),
    stitchSettings,
  );
  const cssScale = PDF_TO_CSS_UNITS * patternScale;

  useEffect(() => {
    setLayoutWidth(layout.width * cssScale);
    setLayoutHeight(layout.height * cssScale);
  }, [layout.width, layout.height, cssScale, setLayoutWidth, setLayoutHeight]);

  const keys = getKeys(pages);
  // "Click a line to select its style": pattern point -> page -> PDF space.
  const layoutRef = useRef({ layout, cssScale });
  layoutRef.current = { layout, cssScale };
  useEffect(() => {
    analyzerRef.current = {
      hitTestStyle: (p, tolerance) => {
        const l = layoutRef.current;
        const tile = locateTileInLayout(p, l.layout, l.cssScale);
        if (!tile) return null;
        const page = pageProxies.current.get(tile.page);
        const geometry = geometries.current.get(tile.page);
        if (!page || !geometry) return null;
        const k = PDF_TO_CSS_UNITS * (page.userUnit || 1) * patternScale;
        const [x, y] = page
          .getViewport({ scale: k })
          .convertToPdfPoint(tile.x, tile.y);
        return hitTestStyle(geometry.subpaths, x, y, tolerance / k);
      },
    };
    return () => {
      analyzerRef.current = null;
    };
  }, [analyzerRef, patternScale]);

  const overlapping =
    stitchSettings.edgeInsets.horizontal !== 0 ||
    stitchSettings.edgeInsets.vertical !== 0 ||
    hasPageOffsets(stitchSettings);

  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  function handlePointerUp(page: number, e: React.PointerEvent) {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!tileAssembly.picking || page <= 0 || !start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
    tileAssembly.setSelectedPage(page);
  }

  return (
    <Document
      file={file}
      options={options}
      onLoadSuccess={onDocumentLoadSuccess}
      noData={<p className="text-9xl">{t("noData")}</p>}
      error={<p className="text-9xl">{t("error")}</p>}
      onLoadError={() => setFileLoadStatus(LoadStatusEnum.FAILED)}
    >
      <div
        style={{
          position: "relative",
          width: `${layout.width * cssScale}px`,
          height: `${layout.height * cssScale}px`,
          filter: filter,
        }}
      >
        {layout.tiles.map((tile, index) => {
          const v = tile.visible;
          return (
            <div
              key={keys[index]}
              onPointerDown={(e) => {
                pointerStart.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => handlePointerUp(tile.page, e)}
              style={{
                ...tileStyle(tile, cssScale),
                clipPath: stitchSettings.trim
                  ? `inset(${v.y * cssScale}px ${(tile.width - v.x - v.width) * cssScale}px ${(tile.height - v.y - v.height) * cssScale}px ${v.x * cssScale}px)`
                  : undefined,
                mixBlendMode: overlapping ? "darken" : "normal",
              }}
            >
              {tile.page != 0 && (
                <RenderContext.Provider
                  value={{
                    erosions: lineThickness,
                    layers,
                    magnifying,
                    onPageRenderSuccess,
                    patternScale,
                    sizeIsolation,
                    invertedTheme,
                    canvasFactory: options.canvasFactory,
                  }}
                >
                  <Page
                    scale={PDF_TO_CSS_UNITS * patternScale}
                    pageNumber={tile.page}
                    renderMode="custom"
                    customRenderer={CustomRenderer}
                    customTextRenderer={customTextRenderer}
                    renderTextLayer={true}
                    canvasBackground="#ccc"
                    onLoadSuccess={onPageLoadSuccess}
                  />
                </RenderContext.Provider>
              )}
            </div>
          );
        })}
        <TileOverlay
          layout={layout}
          cssScale={cssScale}
          showSeams={tileAssembly.showSeams}
          selectedPage={tileAssembly.picking ? tileAssembly.selectedPage : null}
          seamReports={tileAssembly.seamReports}
        />
      </div>
    </Document>
  );
}

function getKeys(pages: number[]): string[] {
  const keys: string[] = [];
  const values = new Map<number, number>();
  for (const value of pages) {
    const seen = values.get(value) ?? 0;
    keys.push(`${value}_${seen}`);
    values.set(value, seen + 1);
  }
  return keys;
}

function pageSizeReducer(
  state: Map<number, { width: number; height: number }>,
  action:
    | { action: "clear" }
    | { action: "setPage"; pageNumber: number; width: number; height: number },
) {
  if (action.action === "clear") {
    return new Map();
  }
  const { pageNumber, width, height } = action;
  const newState = new Map(state);
  newState.set(pageNumber, { width, height });
  return newState;
}
