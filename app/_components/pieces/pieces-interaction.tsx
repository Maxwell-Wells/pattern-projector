"use client";

/**
 * Pointer handling for pieces, wrapped around the whole-page <Draggable>.
 * Capture-phase handlers take the events they need (piece hit, creation
 * tools) and let everything else through, so the whole-page tools keep
 * working unchanged when there are no pieces or the pointer misses them.
 */
import { ReactNode, useCallback, useRef } from "react";
import Matrix, { inverse } from "ml-matrix";
import { usePieces } from "@/_hooks/use-pieces";
import { alterUi } from "@/_hooks/use-alter-ui";
import { useOptionalMarking } from "@/_hooks/use-marking";
import { useTransformContext } from "@/_hooks/use-transform-context";
import { transformPoint } from "@/_lib/geometry";
import { Point } from "@/_lib/point";
import {
  Mask,
  MIN_PIECE_AREA,
  Piece,
  PT_TO_PX,
  createRasterPiece,
  detectRegion,
  inkMask,
  layoutLineToPiece,
  layoutToPattern,
  pieceMatrix,
  regionToOutline,
  union,
  isConnected,
} from "@/_lib/pieces";
import {
  apply,
  invert,
  pointInShape,
  simplifyPolygon,
} from "@/_lib/pieces/geometry";
import { captureLayout, captureResolution } from "@/_lib/pieces/dom-capture";
import { useSeamPointer } from "./seam-interaction";
import { useNicheCapture } from "@/_components/niche/niche-interaction";
import { useOptionalNiche } from "@/_hooks/use-niche";

const CLOSE_RADIUS = 16; // client px
const LASSO_STEP = 6; // client px between freehand points

/** Topmost piece under a layout-px point. */
export function hitTest(
  pieces: Piece[],
  p: Point,
  patternScale: number,
  skip?: (piece: Piece) => boolean,
): Piece | null {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const piece = pieces[i];
    if (skip?.(piece)) continue;
    try {
      const local = apply(invert(pieceMatrix(piece, patternScale)), p);
      if (pointInShape(local, piece.outline, piece.holes ?? [])) return piece;
    } catch {}
  }
  return null;
}

export default function PiecesInteraction({
  calibrationTransform,
  children,
}: {
  calibrationTransform: Matrix;
  children: ReactNode;
}) {
  const pieces = usePieces();
  const seamPointer = useSeamPointer();
  const marking = useOptionalMarking();
  const niche = useOptionalNiche();
  const nicheCapture = useNicheCapture(calibrationTransform);
  const transform = useTransformContext();
  const drag = useRef<{
    id: string;
    start: Point;
    x: number;
    y: number;
  } | null>(null);
  const lasso = useRef<{
    pressing: boolean;
    freehand: number;
    lastClient: Point | null;
  }>({
    pressing: false,
    freehand: 0,
    lastClient: null,
  });
  const inkCache = useRef<{ key: string; ink: Mask; res: number } | null>(null);
  const lastDetect = useRef<{
    pieceId: string;
    region: Mask;
    key: string;
  } | null>(null);
  const busy = useRef(false);

  const layoutToClient = useCallback(
    (p: Point) => transformPoint(p, calibrationTransform.mmul(transform)),
    [calibrationTransform, transform],
  );
  const clientToLayout = useCallback(
    (p: Point) =>
      transformPoint(p, inverse(calibrationTransform.mmul(transform))),
    [calibrationTransform, transform],
  );

  const {
    tool,
    draft,
    setDraft,
    selected,
    patternScale,
    interactionDisabled,
    state,
    settings,
  } = pieces;

  function finishPolygon(points: Point[], method: "lasso" | "polygon") {
    const outline = simplifyPolygon(
      points.map((p) => layoutToPattern(p, patternScale)),
      method === "lasso" ? 0.75 : 0.01,
    );
    const piece = createRasterPiece({
      outline,
      fileName: pieces.fileName,
      method,
      layoutSignature: pieces.layoutSignature,
      pieces: pieces.pieces,
    });
    setDraft([]);
    lasso.current = { pressing: false, freehand: 0, lastClient: null };
    if (!piece) {
      pieces.setMessage("tooSmall");
      return;
    }
    pieces.addPiece(piece);
    pieces.setMessage("created");
  }

  async function getInk(): Promise<{
    key: string;
    ink: Mask;
    res: number;
  } | null> {
    const container = pieces.sourceRef.current;
    if (!container) return null;
    const w = container.offsetWidth;
    const h = container.offsetHeight;
    if (w === 0 || h === 0) return null;
    const key = `${pieces.renderVersion}|${patternScale}|${w}x${h}`;
    if (inkCache.current?.key === key) return inkCache.current;
    const res = captureResolution(w, h, 2, 10_000_000);
    const canvas = await captureLayout(
      container,
      { x: 0, y: 0, width: w, height: h },
      res,
      patternScale,
    );
    if (!canvas) return null;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    canvas.width = 0;
    canvas.height = 0;
    inkCache.current = {
      key,
      ink: inkMask(img.data, img.width, img.height),
      res,
    };
    return inkCache.current;
  }

  async function autodetect(p: Point, add: boolean) {
    if (busy.current) return;
    busy.current = true;
    pieces.setMessage("detecting");
    try {
      const cache = await getInk();
      if (!cache) {
        pieces.setMessage("detect.noRaster");
        return;
      }
      const { ink, res, key } = cache;
      const pxPerPt = PT_TO_PX * patternScale * res;
      const r = detectRegion(ink, p.x * res, p.y * res, {
        gapClose: Math.round(settings.detectGap * pxPerPt),
        maxLineWidth: Math.max(2, Math.round(2 * pxPerPt)),
        minArea: MIN_PIECE_AREA * pxPerPt * pxPerPt,
      });
      if (!r.ok) {
        pieces.setMessage(`detect.${r.reason}`);
        return;
      }
      const toPt = (q: Point) => ({ x: q.x / pxPerPt, y: q.y / pxPerPt });
      const last = lastDetect.current;
      if (
        add &&
        last &&
        last.key === key &&
        pieces.pieces.some((x) => x.id === last.pieceId)
      ) {
        const region = union(last.region, r.region);
        if (!isConnected(region)) {
          pieces.setMessage("notAdjacent");
          return;
        }
        const outline = regionToOutline(region, 0.6).map(toPt);
        pieces.patchPiece(last.pieceId, { outline });
        lastDetect.current = { ...last, region };
        pieces.setMessage("extended");
        return;
      }
      const outline = regionToOutline(r.region, 0.6).map(toPt);
      const piece = createRasterPiece({
        outline,
        fileName: pieces.fileName,
        method: "autodetect",
        layoutSignature: pieces.layoutSignature,
        pieces: pieces.pieces,
      });
      if (!piece) {
        pieces.setMessage("detect.tooSmall");
        return;
      }
      pieces.addPiece(piece);
      lastDetect.current = { pieceId: piece.id, region: r.region, key };
      pieces.setMessage("created");
    } finally {
      busy.current = false;
    }
  }

  function setLineFromDraft(points: Point[]) {
    if (!selected) return;
    const line = layoutLineToPiece(
      [points[0], points[1]],
      selected,
      patternScale,
    );
    if (tool === "grain") {
      pieces.patchPiece(selected.id, { grainline: line });
    } else {
      pieces.patchPiece(selected.id, { foldLine: line, onFold: true });
    }
    pieces.setTool("select");
  }

  function handlePointerDown(e: React.PointerEvent) {
    if (interactionDisabled || e.button > 0) return;
    if (nicheCapture(e)) return;
    const client = { x: e.clientX, y: e.clientY };
    const p = clientToLayout(client);

    // Marking tools (MARK-01): clicks place points on the selected piece.
    if (marking?.tool && tool === "select") {
      e.stopPropagation();
      e.preventDefault();
      if (!selected) {
        pieces.setMessage("selectFirst");
        return;
      }
      marking.addPoint(p);
      return;
    }

    // Seam tools and truing handles (EDIT-01/10) come first.
    const q = clientToLayout({ x: client.x + 10, y: client.y });
    const perClient = Math.hypot(q.x - p.x, q.y - p.y) / 10;
    if (seamPointer.down(p, perClient, e.shiftKey)) {
      e.stopPropagation();
      e.preventDefault();
      (e.target as Element).setPointerCapture?.(e.pointerId);
      return;
    }

    if (tool === "polygon") {
      e.stopPropagation();
      e.preventDefault();
      if (draft.length >= 3) {
        const first = layoutToClient(draft[0]);
        if (Math.hypot(first.x - client.x, first.y - client.y) < CLOSE_RADIUS) {
          finishPolygon(
            draft,
            lasso.current.freehand > 0 ? "lasso" : "polygon",
          );
          return;
        }
      }
      setDraft((d) => [...d, p]);
      lasso.current = {
        pressing: true,
        freehand: lasso.current.freehand,
        lastClient: client,
      };
      return;
    }
    if (tool === "grain" || tool === "fold") {
      e.stopPropagation();
      e.preventDefault();
      if (!selected) {
        pieces.setMessage("selectFirst");
        return;
      }
      const next = [...draft, p];
      if (next.length >= 2) {
        setLineFromDraft(next);
      } else {
        setDraft(next);
      }
      return;
    }
    if (tool === "pick") {
      e.stopPropagation();
      e.preventDefault();
      if (!selected) {
        pieces.setMessage("selectFirst");
        return;
      }
      try {
        alterUi.addPick(apply(invert(pieceMatrix(selected, patternScale)), p));
      } catch {}
      return;
    }
    if (tool === "autodetect") {
      e.stopPropagation();
      e.preventDefault();
      void autodetect(p, e.shiftKey);
      return;
    }

    // Select / drag a piece.
    const hit = hitTest(
      pieces.pieces,
      p,
      patternScale,
      (piece) =>
        (state.focus &&
          settings.focusOthers === "hide" &&
          piece.id !== state.selectedId) ||
        (niche !== null && !niche.isVisible(piece)),
    );
    if (hit) {
      e.stopPropagation();
      pieces.select(hit.id);
      drag.current = {
        id: hit.id,
        start: p,
        x: hit.placement.x,
        y: hit.placement.y,
      };
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } else if (!state.focus && state.selectedId) {
      pieces.select(null);
    }
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (seamPointer.move(clientToLayout({ x: e.clientX, y: e.clientY }))) {
      e.stopPropagation();
      return;
    }
    if (tool === "polygon" && lasso.current.pressing) {
      e.stopPropagation();
      if (e.buttons === 0) {
        lasso.current.pressing = false;
        return;
      }
      const client = { x: e.clientX, y: e.clientY };
      const last = lasso.current.lastClient;
      if (
        last &&
        Math.hypot(last.x - client.x, last.y - client.y) >= LASSO_STEP
      ) {
        lasso.current.lastClient = client;
        lasso.current.freehand++;
        const q = clientToLayout(client);
        setDraft((d) => [...d, q]);
      }
      return;
    }
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    if (e.buttons === 0 && e.pointerType === "mouse") {
      drag.current = null;
      return;
    }
    const p = clientToLayout({ x: e.clientX, y: e.clientY });
    const delta = layoutToPattern(
      { x: p.x - d.start.x, y: p.y - d.start.y },
      patternScale,
    );
    const piece = pieces.pieces.find((x) => x.id === d.id);
    if (piece) {
      pieces.placePiece(d.id, {
        ...piece.placement,
        x: d.x + delta.x,
        y: d.y + delta.y,
      });
    }
  }

  function handlePointerUp(e: React.PointerEvent) {
    if (seamPointer.up()) {
      e.stopPropagation();
      return;
    }
    if (tool === "polygon" && lasso.current.pressing) {
      e.stopPropagation();
      lasso.current.pressing = false;
      // A freehand stroke closes itself when released.
      if (lasso.current.freehand >= 8 && draft.length >= 3) {
        finishPolygon(draft, "lasso");
      }
      return;
    }
    if (drag.current) {
      e.stopPropagation();
      drag.current = null;
    }
  }

  return (
    <div
      onPointerDownCapture={handlePointerDown}
      onPointerMoveCapture={handlePointerMove}
      onPointerUpCapture={handlePointerUp}
      className={
        (tool !== "select" ||
          seamPointer.active ||
          marking?.tool ||
          (niche && niche.tool !== "none")) &&
        !interactionDisabled
          ? "cursor-crosshair"
          : ""
      }
    >
      {children}
    </div>
  );
}

/** Close the in-progress polygon from the keyboard (Enter). */
export function closeDraftPolygon(pieces: ReturnType<typeof usePieces>): void {
  const { draft, patternScale } = pieces;
  if (draft.length < 3) return;
  const outline = draft.map((p) => layoutToPattern(p, patternScale));
  const piece = createRasterPiece({
    outline,
    fileName: pieces.fileName,
    method: "polygon",
    layoutSignature: pieces.layoutSignature,
    pieces: pieces.pieces,
  });
  pieces.setDraft([]);
  if (piece) {
    pieces.addPiece(piece);
    pieces.setMessage("created");
  } else {
    pieces.setMessage("tooSmall");
  }
}
