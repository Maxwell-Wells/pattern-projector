import { VisionOp, VisionOps, runVisionOp } from "./vision-ops";

/**
 * Promise wrapper around the vision worker. Falls back to running on the main
 * thread when workers are unavailable (or fail to start).
 */
export class VisionClient {
  private worker: Worker | null = null;
  private pending = new Map<
    number,
    { resolve: (v: any) => void; reject: (e: Error) => void }
  >();
  private nextId = 1;

  constructor() {
    if (typeof Worker !== "undefined") {
      try {
        this.worker = new Worker(new URL("./vision.worker.ts", import.meta.url));
        this.worker.onmessage = (e: MessageEvent) => {
          const { id, output, error } = e.data;
          const p = this.pending.get(id);
          if (!p) return;
          this.pending.delete(id);
          if (error) p.reject(new Error(error));
          else p.resolve(output);
        };
        this.worker.onerror = () => {
          this.worker?.terminate();
          this.worker = null;
          // retry pending work on the main thread is not possible (inputs are gone); reject
          this.pending.forEach((p) => p.reject(new Error("Vision worker failed")));
          this.pending.clear();
        };
      } catch {
        this.worker = null;
      }
    }
  }

  run<K extends VisionOp>(
    op: K,
    input: VisionOps[K]["in"],
  ): Promise<VisionOps[K]["out"]> {
    if (!this.worker) {
      return new Promise((resolve, reject) => {
        // yield once so the UI can paint before the heavy loop
        setTimeout(() => {
          try {
            resolve(runVisionOp(op, input));
          } catch (e) {
            reject(e as Error);
          }
        }, 0);
      });
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker?.postMessage({ id, op, input });
    });
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
  }
}
