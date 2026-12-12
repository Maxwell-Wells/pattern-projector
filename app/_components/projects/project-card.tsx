"use client";

import { useState } from "react";
import { Project, parseTagInput, projectTags } from "@/_lib/projects/model";
import { readFileState } from "@/_lib/projects/model";
import { progress } from "@/_lib/pieces";
import {
  Field,
  buttonClass,
  inputClass,
  primaryButtonClass,
  useBlobUrl,
  useProjectsT,
} from "./ui";

export function projectProgress(p: Project) {
  let cut = 0;
  let total = 0;
  for (const f of p.files) {
    const s = readFileState(localStorage, f.name);
    const pr = progress((s.pieces?.pieces ?? []).filter((x) => !x.recutOf));
    cut += pr.cut;
    total += pr.total;
  }
  return { cut, total };
}

export default function ProjectCard({
  project,
  onSave,
  onDelete,
  onExport,
  onTag,
  onRecut,
}: {
  project: Project;
  onSave: (p: Project) => void;
  onDelete: (p: Project) => void;
  onExport: (p: Project) => void;
  onTag: (tag: string) => void;
  onRecut: (p: Project) => void;
}) {
  const t = useProjectsT();
  const thumb = useBlobUrl(project.thumbnailBlobId);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState({
    name: project.name,
    designer: project.designer,
    garment: project.garment,
    fabric: project.fabric,
    tags: project.tags.join(", "),
    sizes: project.sizes.join(", "),
  });
  const pr = projectProgress(project);

  return (
    <li className="border border-gray-300 dark:border-gray-600 rounded-lg overflow-hidden flex flex-col bg-white">
      <a
        href={`calibrate?project=${encodeURIComponent(project.id)}`}
        className="block bg-gray-100 h-40 flex items-center justify-center"
        aria-label={t("open")}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {thumb ? (
          <img src={thumb} alt="" className="max-h-40 object-contain" />
        ) : (
          <span className="text-gray-500 text-sm">{t("noThumbnail")}</span>
        )}
      </a>
      <div className="p-2 flex flex-col gap-1 flex-1">
        {editing ? (
          <div className="flex flex-col gap-1">
            <Field label={t("name")}>
              <input
                className={inputClass}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <Field label={t("designer")}>
              <input
                className={inputClass}
                value={draft.designer}
                onChange={(e) =>
                  setDraft({ ...draft, designer: e.target.value })
                }
              />
            </Field>
            <Field label={t("garment")}>
              <input
                className={inputClass}
                value={draft.garment}
                onChange={(e) =>
                  setDraft({ ...draft, garment: e.target.value })
                }
              />
            </Field>
            <Field label={t("fabric")}>
              <input
                className={inputClass}
                value={draft.fabric}
                onChange={(e) => setDraft({ ...draft, fabric: e.target.value })}
              />
            </Field>
            <Field label={t("sizes")}>
              <input
                className={inputClass}
                value={draft.sizes}
                onChange={(e) => setDraft({ ...draft, sizes: e.target.value })}
              />
            </Field>
            <Field label={t("tags")}>
              <input
                className={inputClass}
                value={draft.tags}
                onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
              />
            </Field>
            <div className="flex gap-2">
              <button
                className={primaryButtonClass}
                onClick={() => {
                  onSave({
                    ...project,
                    name: draft.name.trim() || project.name,
                    designer: draft.designer.trim(),
                    garment: draft.garment.trim(),
                    fabric: draft.fabric.trim(),
                    tags: parseTagInput(draft.tags),
                    sizes: parseTagInput(draft.sizes),
                  });
                  setEditing(false);
                }}
              >
                {t("save")}
              </button>
              <button className={buttonClass} onClick={() => setEditing(false)}>
                {t("cancel")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <h3 className="font-bold text-base leading-tight">
              {project.name}
            </h3>
            <p className="text-xs text-gray-600">
              {[project.designer, project.garment, project.fabric]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {project.sizes.length > 0 && (
              <p className="text-xs">
                {t("sizeN", { size: project.sizes.join(", ") })}
              </p>
            )}
            <p className="text-xs">
              {t("files", { count: project.files.length })}
              {pr.total > 0 &&
                ` · ${t("cutProgress", { cut: pr.cut, total: pr.total })}`}
              {project.versions.length > 0 &&
                ` · ${t("versionsN", { count: project.versions.length })}`}
            </p>
            <p className="flex flex-wrap gap-1">
              {projectTags(project).map((tag) => (
                <button
                  key={tag}
                  className="text-xs px-1.5 rounded-full bg-purple-100 text-purple-900 hover:bg-purple-200"
                  onClick={() => onTag(tag)}
                >
                  {tag}
                </button>
              ))}
            </p>
          </>
        )}
        {!editing && (
          <div className="flex flex-wrap gap-1 mt-auto pt-1">
            <a
              className={primaryButtonClass}
              href={`calibrate?project=${encodeURIComponent(project.id)}`}
            >
              {t("open")}
            </a>
            <button className={buttonClass} onClick={() => setEditing(true)}>
              {t("edit")}
            </button>
            <button className={buttonClass} onClick={() => onRecut(project)}>
              {t("recut.button")}
            </button>
            <button className={buttonClass} onClick={() => onExport(project)}>
              {t("export")}
            </button>
            {confirm ? (
              <>
                <button
                  className={`${buttonClass} !border-red-600 !text-red-700`}
                  onClick={() => onDelete(project)}
                >
                  {t("confirmDelete")}
                </button>
                <button
                  className={buttonClass}
                  onClick={() => setConfirm(false)}
                >
                  {t("cancel")}
                </button>
              </>
            ) : (
              <button className={buttonClass} onClick={() => setConfirm(true)}>
                {t("delete")}
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
