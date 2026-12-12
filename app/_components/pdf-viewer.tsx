import "react-pdf/dist/esm/Page/AnnotationLayer.css";
import "react-pdf/dist/esm/Page/TextLayer.css";

import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useReducer,
  useRef,
} from "react";
import { Document, Page, pdfjs } from "react-pdf";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import CustomRenderer from "@/_components/pdf-custom-renderer";
import { getPageNumbers } from "@/_lib/get-page-numbers";
import { computeTileLayout, hasPageOffsets } from "@/_lib/tile-layout";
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

  function onDocumentLoadSuccess(docProxy: PDFDocumentProxy) {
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
      transformer.recenter(
        gridCenter,
        width * PDF_TO_CSS_UNITS,
        height * PDF_TO_CSS_UNITS,
      );
    }
  }

  function onPageRenderSuccess() {
    setFileLoadStatus(LoadStatusEnum.SUCCESS);
    setLineThicknessStatus(LoadStatusEnum.SUCCESS);
  }

  const customTextRenderer = useCallback(({ str }: { str: string }) => {
    return `<span class="opacity-0 hover:opacity-100 hover:text-6xl" style="background-color: #FFF; color: #000;">${str}</span>`;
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
