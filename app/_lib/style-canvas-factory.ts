import {
  patchContextForStyles,
  StyleRenderRules,
} from "@/_lib/size-isolation";

/**
 * Canvas factory for pdf.js (document option `canvasFactory`). pdf.js draws
 * transparency groups and soft masks on scratch canvases from this factory,
 * so their contexts get the same line-style patch as the page canvas.
 */
export class StyleCanvasFactory {
  rules: StyleRenderRules | null = null;

  create(width: number, height: number) {
    if (width <= 0 || height <= 0) throw new Error("Invalid canvas size");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context) patchContextForStyles(context, () => this.rules);
    return { canvas, context };
  }

  reset(
    entry: { canvas: HTMLCanvasElement | null },
    width: number,
    height: number,
  ) {
    if (!entry.canvas) throw new Error("Canvas is not specified");
    entry.canvas.width = width;
    entry.canvas.height = height;
  }

  destroy(entry: { canvas: HTMLCanvasElement | null; context: unknown }) {
    if (entry.canvas) {
      entry.canvas.width = 0;
      entry.canvas.height = 0;
    }
    entry.canvas = null;
    entry.context = null;
  }
}
