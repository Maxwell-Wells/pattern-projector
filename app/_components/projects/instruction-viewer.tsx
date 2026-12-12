"use client";

import "react-pdf/dist/esm/Page/TextLayer.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { Piece } from "@/_lib/pieces";
import { highlightHtml } from "@/_lib/projects/references";
import { buttonClass, useProjectsT } from "./ui";

if (typeof window !== "undefined") {
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.js",
    import.meta.url,
  ).toString();
}

/**
 * Instruction PDF viewer with piece references highlighted (AFT-06). Text is
 * matched per text item, so a name split over two lines is not highlighted.
 * Clicking a highlight calls `onPiece`.
 */
export default function InstructionViewer({
  blob,
  pieces,
  onPiece,
  width,
}: {
  blob: Blob;
  pieces: Piece[];
  onPiece?: (id: string) => void;
  width: number;
}) {
  const t = useProjectsT();
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState(false);
  const [boxHeight, setBoxHeight] = useState<number | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const file = useMemo(() => blob, [blob]);
  useEffect(() => setPage(1), [blob]);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1 text-xs">
        <button
          className={buttonClass}
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          ‹
        </button>
        <span>{t("instructions.page", { page, pages })}</span>
        <button
          className={buttonClass}
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        >
          ›
        </button>
      </div>
      <div
        ref={box}
        className="overflow-auto border border-gray-300 bg-white text-black"
        onClick={(e) => {
          const el = (e.target as HTMLElement).closest("mark[data-piece]");
          const id = el?.getAttribute("data-piece");
          if (id && onPiece) onPiece(id);
        }}
      >
        <Document
          file={file}
          onLoadSuccess={(d) => setPages(d.numPages)}
          onLoadError={() => setError(true)}
          loading={t("instructions.loading")}
        >
          {/* The app patches react-pdf to draw the canvas at 96/72 of the
              page size, so the page is requested at 3/4 of the width and the
              text layer is scaled up to match the canvas. */}
          <style>{`.pp-instr .react-pdf__Page__textContent{transform:scale(1.3333);transform-origin:0 0}`}</style>
          <div className="pp-instr" style={{ width, height: boxHeight }}>
            <Page
              className="pp-instr"
              onLoadSuccess={(p) => setBoxHeight(p.height * (4 / 3))}
              pageNumber={page}
              width={width * 0.75}
              renderAnnotationLayer={false}
              customTextRenderer={({ str }) => highlightHtml(str, pieces)}
            />
          </div>
        </Document>
      </div>
      {error && (
        <p className="text-xs text-red-700">{t("instructions.failed")}</p>
      )}
    </div>
  );
}
