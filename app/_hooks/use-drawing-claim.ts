import { useEffect, useId } from "react";
import { setDrawingClaim } from "@/_lib/drawing-claim";

/** While `active`, this drawing tool owns Escape/Enter/Backspace/Delete. */
export function useDrawingClaim(active: boolean): void {
  const id = useId();
  useEffect(() => {
    setDrawingClaim(id, active);
    return () => setDrawingClaim(id, false);
  }, [id, active]);
}
