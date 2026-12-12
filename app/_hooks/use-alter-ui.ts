"use client";

/**
 * Transient state shared between the alteration panel and the projection:
 * points picked on the selected piece (piece-local pt), a preview of the
 * result, and edges to highlight. Nothing here is persisted.
 */
import { useSyncExternalStore } from "react";
import type { Pt } from "@/_lib/pieces/model";
import type { Mark } from "@/_lib/pieces/alter/types";

export interface AlterUiState {
  pieceId: string | null;
  /** Points picked so far, piece-local. */
  picks: Pt[];
  /** Number of picks wanted; picking stops being accepted beyond it. */
  wanted: number;
  /** Result preview for pieceId. */
  preview: { outline: Pt[]; marks: Mark[] } | null;
  /** Polylines (piece-local) to highlight, e.g. seam edges. */
  highlights: { pieceId: string; chain: Pt[]; color?: string }[];
  showOriginal: boolean;
  /** Maps a raw click to the point stored (e.g. snapped to the outline). */
  snap: ((p: Pt, index: number) => Pt) | null;
}

let state: AlterUiState = {
  pieceId: null,
  picks: [],
  wanted: 0,
  preview: null,
  highlights: [],
  showOriginal: true,
  snap: null,
};
const listeners = new Set<() => void>();

function set(patch: Partial<AlterUiState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const alterUi = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  set,
  startPicking(
    pieceId: string,
    wanted: number,
    snap: AlterUiState["snap"] = null,
    keep: Pt[] = [],
  ) {
    set({ pieceId, wanted, picks: keep, snap });
  },
  addPick(p: Pt) {
    if (state.picks.length >= state.wanted) return;
    const q = state.snap ? state.snap(p, state.picks.length) : p;
    set({ picks: [...state.picks, q] });
  },
  undoPick() {
    set({ picks: state.picks.slice(0, -1) });
  },
  clearPicks() {
    set({ picks: [], wanted: 0 });
  },
  setPreview(preview: AlterUiState["preview"]) {
    set({ preview });
  },
  setHighlights(highlights: AlterUiState["highlights"]) {
    set({ highlights });
  },
  reset() {
    set({ picks: [], wanted: 0, preview: null, highlights: [], pieceId: null });
  },
};

export function useAlterUi(): AlterUiState {
  return useSyncExternalStore(alterUi.subscribe, alterUi.get, alterUi.get);
}
