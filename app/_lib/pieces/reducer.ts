/**
 * State and reducer for the pieces of the open file. Pure: persistence is
 * done by the React provider after each change.
 */
import { Piece, Placement } from "./model";
import { PiecesDoc, emptyDoc } from "./storage";
import {
  markNextCut,
  movePiece,
  setCopyCut,
  setQuantity,
  unmarkLastCut,
} from "./cutting";

export interface PiecesState {
  doc: PiecesDoc;
  /** Selected (and, in focus mode, current) piece. */
  selectedId: string | null;
  focus: boolean;
  /** Material key that next/previous and "mark cut" work on; null = all. */
  activeMaterial: string | null;
  /** Last deleted piece and its index, for undo. */
  lastDeleted: { piece: Piece; index: number } | null;
  /** Bumped on every change that must be saved. */
  revision: number;
}

export function initialPiecesState(fileName: string): PiecesState {
  return {
    doc: emptyDoc(fileName),
    selectedId: null,
    focus: false,
    activeMaterial: null,
    lastDeleted: null,
    revision: 0,
  };
}

export type PiecesAction =
  | { type: "load"; doc: PiecesDoc }
  | { type: "add"; piece: Piece; select?: boolean }
  | { type: "update"; id: string; update: (p: Piece) => Piece }
  | { type: "patch"; id: string; patch: Partial<Piece> }
  | { type: "place"; id: string; placement: Placement }
  | { type: "remove"; id: string }
  | { type: "undoRemove" }
  | { type: "reorder"; id: string; delta: number }
  | { type: "select"; id: string | null }
  | { type: "focus"; on: boolean }
  | { type: "activeMaterial"; key: string | null }
  | {
      type: "setCopyCut";
      id: string;
      cutId: string;
      index: number;
      cut: boolean;
      now: number;
    }
  | { type: "markCut"; id: string; now: number }
  | { type: "unmarkCut"; id: string }
  | { type: "setQuantity"; id: string; cutId: string; quantity: number };

function withPieces(
  state: PiecesState,
  pieces: Piece[],
  extra: Partial<PiecesState> = {},
): PiecesState {
  return {
    ...state,
    ...extra,
    doc: {
      ...state.doc,
      pieces,
      currentId:
        extra.selectedId !== undefined ? extra.selectedId : state.selectedId,
      updatedAt: Date.now(),
    },
    revision: state.revision + 1,
  };
}

function mapPiece(
  state: PiecesState,
  id: string,
  f: (p: Piece) => Piece,
): PiecesState {
  let changed = false;
  const pieces = state.doc.pieces.map((p) => {
    if (p.id !== id) return p;
    const n = f(p);
    if (n !== p) changed = true;
    return n;
  });
  return changed ? withPieces(state, pieces) : state;
}

export function piecesReducer(
  state: PiecesState,
  action: PiecesAction,
): PiecesState {
  switch (action.type) {
    case "load":
      return {
        ...initialPiecesState(action.doc.fileName),
        doc: action.doc,
        selectedId: action.doc.currentId,
      };
    case "add":
      return withPieces(
        state,
        [...state.doc.pieces, action.piece],
        action.select ? { selectedId: action.piece.id } : {},
      );
    case "update":
      return mapPiece(state, action.id, action.update);
    case "patch":
      return mapPiece(state, action.id, (p) => ({
        ...p,
        ...action.patch,
        id: p.id,
      }));
    case "place":
      return mapPiece(state, action.id, (p) => ({
        ...p,
        placement: action.placement,
      }));
    case "remove": {
      const index = state.doc.pieces.findIndex((p) => p.id === action.id);
      if (index < 0) return state;
      const piece = state.doc.pieces[index];
      return withPieces(
        state,
        state.doc.pieces.filter((p) => p.id !== action.id),
        {
          lastDeleted: { piece, index },
          selectedId: state.selectedId === action.id ? null : state.selectedId,
        },
      );
    }
    case "undoRemove": {
      if (!state.lastDeleted) return state;
      const { piece, index } = state.lastDeleted;
      const pieces = state.doc.pieces.slice();
      pieces.splice(Math.min(index, pieces.length), 0, piece);
      return withPieces(state, pieces, {
        lastDeleted: null,
        selectedId: piece.id,
      });
    }
    case "reorder":
      return withPieces(
        state,
        movePiece(state.doc.pieces, action.id, action.delta),
      );
    case "select":
      if (state.selectedId === action.id) return state;
      return {
        ...state,
        selectedId: action.id,
        doc: { ...state.doc, currentId: action.id },
        revision: state.revision + 1,
      };
    case "focus":
      return { ...state, focus: action.on };
    case "activeMaterial":
      return { ...state, activeMaterial: action.key };
    case "setCopyCut":
      return mapPiece(state, action.id, (p) =>
        setCopyCut(p, action.cutId, action.index, action.cut, action.now),
      );
    case "markCut":
      return mapPiece(state, action.id, (p) =>
        markNextCut(p, state.activeMaterial, action.now),
      );
    case "unmarkCut":
      return mapPiece(state, action.id, (p) =>
        unmarkLastCut(p, state.activeMaterial),
      );
    case "setQuantity":
      return mapPiece(state, action.id, (p) =>
        setQuantity(p, action.cutId, action.quantity),
      );
  }
}
