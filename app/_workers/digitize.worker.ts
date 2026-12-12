/// <reference lib="webworker" />
import { dispatch, DigitizeRequest } from "@/_lib/digitize/worker-api";

self.onmessage = (e: MessageEvent<DigitizeRequest & { id: number }>) => {
  const { id, ...req } = e.data;
  try {
    const result = dispatch(req as DigitizeRequest);
    (self as unknown as Worker).postMessage({ id, ok: true, result });
  } catch (err) {
    (self as unknown as Worker).postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
