"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { SeamReport } from "@/_lib/tile-detect";

const SEAM_OVERLAY_KEY = "tileSeamOverlay";

export interface TileAssembly {
  /** The loaded PDF, used for detection */
  pdf: PDFDocumentProxy | null;
  setPdf: (pdf: PDFDocumentProxy | null) => void;
  /** Page picked for fine adjustment */
  selectedPage: number | null;
  setSelectedPage: (page: number | null) => void;
  /** True while the stitch menu is open, so the viewer allows picking a page */
  picking: boolean;
  setPicking: (picking: boolean) => void;
  showSeams: boolean;
  setShowSeams: (show: boolean) => void;
  seamReports: SeamReport[];
  setSeamReports: (reports: SeamReport[]) => void;
}

const noop = () => {};

const TileAssemblyContext = createContext<TileAssembly>({
  pdf: null,
  setPdf: noop,
  selectedPage: null,
  setSelectedPage: noop,
  picking: false,
  setPicking: noop,
  showSeams: false,
  setShowSeams: noop,
  seamReports: [],
  setSeamReports: noop,
});

export function TileAssemblyProvider({
  fileName,
  children,
}: {
  fileName: string;
  children: ReactNode;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [selectedPage, setSelectedPage] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [showSeams, setShowSeamsState] = useState(false);
  const [seamReports, setSeamReports] = useState<SeamReport[]>([]);

  useEffect(() => {
    setShowSeamsState(localStorage.getItem(SEAM_OVERLAY_KEY) === "true");
  }, []);

  // Per-file state starts fresh when another file is opened.
  useEffect(() => {
    setSelectedPage(null);
    setSeamReports([]);
  }, [fileName]);

  const setShowSeams = useCallback((show: boolean) => {
    setShowSeamsState(show);
    localStorage.setItem(SEAM_OVERLAY_KEY, String(show));
  }, []);

  const value = useMemo(
    () => ({
      pdf,
      setPdf,
      selectedPage,
      setSelectedPage,
      picking,
      setPicking,
      showSeams,
      setShowSeams,
      seamReports,
      setSeamReports,
    }),
    [pdf, selectedPage, picking, showSeams, setShowSeams, seamReports],
  );

  return (
    <TileAssemblyContext.Provider value={value}>
      {children}
    </TileAssemblyContext.Provider>
  );
}

export function useTileAssembly(): TileAssembly {
  return useContext(TileAssemblyContext);
}
