"use client";

import { useMemo, useState } from "react";
import { Project, readFileState } from "@/_lib/projects/model";
import {
  Field,
  buttonClass,
  inputClass,
  primaryButtonClass,
  useProjectsT,
} from "./ui";

/** Choose a piece from a project or one of its versions and open it for re-cut. */
export default function RecutDialog({
  project,
  onClose,
}: {
  project: Project;
  onClose: () => void;
}) {
  const t = useProjectsT();
  const [versionId, setVersionId] = useState("");
  const [fileId, setFileId] = useState(
    project.activeFileId ?? project.files[0]?.id ?? "",
  );
  const [block, setBlock] = useState(false);
  const [w, setW] = useState("500");
  const [h, setH] = useState("300");
  const pieces = useMemo(() => {
    const file = project.files.find((f) => f.id === fileId);
    if (!file) return [];
    const state = versionId
      ? project.versions.find((v) => v.id === versionId)?.state[fileId]
      : readFileState(localStorage, file.name);
    return (state?.pieces?.pieces ?? []).filter((p) => !p.recutOf);
  }, [project, versionId, fileId]);
  const [pieceId, setPieceId] = useState("");
  const chosen = pieces.find((p) => p.id === pieceId) ?? pieces[0];

  const href = chosen
    ? `calibrate?project=${encodeURIComponent(project.id)}&file=${encodeURIComponent(fileId)}&recut=${encodeURIComponent(chosen.id)}` +
      (versionId ? `&version=${encodeURIComponent(versionId)}` : "") +
      (block ? `&block=${Number(w) || 0}x${Number(h) || 0}` : "")
    : "";

  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
      role="dialog"
    >
      <div className="bg-white rounded-lg p-4 max-w-md w-full flex flex-col gap-2 max-h-full overflow-y-auto">
        <h2 className="font-bold">
          {t("recut.title", { name: project.name })}
        </h2>
        <p className="text-sm">{t("recut.help")}</p>
        {project.files.length > 1 && (
          <Field label={t("recut.file")}>
            <select
              className={inputClass}
              value={fileId}
              onChange={(e) => setFileId(e.target.value)}
            >
              {project.files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t("recut.version")}>
          <select
            className={inputClass}
            value={versionId}
            onChange={(e) => setVersionId(e.target.value)}
          >
            <option value="">{t("recut.current")}</option>
            {project.versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("recut.piece")}>
          <select
            className={inputClass}
            value={chosen?.id ?? ""}
            onChange={(e) => setPieceId(e.target.value)}
          >
            {pieces.map((p) => (
              <option key={p.id} value={p.id}>
                {p.number ? `${p.number}. ` : ""}
                {p.name || t("untitled")}
              </option>
            ))}
          </select>
        </Field>
        {pieces.length === 0 && (
          <p className="text-sm text-gray-600">{t("recut.noPieces")}</p>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={block}
            onChange={(e) => setBlock(e.target.checked)}
          />
          {t("recut.block")}
        </label>
        {block && (
          <div className="flex gap-2">
            <Field label={t("recut.blockWidth")}>
              <input
                className={inputClass}
                inputMode="decimal"
                value={w}
                onChange={(e) => setW(e.target.value)}
              />
            </Field>
            <Field label={t("recut.blockHeight")}>
              <input
                className={inputClass}
                inputMode="decimal"
                value={h}
                onChange={(e) => setH(e.target.value)}
              />
            </Field>
          </div>
        )}
        <div className="flex gap-2 justify-end">
          <button className={buttonClass} onClick={onClose}>
            {t("cancel")}
          </button>
          {chosen ? (
            <a className={primaryButtonClass} href={href}>
              {t("recut.go")}
            </a>
          ) : (
            <span className={`${primaryButtonClass} opacity-40`}>
              {t("recut.go")}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
