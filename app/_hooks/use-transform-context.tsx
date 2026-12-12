import Matrix from "ml-matrix";
import { ReactNode, useContext, createContext } from "react";
import {
  HistoryApi,
  LinesApi,
  TransformerApi,
  Workspace,
} from "@/_hooks/use-workspace";

export type TransformerContextType = TransformerApi;

const noop = () => {};

const TransformerContext = createContext<TransformerContextType>({
  setLocalTransform: noop,
  rotateToHorizontal: noop,
  flipVertical: noop,
  flipHorizontal: noop,
  rotate: noop,
  recenter: noop,
  resetAndRecenter: noop,
  autoCenter: noop,
  reset: noop,
  flipAlong: noop,
  translate: noop,
  align: noop,
  magnify: noop,
});

const TransformContext = createContext<Matrix>(Matrix.eye(3));

const LinesContext = createContext<LinesApi>({
  lines: [],
  selectedLine: -1,
  setSelectedLine: noop,
  setLines: noop,
  translateWithLines: noop,
});

const HistoryContext = createContext<HistoryApi>({
  undo: noop,
  redo: noop,
  canUndo: false,
  canRedo: false,
});

export function useTransformContext() {
  return useContext(TransformContext);
}

export function useTransformerContext() {
  return useContext(TransformerContext);
}

export function useLinesContext() {
  return useContext(LinesContext);
}

export function useHistoryContext() {
  return useContext(HistoryContext);
}

/**
 * Provides the per-file workspace (see useWorkspace) to the canvases and menus.
 */
export const Transformable = ({
  children,
  workspace,
}: {
  children: ReactNode;
  workspace: Workspace;
}) => {
  return (
    <TransformerContext.Provider value={workspace.transformer}>
      <TransformContext.Provider value={workspace.transform}>
        <LinesContext.Provider value={workspace.linesApi}>
          <HistoryContext.Provider value={workspace.historyApi}>
            {children}
          </HistoryContext.Provider>
        </LinesContext.Provider>
      </TransformContext.Provider>
    </TransformerContext.Provider>
  );
};
