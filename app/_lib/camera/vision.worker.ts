import { VisionOp, VisionOps, runVisionOp } from "./vision-ops";

// Runs the image processing off the UI thread. Pure TypeScript, no network.
const ctx = self as unknown as {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage: (m: unknown) => void;
};

ctx.onmessage = (e: MessageEvent) => {
  const { id, op, input } = e.data as {
    id: number;
    op: VisionOp;
    input: VisionOps[VisionOp]["in"];
  };
  try {
    const output = runVisionOp(op, input as never);
    ctx.postMessage({ id, output });
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
