"use client";

import { useState } from "react";
import { useProject } from "@/_hooks/use-project";
import { diffVersions } from "@/_lib/projects/model";
import { NeedsProject } from "./project-panel";
import {
  buttonClass,
  inputClass,
  primaryButtonClass,
  useProjectsT,
} from "./ui";

/** PRJ-05: named snapshots of the project's pieces and settings, with restore. */
export default function VersionsTab() {
  const t = useProjectsT();
  const { project, saveVersion, restoreVersion, deleteVersion } = useProject();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [compare, setCompare] = useState<{ a: string; b: string } | null>(null);
  if (!project) return <NeedsProject />;
  const diff =
    compare &&
    (() => {
      const a = project.versions.find((v) => v.id === compare.a);
      const b = project.versions.find((v) => v.id === compare.b);
      return a && b ? diffVersions(a, b) : null;
    })();
  return (
    <>
      <p className="text-xs">{t("versions.help")}</p>
      <div className="flex gap-1">
        <input
          className={inputClass}
          value={name}
          placeholder={t("versions.placeholder")}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className={primaryButtonClass}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await saveVersion(
              name ||
                t("versions.defaultName", { n: project.versions.length + 1 }),
            );
            setName("");
            setBusy(false);
          }}
        >
          {t("versions.save")}
        </button>
      </div>
      {project.versions.length === 0 && (
        <p className="text-xs">{t("versions.none")}</p>
      )}
      <ul className="flex flex-col gap-1">
        {[...project.versions].reverse().map((v) => {
          const count = Object.values(v.state).reduce(
            (s, f) => s + (f.pieces?.pieces.length ?? 0),
            0,
          );
          return (
            <li
              key={v.id}
              className="border border-gray-300 dark:border-gray-700 rounded p-1 text-xs flex flex-col gap-1"
            >
              <span className="font-bold">{v.name}</span>
              <span>
                {new Date(v.createdAt).toLocaleString()} ·{" "}
                {t("versions.pieces", { count })}
              </span>
              <span className="flex gap-1 flex-wrap">
                {confirm === v.id ? (
                  <>
                    <button
                      className={`${buttonClass} !border-red-600`}
                      onClick={() => restoreVersion(v.id)}
                    >
                      {t("versions.confirmRestore")}
                    </button>
                    <button
                      className={buttonClass}
                      onClick={() => setConfirm(null)}
                    >
                      {t("cancel")}
                    </button>
                  </>
                ) : (
                  <button
                    className={buttonClass}
                    onClick={() => setConfirm(v.id)}
                  >
                    {t("versions.restore")}
                  </button>
                )}
                <button
                  className={buttonClass}
                  onClick={() => {
                    const cur = project.versions[project.versions.length - 1];
                    setCompare({
                      a: v.id,
                      b:
                        cur.id === v.id
                          ? project.versions[project.versions.length - 2]?.id ??
                            v.id
                          : cur.id,
                    });
                  }}
                >
                  {t("versions.compare")}
                </button>
                <button
                  className={buttonClass}
                  onClick={() => deleteVersion(v.id)}
                >
                  {t("delete")}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {compare && project.versions.length > 1 && (
        <section className="text-xs flex flex-col gap-1 border border-gray-300 rounded p-1">
          <div className="flex gap-1">
            {(["a", "b"] as const).map((k) => (
              <select
                key={k}
                className={inputClass}
                value={compare[k]}
                onChange={(e) =>
                  setCompare({ ...compare, [k]: e.target.value })
                }
              >
                {project.versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            ))}
          </div>
          {diff && (
            <>
              {diff.added.length + diff.removed.length + diff.changed.length ===
                0 && <p>{t("versions.same")}</p>}
              {diff.added.map((n) => (
                <p key={"a" + n}>+ {n}</p>
              ))}
              {diff.removed.map((n) => (
                <p key={"r" + n}>− {n}</p>
              ))}
              {diff.changed.map((c) => (
                <p key={"c" + c.name}>
                  ~ {c.name}:{" "}
                  {c.what
                    .map((w) => t(`versions.what.${w.replace("/", "")}`))
                    .join(", ")}
                </p>
              ))}
            </>
          )}
          <button className={buttonClass} onClick={() => setCompare(null)}>
            {t("versions.closeCompare")}
          </button>
        </section>
      )}
    </>
  );
}
