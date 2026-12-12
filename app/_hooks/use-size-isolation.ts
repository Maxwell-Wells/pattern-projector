import {
  getDefaultSizeIsolation,
  loadSizeIsolation,
  saveSizeIsolation,
  SizeIsolation,
  SizeIsolationAction,
  sizeIsolationReducer,
} from "@/_lib/size-isolation";
import { Dispatch, useCallback, useEffect, useRef, useState } from "react";

/**
 * Line-style visibility and "my size" for the open file, remembered per file
 * name in localStorage (`sizeIsolation:${fileName}`).
 */
export default function useSizeIsolation(fileName: string | null) {
  const [state, setState] = useState<SizeIsolation>(getDefaultSizeIsolation);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    setState(
      fileName ? loadSizeIsolation(fileName) : getDefaultSizeIsolation(),
    );
  }, [fileName]);

  const dispatch: Dispatch<SizeIsolationAction> = useCallback(
    (action: SizeIsolationAction) => {
      const next = sizeIsolationReducer(stateRef.current, action);
      stateRef.current = next;
      setState(next);
      if (fileName) saveSizeIsolation(fileName, next);
    },
    [fileName],
  );

  return { sizeIsolation: state, dispatchSizeIsolation: dispatch };
}
