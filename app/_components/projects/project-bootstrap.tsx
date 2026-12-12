"use client";

import { useEffect, useRef } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useProject } from "@/_hooks/use-project";
import { readFileState } from "@/_lib/projects/model";

/**
 * Applies the deep-link parameters of /calibrate once the project and its
 * pieces are loaded: ?piece=ID selects a piece (QR labels), ?recut=ID starts
 * a single-piece re-cut, optionally from ?version=ID and over a fused block
 * ?block=WxH (mm). Nothing moves until the link asks for it.
 */
export default function ProjectBootstrap() {
  const pieces = usePieces();
  const { project, startRecut } = useProject();
  const done = useRef(false);
  const piecesRef = useRef(pieces);
  piecesRef.current = pieces;

  useEffect(() => {
    if (done.current || !project) return;
    const active = project.files.find((f) => f.id === project.activeFileId);
    if (!active || pieces.fileName !== active.name) return;
    const params = new URLSearchParams(window.location.search);
    const pieceId = params.get("piece");
    const recutId = params.get("recut");
    if (!pieceId && !recutId) {
      done.current = true;
      return;
    }
    // Wait for the pieces of this file to be loaded from localStorage.
    const timer = setTimeout(() => {
      if (done.current) return;
      done.current = true;
      const versionId = params.get("version");
      if (pieceId && pieces.pieces.some((p) => p.id === pieceId)) {
        pieces.select(pieceId);
      }
      if (recutId) {
        const fileId = params.get("file") ?? project.activeFileId ?? "";
        const source = versionId
          ? project.versions.find((v) => v.id === versionId)?.state[fileId]
              ?.pieces?.pieces
          : readFileState(localStorage, active.name).pieces?.pieces;
        const piece = source?.find((p) => p.id === recutId);
        if (piece) {
          const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(
            params.get("block") ?? "",
          );
          startRecut(piece, m ? { block: { w: +m[1], h: +m[2] } } : undefined);
        }
      }
      // Don't repeat on reload.
      params.delete("piece");
      params.delete("recut");
      params.delete("version");
      params.delete("block");
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?${params.toString()}`,
      );
    }, 200);
    return () => clearTimeout(timer);
  }, [project, pieces, startRecut]);

  // Select a piece when asked by another window (instruction viewer) or by a
  // note's "show" button.
  useEffect(() => {
    const select = (id: string) => {
      if (piecesRef.current.pieces.some((p) => p.id === id))
        piecesRef.current.select(id);
    };
    const onEvent = (e: Event) => select((e as CustomEvent<string>).detail);
    window.addEventListener("pp-select-piece", onEvent);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("pp-instruction-pieces");
      channel.onmessage = (e) => select(e.data?.pieceId);
    } catch {}
    return () => {
      window.removeEventListener("pp-select-piece", onEvent);
      channel?.close();
    };
  }, []);

  return null;
}
