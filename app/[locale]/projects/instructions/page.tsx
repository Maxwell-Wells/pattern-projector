"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { getBlob, getProject } from "@/_lib/projects/db";
import { Project, readFileState } from "@/_lib/projects/model";
import { Piece } from "@/_lib/pieces";
import { PIECE_CHANNEL } from "@/_components/projects/tab-instructions";
import { useProjectsT } from "@/_components/projects/ui";

const InstructionViewer = dynamic(
  () => import("@/_components/projects/instruction-viewer"),
  { ssr: false },
);

/**
 * Second-window instruction viewer (AFT-06). Piece names come from the
 * project's saved pieces; clicking a highlighted reference tells the
 * projection window to select that piece.
 */
export default function InstructionsWindow() {
  const t = useProjectsT();
  const [project, setProject] = useState<Project | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [width, setWidth] = useState(800);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("project");
    if (!id) return setMissing(true);
    getProject(id).then(async (p) => {
      if (!p?.instructions) return setMissing(true);
      setProject(p);
      setBlob(await getBlob(p.instructions.blobId));
      const all: Piece[] = [];
      for (const f of p.files) {
        all.push(...(readFileState(localStorage, f.name).pieces?.pieces ?? []));
      }
      setPieces(all);
    });
    const onResize = () => setWidth(Math.min(1000, window.innerWidth - 32));
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <main className="p-4 bg-white text-black h-full overflow-auto">
      <h1 className="font-bold mb-2">
        {project
          ? `${project.name} - ${project.instructions?.name}`
          : t("instructions.title")}
      </h1>
      {missing && <p>{t("instructions.missing")}</p>}
      {blob && (
        <InstructionViewer
          blob={blob}
          pieces={pieces}
          width={width}
          onPiece={(pieceId) => {
            try {
              const ch = new BroadcastChannel(PIECE_CHANNEL);
              ch.postMessage({ pieceId });
              ch.close();
            } catch {}
          }}
        />
      )}
    </main>
  );
}
