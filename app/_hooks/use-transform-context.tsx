import debounce from "@/_lib/debounce";
import { Line } from "@/_lib/interfaces/line";
import { Point } from "@/_lib/point";
import localTransformReducer, {
  LocalTransformAction,
} from "@/_reducers/localTransformReducer";
import Matrix from "ml-matrix";
import {
  ReactNode,
  useContext,
  useMemo,
  useReducer,
  createContext,
  Dispatch,
  useCallback,
} from "react";

export interface TransformerContextType {
  setLocalTransform: (localTransform: Matrix) => void;
  rotateToHorizontal: (line: Line) => void;
  flipAlong: (line: Line) => void;
  flipVertical: (centerPoint: Point) => void;
  flipHorizontal: (centerPoint: Point) => void;
  rotate: (centerPoint: Point, degrees: number) => void;
  recenter: (
    centerPoint: Point,
    layoutWidth: number,
    layoutHeight: number,
  ) => void;
  reset: () => void;
  translate: (p: Point) => void;
  align: (line: Line, to: Line) => void;
  magnify: (scale: number, point: Point) => void;
}

const TransformerContext = createContext<TransformerContextType>({
  setLocalTransform: () => {},
  rotateToHorizontal: () => {},
  flipVertical: () => {},
  flipHorizontal: () => {},
  rotate: () => {},
  recenter: () => {},
  reset: () => {},
  flipAlong: () => {},
  translate: () => {},
  align: () => {},
  magnify: () => {},
});

const TransformContext = createContext<Matrix>(Matrix.eye(3));

export function useTransformContext() {
  return useContext(TransformContext);
}

export function useTransformerContext() {
  return useContext(TransformerContext);
}

export const Transformable = ({
  children,
  fileName,
  persist = true,
}: {
  children: ReactNode;
  fileName: string;
  /** Save changes per file. Off while zoomed out or magnifying, which use
   * temporary transforms that must not replace the saved position. */
  persist?: boolean;
}) => {
  const [transform, dispatchInternal] = useReducer(
    localTransformReducer,
    Matrix.eye(3),
  );
  const dispatch: Dispatch<LocalTransformAction> = useCallback(
    (action: LocalTransformAction) => {
      dispatchInternal(action);
      // Also store the new local transform in local storage so that
      // we can restore it when the same file gets opened again later on
      if (persist) {
        const newTransform = localTransformReducer(transform, action);
        debouncedWriteToLocalStorage(fileName, newTransform);
      }
    },
    [transform, fileName, persist],
  );

  const api = useMemo(
    () => ({
      setLocalTransform: (localTransform: Matrix) =>
        dispatch({ type: "set", localTransform }),
      rotateToHorizontal: (line: Line) =>
        dispatch({ type: "rotate_to_horizontal", line }),
      flipAlong: (line: Line) => dispatch({ type: "flip_along", line }),
      translate: (p: Point) => dispatch({ type: "translate", p }),
      flipVertical: (centerPoint: Point) =>
        dispatch({ type: "flip_vertical", centerPoint }),
      flipHorizontal: (centerPoint: Point) =>
        dispatch({ type: "flip_horizontal", centerPoint }),
      rotate: (centerPoint: Point, degrees: number) =>
        dispatch({ type: "rotate", centerPoint, degrees }),
      recenter: (
        centerPoint: Point,
        layoutWidth: number,
        layoutHeight: number,
      ) =>
        dispatch({ type: "recenter", centerPoint, layoutWidth, layoutHeight }),
      reset: () => dispatch({ type: "reset" }),
      align: (line: Line, to: Line) => dispatch({ type: "align", line, to }),
      magnify: (scale: number, point: Point) =>
        dispatch({ type: "magnify", scale, point }),
    }),
    [dispatch],
  );

  return (
    <TransformerContext.Provider value={api}>
      <TransformContext.Provider value={transform}>
        {children}
      </TransformContext.Provider>
    </TransformerContext.Provider>
  );
};

// Let's not write to local storage too often, but rather wait until the user is done.
const debouncedWriteToLocalStorage = debounce(writeToLocalStorage, 500);

function writeToLocalStorage(fileName: string, transform: Matrix) {
  localStorage.setItem(`localTransform:${fileName}`, JSON.stringify(transform));
}

/**
 * The pattern position saved for a file, so reopening it resumes where the
 * user left off. Returns null if nothing valid is saved.
 */
export function getSavedLocalTransform(fileName: string): Matrix | null {
  try {
    const raw = localStorage.getItem(`localTransform:${fileName}`);
    if (!raw) {
      return null;
    }
    const rows = JSON.parse(raw);
    if (
      !Array.isArray(rows) ||
      rows.length !== 3 ||
      !rows.every(
        (r) =>
          Array.isArray(r) &&
          r.length === 3 &&
          r.every((v) => typeof v === "number" && Number.isFinite(v)),
      )
    ) {
      return null;
    }
    return new Matrix(rows);
  } catch {
    return null;
  }
}

/**
 * True if the user moved this file's pattern before. An identity transform
 * is what opening a file stores before it is centred, so it doesn't count.
 */
export function hasSavedPosition(fileName: string): boolean {
  const saved = getSavedLocalTransform(fileName);
  if (saved === null) {
    return false;
  }
  const identity = Matrix.eye(3);
  return saved
    .to1DArray()
    .some((v, i) => Math.abs(v - identity.to1DArray()[i]) > 1e-9);
}
