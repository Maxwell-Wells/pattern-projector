import { useCallback, useEffect, useRef } from "react";
import { DigitizeRequest, dispatch } from "@/_lib/digitize/worker-api";

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };

/**
 * Runs digitize operations in a Web Worker so the page stays responsive.
 * Falls back to the main thread if workers are unavailable.
 */
export function useDigitizeWorker() {
  const workerRef = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, Pending>());
  const nextId = useRef(1);

  useEffect(() => {
    const map = pending.current;
    try {
      const worker = new Worker(
        new URL("../_workers/digitize.worker.ts", import.meta.url),
      );
      worker.onmessage = (e: MessageEvent) => {
        const { id, ok, result, error } = e.data;
        const p = map.get(id);
        if (!p) return;
        map.delete(id);
        if (ok) p.resolve(result);
        else p.reject(new Error(error));
      };
      worker.onerror = (e) => {
        map.forEach((p) => p.reject(new Error(e.message)));
        map.clear();
      };
      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      map.forEach((p) => p.reject(new Error("cancelled")));
      map.clear();
    };
  }, []);

  return useCallback(<T>(req: DigitizeRequest): Promise<T> => {
    const worker = workerRef.current;
    if (!worker) {
      return new Promise<T>((resolve, reject) => {
        setTimeout(() => {
          try {
            resolve(dispatch(req) as T);
          } catch (e) {
            reject(e);
          }
        }, 0);
      });
    }
    const id = nextId.current++;
    return new Promise<T>((resolve, reject) => {
      pending.current.set(id, { resolve, reject });
      worker.postMessage({ id, ...req });
    });
  }, []);
}
