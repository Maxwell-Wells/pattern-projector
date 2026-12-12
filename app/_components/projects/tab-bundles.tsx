"use client";

import { useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useProject } from "@/_hooks/use-project";
import { newId } from "@/_lib/pieces";
import {
  addToBundle,
  bundleEntries,
  bundleProgress,
  checklistText,
  itemKey,
  moveBundle,
  removeFromBundle,
  suggestBundles,
  toggleChecked,
  unassignedItems,
} from "@/_lib/projects/bundles";
import { materialName, pieceTitle, usePiecesT } from "../pieces/piece-text";
import { NeedsProject } from "./project-panel";
import {
  buttonClass,
  inputClass,
  primaryButtonClass,
  useProjectsT,
} from "./ui";

/** TRK-04: bundles by garment unit or construction step, with a checklist. */
export default function BundlesTab() {
  const t = useProjectsT();
  const pt = usePiecesT();
  const { project, update } = useProject();
  const { pieces } = usePieces();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"unit" | "step">("unit");
  const [copied, setCopied] = useState(false);
  if (!project) return <NeedsProject />;
  const list = pieces.filter((p) => !p.recutOf);
  const free = unassignedItems(project.bundles, list);
  const label = (key: string) => {
    const [pid, cid] = key.split(":");
    const p = list.find((x) => x.id === pid);
    const c = p?.cuts.find((x) => x.id === cid);
    return p && c ? `${pieceTitle(pt, p)} (${materialName(pt, c)})` : key;
  };
  return (
    <>
      <p className="text-xs">{t("bundles.help")}</p>
      <div className="flex gap-1 flex-wrap">
        <button
          className={buttonClass}
          disabled={list.length === 0}
          onClick={() =>
            update((p) => {
              const suggested = suggestBundles(list).filter(
                (s) =>
                  !p.bundles.some(
                    (b) => b.name === s.name && b.kind === "unit",
                  ),
              );
              return { ...p, bundles: [...p.bundles, ...suggested] };
            })
          }
        >
          {t("bundles.suggest")}
        </button>
        <button
          className={buttonClass}
          disabled={project.bundles.length === 0}
          onClick={async () => {
            const text = checklistText(project.bundles, list, (m, c) =>
              materialName(pt, { material: m, customMaterial: c }),
            );
            try {
              await navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {}
          }}
        >
          {copied ? t("session.copied") : t("bundles.copy")}
        </button>
      </div>
      <div className="flex gap-1">
        <input
          className={inputClass}
          value={name}
          placeholder={t("bundles.newName")}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          className={`${inputClass} !w-24`}
          value={kind}
          onChange={(e) => setKind(e.target.value as "unit" | "step")}
        >
          <option value="unit">{t("bundles.unit")}</option>
          <option value="step">{t("bundles.step")}</option>
        </select>
        <button
          className={primaryButtonClass}
          disabled={!name.trim()}
          onClick={() => {
            update((p) => ({
              ...p,
              bundles: [
                ...p.bundles,
                { id: newId(), name: name.trim(), kind, items: [], done: {} },
              ],
            }));
            setName("");
          }}
        >
          +
        </button>
      </div>
      {project.bundles.map((b, i) => {
        const prog = bundleProgress(b, list);
        return (
          <section
            key={b.id}
            className="border border-gray-300 dark:border-gray-700 rounded p-1 flex flex-col gap-1"
          >
            <div className="flex items-center gap-1">
              <input
                className={`${inputClass} font-bold`}
                value={b.name}
                aria-label={t("bundles.name")}
                onChange={(e) =>
                  update((p) => ({
                    ...p,
                    bundles: p.bundles.map((x) =>
                      x.id === b.id ? { ...x, name: e.target.value } : x,
                    ),
                  }))
                }
              />
              <span className="text-xs whitespace-nowrap">
                {prog.bundled}/{prog.total}
              </span>
            </div>
            <p className="text-xs">
              {t(b.kind === "step" ? "bundles.stepN" : "bundles.unitN", {
                n: i + 1,
              })}{" "}
              ·{" "}
              {t("bundles.cutReady", {
                count: prog.cutReady,
                total: prog.total,
              })}
            </p>
            <ul className="flex flex-col gap-0.5">
              {bundleEntries(b, list).map((e) => (
                <li key={e.key} className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={e.checked}
                    disabled={!e.piece || (!e.complete && !e.checked)}
                    title={e.complete ? undefined : t("bundles.notCut")}
                    onChange={() =>
                      update((p) => ({
                        ...p,
                        bundles: toggleChecked(p.bundles, b.id, e.key),
                      }))
                    }
                  />
                  <span className={`grow ${e.checked ? "line-through" : ""}`}>
                    {e.piece && e.cut
                      ? `${pieceTitle(pt, e.piece)} ×${e.quantity} (${materialName(pt, e.cut)})`
                      : t("bundles.missing")}
                    {e.piece && !e.complete && ` — ${e.cutCount}/${e.quantity}`}
                  </span>
                  <button
                    className="px-1"
                    aria-label={t("bundles.remove")}
                    onClick={() =>
                      update((p) => ({
                        ...p,
                        bundles: removeFromBundle(p.bundles, b.id, e.key),
                      }))
                    }
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            {free.length > 0 && (
              <select
                className={inputClass}
                value=""
                aria-label={t("bundles.add")}
                onChange={(e) =>
                  e.target.value &&
                  update((p) => ({
                    ...p,
                    bundles: addToBundle(p.bundles, b.id, e.target.value),
                  }))
                }
              >
                <option value="">{t("bundles.add")}</option>
                {free.map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
            )}
            <div className="flex gap-1">
              <button
                className={buttonClass}
                disabled={i === 0}
                onClick={() =>
                  update((p) => ({
                    ...p,
                    bundles: moveBundle(p.bundles, b.id, -1),
                  }))
                }
              >
                ↑
              </button>
              <button
                className={buttonClass}
                disabled={i === project.bundles.length - 1}
                onClick={() =>
                  update((p) => ({
                    ...p,
                    bundles: moveBundle(p.bundles, b.id, 1),
                  }))
                }
              >
                ↓
              </button>
              <button
                className={buttonClass}
                onClick={() =>
                  update((p) => ({
                    ...p,
                    bundles: p.bundles.filter((x) => x.id !== b.id),
                  }))
                }
              >
                {t("delete")}
              </button>
            </div>
          </section>
        );
      })}
      {free.length > 0 && project.bundles.length > 0 && (
        <p className="text-xs">
          {t("bundles.unassigned", { count: free.length })}
        </p>
      )}
    </>
  );
}
void itemKey;
