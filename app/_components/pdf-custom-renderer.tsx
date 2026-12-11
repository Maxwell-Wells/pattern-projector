import { useEffect, useMemo, useRef } from "react";
import invariant from "tiny-invariant";
import { usePageContext, useDocumentContext } from "react-pdf";

import type {
  RenderParameters,
  PDFDocumentProxy,
} from "pdfjs-dist/types/src/display/api.js";
import { PDFPageProxy } from "pdfjs-dist";
import { PDF_TO_CSS_UNITS } from "@/_lib/pixels-per-inch";
import { erodeImageData, erosionFilter } from "@/_lib/erode";
import useRenderContext from "@/_hooks/use-render-context";
import {
  compositeLayerPasses,
  hasStyleRules,
  hexToRgb,
  layerPasses,
  needsLayerPasses,
  patchContextForStyles,
  strokeRule,
  StyleRenderRules,
  themedHighlightColor,
} from "@/_lib/size-isolation";
import { Layers } from "@/_lib/layers";

export default function CustomRenderer() {
  const {
    erosions,
    layers,
    magnifying,
    onPageRenderSuccess,
    patternScale,
    sizeIsolation,
    invertedTheme,
    canvasFactory,
  } = useRenderContext();
  const pageContext = usePageContext();

  invariant(pageContext, "Unable to find Page context.");

  const docContext = useDocumentContext();

  invariant(docContext, "Unable to find Document context.");

  const isSafari = useMemo(() => {
    const ua = navigator.userAgent.toLowerCase();
    return ua.indexOf("safari") != -1 && ua.indexOf("chrome") == -1;
  }, []);
  const filter = isSafari ? "none" : erosionFilter(magnifying ? 0 : erosions);

  // Safari does not support the feMorphology filter in CSS.
  const renderErosions = isSafari ? erosions : 0;

  const _className = pageContext._className;
  const page = pageContext.page;
  const pdf = docContext.pdf;
  const canvasElement = useRef<HTMLCanvasElement>(null);
  const offscreen = useRef<OffscreenCanvas | null>(null);
  const userUnit = (page as PDFPageProxy).userUnit || 1;

  invariant(page, "Unable to find page.");
  invariant(pdf, "Unable to find pdf.");

  const viewport = useMemo(() => page.getViewport({ scale: 1 }), [page]);

  // Line-style rules (IMP-03 / SIZE-01): read by patched canvas contexts.
  const styleRules = useMemo<StyleRenderRules | null>(() => {
    if (!hasStyleRules(sizeIsolation)) return null;
    return {
      rule: (key: string) => strokeRule(sizeIsolation, key),
      ghostLevel: sizeIsolation.ghostLevel,
      highlightColor: themedHighlightColor(
        sizeIsolation.highlightColor,
        invertedTheme,
      ),
      highlightMinPx: Math.max(2, 2.5 * window.devicePixelRatio),
    };
  }, [sizeIsolation, invertedTheme]);
  const styleRulesRef = useRef<StyleRenderRules | null>(styleRules);
  styleRulesRef.current = styleRules;
  if (canvasFactory) canvasFactory.rules = styleRules;

  const passes = useMemo(
    () => layerPasses(layers, sizeIsolation),
    [layers, sizeIsolation],
  );
  const ghostLevel = sizeIsolation.ghostLevel;
  const highlight = themedHighlightColor(
    sizeIsolation.highlightColor,
    invertedTheme,
  );

  const renderViewport = useMemo(
    () =>
      page.getViewport({
        scale: getScale(
          viewport.width,
          viewport.height,
          userUnit,
          patternScale,
        ),
      }),
    [page, viewport, userUnit, patternScale],
  );

  const renderWidth = Math.floor(renderViewport.width);
  const renderHeight = Math.floor(renderViewport.height);

  if (
    offscreen.current === null ||
    offscreen.current.width !== renderWidth ||
    offscreen.current.height !== renderHeight
  ) {
    // Some iPad's don't support OffscreenCanvas.
    if (!isSafari) {
      if (offscreen.current) releaseCanvas(offscreen.current);
      offscreen.current = new OffscreenCanvas(renderWidth, renderHeight);
    }
  }

  // Free canvas memory as soon as this page goes away, instead of waiting for
  // garbage collection. On iOS, a few leftover canvases can get the tab killed.
  useEffect(() => {
    const canvas = canvasElement.current;
    return () => {
      if (canvas) releaseCanvas(canvas);
      if (offscreen.current) releaseCanvas(offscreen.current);
    };
  }, []);

  function drawPageOnCanvas() {
    if (!page) {
      return;
    }

    page.cleanup();

    // Restore sizes in case a canvas was released (React runs effect
    // cleanups and re-runs effects in development).
    for (const c of [canvasElement.current, offscreen.current]) {
      if (c && (c.width !== renderWidth || c.height !== renderHeight)) {
        c.width = renderWidth;
        c.height = renderHeight;
      }
    }

    const canvas = offscreen.current ?? canvasElement.current;
    if (!canvas) {
      return;
    }
    async function optionalContentConfigPromise(
      pdf: PDFDocumentProxy,
      visibleKeys?: Set<string>,
    ) {
      const optionalContentConfig = await pdf.getOptionalContentConfig();
      for (const [key, layer] of Object.entries(layers as Layers)) {
        const visible = visibleKeys ? visibleKeys.has(key) : layer.visible;
        for (const id of layer.ids) {
          optionalContentConfig.setVisibility(id, visible);
        }
      }
      return optionalContentConfig;
    }

    const ctx = canvas.getContext("2d", {
      alpha: false,
      willReadFrequently: true,
    }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) {
      return;
    }
    patchContextForStyles(ctx as any, () => styleRulesRef.current);

    let cancelled = false;
    let runningTask: { cancel: () => void } | null = null;

    // Single pass unless layers are ghosted or one is "my size"; then the
    // passes are drawn separately and combined (SIZE-01).
    const multiPass = needsLayerPasses(passes);
    const showKeys = new Set(passes.show);

    async function renderPass(
      context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
      visibleKeys?: Set<string>,
    ) {
      const task = (page as PDFPageProxy).render({
        canvasContext: context as any,
        viewport: renderViewport,
        optionalContentConfigPromise: pdf
          ? optionalContentConfigPromise(pdf, visibleKeys)
          : undefined,
      } as RenderParameters);
      runningTask = task;
      await task.promise;
    }

    async function renderExtraPass(keys: string[]) {
      const scratch = isSafari
        ? Object.assign(document.createElement("canvas"), {
            width: renderWidth,
            height: renderHeight,
          })
        : new OffscreenCanvas(renderWidth, renderHeight);
      const sctx = scratch.getContext("2d", {
        alpha: false,
        willReadFrequently: true,
      }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
      patchContextForStyles(sctx as any, () => styleRulesRef.current);
      try {
        await renderPass(sctx, new Set([...passes.show, ...keys]));
        return sctx.getImageData(0, 0, renderWidth, renderHeight).data;
      } finally {
        releaseCanvas(scratch);
      }
    }

    async function render() {
      await renderPass(ctx!, multiPass ? showKeys : undefined);
      if (multiPass && !cancelled) {
        const ghost =
          passes.ghost.length > 0 ? await renderExtraPass(passes.ghost) : null;
        const mine =
          passes.mine !== null && !cancelled
            ? await renderExtraPass([passes.mine])
            : null;
        if (cancelled) return;
        const base = ctx!.getImageData(0, 0, renderWidth, renderHeight);
        compositeLayerPasses(
          base.data,
          renderWidth,
          renderHeight,
          ghost,
          ghostLevel,
          mine,
          hexToRgb(highlight),
          Math.max(1, Math.round(window.devicePixelRatio)),
        );
        ctx!.putImageData(base, 0, 0);
      }
    }

    render()
      .then(() => {
        if (cancelled) return;
        if (renderErosions > 0) {
          let result = ctx.getImageData(0, 0, renderWidth, renderHeight);
          let buffer = new ImageData(renderWidth, renderHeight);
          for (let i = 0; i < renderErosions; i++) {
            erodeImageData(result, buffer);
            [result, buffer] = [buffer, result];
          }
          ctx.putImageData(result, 0, 0);
        } else if (offscreen.current) {
          // draw offscreen canvas to onscreen canvas with filter.
          const dest = canvasElement.current?.getContext("2d");
          if (!dest) {
            return;
          }
          dest.imageSmoothingEnabled = false;
          dest.filter = filter;
          dest.drawImage(canvas, 0, 0);
        }
        onPageRenderSuccess();
      })
      .catch(() => {
        // Intentionally empty
      });

    return () => {
      cancelled = true;
      (runningTask as { cancel: () => void } | null)?.cancel();
    };
  }

  useEffect(drawPageOnCanvas, [
    canvasElement,
    page,
    renderViewport,
    layers,
    pdf,
    erosions,
    filter,
    renderErosions,
    renderWidth,
    renderHeight,
    passes,
    ghostLevel,
    highlight,
    styleRules,
    isSafari,
  ]);

  return (
    <canvas
      className={`${_className}__canvas`}
      ref={canvasElement}
      width={renderWidth}
      height={renderHeight}
      style={{
        width:
          Math.floor(
            viewport.width * PDF_TO_CSS_UNITS * userUnit * patternScale,
          ) + "px",
        height:
          Math.floor(
            viewport.height * PDF_TO_CSS_UNITS * userUnit * patternScale,
          ) + "px",
      }}
    />
  );
}

// Largest canvas iOS and Android will draw: https://jhildenbiddle.github.io/canvas-size/#/?id=test-results
const MAX_CANVAS_AREA = 16_777_216;

// iOS also kills a tab that uses too much memory in total, and a canvas at
// the limit above is 64 MB. Stay well under it there.
const IOS_MAX_CANVAS_AREA = MAX_CANVAS_AREA / 2;
const IOS_MAX_PIXEL_RATIO = 2;

function isIOS(): boolean {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac, but Macs don't have touch screens.
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

function releaseCanvas(canvas: HTMLCanvasElement | OffscreenCanvas) {
  canvas.width = 0;
  canvas.height = 0;
}

function getScale(
  w: number,
  h: number,
  userUnit: number,
  patternScale: number,
): number {
  const ios = isIOS();
  const dpr = ios
    ? Math.min(window.devicePixelRatio, IOS_MAX_PIXEL_RATIO)
    : window.devicePixelRatio;
  const dpi = dpr * userUnit * PDF_TO_CSS_UNITS * patternScale;
  const renderArea = dpi * w * dpi * h;
  const maxArea = ios ? IOS_MAX_CANVAS_AREA : MAX_CANVAS_AREA;
  let scale = dpi;
  if (renderArea > maxArea) {
    // scale to fit max area.
    scale = Math.sqrt(maxArea / (w * h));
    console.log(
      `Canvas area ${renderArea} exceeds max area ${maxArea}, scaling by ${scale} instead.`,
    );
  }
  return scale;
}
