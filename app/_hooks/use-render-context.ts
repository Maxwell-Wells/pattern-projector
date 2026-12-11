import { useContext } from "react";
import { createContext } from "react";
import { Layers } from "@/_lib/layers";
import {
  getDefaultSizeIsolation,
  SizeIsolation,
} from "@/_lib/size-isolation";
import { StyleCanvasFactory } from "@/_lib/style-canvas-factory";

export interface RenderContextType {
  erosions: number;
  layers: Layers;
  magnifying: boolean;
  onPageRenderSuccess: () => void;
  patternScale: number;
  sizeIsolation: SizeIsolation;
  /** True when the theme inverts colours, so highlights are pre-inverted. */
  invertedTheme: boolean;
  canvasFactory: StyleCanvasFactory | null;
}

export const RenderContext = createContext<RenderContextType>({
  erosions: 0,
  layers: {},
  magnifying: false,
  onPageRenderSuccess: () => {},
  patternScale: 1,
  sizeIsolation: getDefaultSizeIsolation(),
  invertedTheme: false,
  canvasFactory: null,
});

export default function useRenderContext() {
  return useContext(RenderContext);
}
