"use client";

import { useRef, useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useProject } from "@/_hooks/use-project";
import { NoteScope, ProjectNote } from "@/_lib/projects/model";
import { pieceTitle, usePiecesT } from "../pieces/piece-text";
import { NeedsProject } from "./project-panel";
import {
  Field,
  buttonClass,
  inputClass,
  primaryButtonClass,
  useBlobUrl,
  useProjectsT,
} from "./ui";

function Photo({ id }: { id: string }) {
  const url = useBlobUrl(id);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? (
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} alt="" className="h-16 rounded border" />
    </a>
  ) : null;
}

/** AFT-01: notes and photos on the project, a piece or a seam. */
export default function NotesTab() {
  const t = useProjectsT();
  const pt = usePiecesT();
  const { project, addNote, deleteNote } = useProject();
  const { selected } = usePieces();
  const [scopeKind, setScopeKind] = useState<"project" | "piece" | "seam">(
    "project",
  );
  const [text, setText] = useState("");
  const [seam, setSeam] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [filter, setFilter] = useState<"all" | "selected">("all");
  const fileRef = useRef<HTMLInputElement>(null);
  if (!project) return <NeedsProject />;

  const pieceScope = selected
    ? { pieceId: selected.id, pieceName: pieceTitle(pt, selected) }
    : null;
  const canAdd =
    (text.trim() || photos.length) &&
    (scopeKind === "project" || pieceScope) &&
    (scopeKind !== "seam" || seam.trim());
  const scopeOf = (): NoteScope =>
    scopeKind === "project" || !pieceScope
      ? { kind: "project" }
      : scopeKind === "piece"
        ? { kind: "piece", ...pieceScope }
        : { kind: "seam", ...pieceScope, label: seam.trim() };
  const shown = project.notes.filter(
    (n) =>
      filter === "all" ||
      (selected &&
        n.scope.kind !== "project" &&
        n.scope.pieceId === selected.id),
  );
  const scopeText = (n: ProjectNote) =>
    n.scope.kind === "project"
      ? t("notes.scopeProject")
      : n.scope.kind === "piece"
        ? t("notes.scopePiece", { name: n.scope.pieceName })
        : t("notes.scopeSeam", {
            name: n.scope.pieceName,
            seam: n.scope.label,
          });
  return (
    <>
      <Field label={t("notes.attachTo")}>
        <select
          className={inputClass}
          value={scopeKind}
          onChange={(e) => setScopeKind(e.target.value as typeof scopeKind)}
        >
          <option value="project">{t("notes.scopeProject")}</option>
          <option value="piece" disabled={!selected}>
            {t("notes.selectedPiece")}
          </option>
          <option value="seam" disabled={!selected}>
            {t("notes.selectedSeam")}
          </option>
        </select>
      </Field>
      {scopeKind === "seam" && (
        <input
          className={inputClass}
          placeholder={t("notes.seamName")}
          value={seam}
          onChange={(e) => setSeam(e.target.value)}
        />
      )}
      {scopeKind !== "project" && pieceScope && (
        <p className="text-xs">{pieceScope.pieceName}</p>
      )}
      <textarea
        className={inputClass}
        rows={3}
        placeholder={t("notes.placeholder")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          setPhotos([...photos, ...Array.from(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      <div className="flex gap-1 items-center">
        <button
          className={buttonClass}
          onClick={() => fileRef.current?.click()}
        >
          {t("notes.addPhoto")}
        </button>
        {photos.length > 0 && (
          <span className="text-xs">
            {t("notes.photos", { count: photos.length })}
          </span>
        )}
        <button
          className={primaryButtonClass}
          disabled={!canAdd}
          onClick={async () => {
            await addNote(scopeOf(), text, photos);
            setText("");
            setPhotos([]);
            setSeam("");
          }}
        >
          {t("notes.add")}
        </button>
      </div>
      <div className="flex gap-1">
        <button
          className={`${buttonClass} ${filter === "all" ? "!bg-purple-600 !text-white" : ""}`}
          onClick={() => setFilter("all")}
        >
          {t("notes.all")}
        </button>
        <button
          className={`${buttonClass} ${filter === "selected" ? "!bg-purple-600 !text-white" : ""}`}
          onClick={() => setFilter("selected")}
        >
          {t("notes.forSelected")}
        </button>
      </div>
      {shown.length === 0 && <p className="text-xs">{t("notes.none")}</p>}
      <ul className="flex flex-col gap-1">
        {[...shown].reverse().map((n) => (
          <li
            key={n.id}
            className="border border-gray-300 dark:border-gray-700 rounded p-1 text-xs flex flex-col gap-1"
          >
            <span className="font-medium">
              {scopeText(n)} · {new Date(n.createdAt).toLocaleDateString()}
            </span>
            {n.text && <span className="whitespace-pre-wrap">{n.text}</span>}
            {n.photoIds.length > 0 && (
              <span className="flex gap-1 flex-wrap">
                {n.photoIds.map((id) => (
                  <Photo key={id} id={id} />
                ))}
              </span>
            )}
            <span className="flex gap-1">
              {n.scope.kind !== "project" && n.scope.pieceId && (
                <button
                  className={buttonClass}
                  onClick={() =>
                    n.scope.kind !== "project" &&
                    n.scope.pieceId &&
                    window.dispatchEvent(
                      new CustomEvent("pp-select-piece", {
                        detail: n.scope.pieceId,
                      }),
                    )
                  }
                >
                  {t("notes.show")}
                </button>
              )}
              <button className={buttonClass} onClick={() => deleteNote(n)}>
                {t("delete")}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
