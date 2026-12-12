"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { usePieces } from "@/_hooks/use-pieces";
import { useProject } from "@/_hooks/use-project";
import { attachInstructions, saveProject } from "@/_lib/projects/actions";
import { deleteBlob, getBlob } from "@/_lib/projects/db";
import { NeedsProject } from "./project-panel";
import { buttonClass, primaryButtonClass, useProjectsT } from "./ui";

const InstructionViewer = dynamic(() => import("./instruction-viewer"), {
  ssr: false,
});

export const PIECE_CHANNEL = "pp-instruction-pieces";

/** IMP-11 / AFT-06: attach the instruction PDF; view it beside the projection. */
export default function InstructionsTab() {
  const t = useProjectsT();
  const locale = useLocale();
  const pieces = usePieces();
  const { project } = useProject();
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const blobId = project?.instructions?.blobId;
  useEffect(() => {
    setBlob(null);
    if (blobId) getBlob(blobId).then(setBlob);
  }, [blobId]);
  if (!project) return <NeedsProject />;
  return (
    <>
      <p className="text-xs">{t("instructions.help")}</p>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          await attachInstructions(project, f);
          setBusy(false);
        }}
      />
      <div className="flex gap-1 flex-wrap">
        <button
          className={primaryButtonClass}
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {project.instructions
            ? t("instructions.replace")
            : t("instructions.attach")}
        </button>
        {project.instructions && (
          <>
            <a
              className={buttonClass}
              target="_blank"
              rel="noreferrer"
              href={`/${locale}/projects/instructions?project=${encodeURIComponent(project.id)}`}
            >
              {t("instructions.newWindow")}
            </a>
            <button
              className={buttonClass}
              onClick={async () => {
                if (project.instructions)
                  await deleteBlob(project.instructions.blobId);
                await saveProject({ ...project, instructions: null });
              }}
            >
              {t("instructions.remove")}
            </button>
          </>
        )}
      </div>
      {project.instructions && (
        <p className="text-xs">{project.instructions.name}</p>
      )}
      {blob && (
        <InstructionViewer
          blob={blob}
          pieces={pieces.pieces}
          width={290}
          onPiece={(id) => pieces.select(id)}
        />
      )}
    </>
  );
}
