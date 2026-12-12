"use client";

/**
 * Side-menu panel for the open project (PRJ-01, PRJ-05, TRK-02..05, AFT-01,
 * AFT-03/04, AFT-06): overview, session summary, bundles, notes, versions,
 * labels and warnings, instructions. Local only.
 */
import { useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useProject } from "@/_hooks/use-project";
import { Piece } from "@/_lib/pieces";
import { Link } from "../../../navigation";
import { sessionSummary } from "@/_lib/projects/summary";
import { parseTagInput } from "@/_lib/projects/model";
import { materialName, pieceTitle, usePiecesT } from "../pieces/piece-text";
import {
  Field,
  buttonClass,
  inputClass,
  primaryButtonClass,
  useProjectsT,
} from "./ui";
import BundlesTab from "./tab-bundles";
import NotesTab from "./tab-notes";
import VersionsTab from "./tab-versions";
import LabelsTab from "./tab-labels";
import InstructionsTab from "./tab-instructions";

type Tab =
  | "overview"
  | "session"
  | "bundles"
  | "notes"
  | "versions"
  | "labels"
  | "instructions";
const TABS: Tab[] = [
  "overview",
  "session",
  "bundles",
  "notes",
  "versions",
  "labels",
  "instructions",
];

export default function ProjectPanel() {
  const t = useProjectsT();
  const { project } = useProject();
  const [tab, setTab] = useState<Tab>("overview");
  return (
    <menu className="flex flex-col gap-2 p-2 w-80 max-h-[calc(100vh-4rem)] overflow-y-auto items-stretch bg-white dark:bg-black border-b border-r border-gray-200 dark:border-gray-700 text-sm">
      <h2 className="font-bold">{project ? project.name : t("title")}</h2>
      <div className="flex flex-wrap gap-x-1 border-b border-gray-300 dark:border-gray-700">
        {TABS.map((x) => (
          <button
            key={x}
            type="button"
            className={`px-1.5 py-1 text-sm ${tab === x ? "border-b-2 border-purple-600 font-bold" : ""}`}
            onClick={() => setTab(x)}
          >
            {t(`tab.${x}`)}
          </button>
        ))}
      </div>
      {tab === "overview" && <Overview />}
      {tab === "session" && <Session />}
      {tab === "bundles" && <BundlesTab />}
      {tab === "notes" && <NotesTab />}
      {tab === "versions" && <VersionsTab />}
      {tab === "labels" && <LabelsTab />}
      {tab === "instructions" && <InstructionsTab />}
    </menu>
  );
}

export function NeedsProject() {
  const t = useProjectsT();
  const { createFromCurrentFile } = useProject();
  return (
    <div className="flex flex-col gap-1">
      <p>{t("noProject")}</p>
      <button className={primaryButtonClass} onClick={createFromCurrentFile}>
        {t("saveAsProject")}
      </button>
    </div>
  );
}

function Overview() {
  const t = useProjectsT();
  const { project, update, openFile, startRecut } = useProject();
  const pieces = usePieces();
  const [sizes, setSizes] = useState<string | null>(null);
  if (!project) {
    return (
      <>
        <NeedsProject />
        <Link href="/projects" className={`${buttonClass} text-center`}>
          {t("allProjects")}
        </Link>
      </>
    );
  }
  const recuts = project.recuts.length;
  const selected = pieces.selected;
  return (
    <>
      <Link href="/projects" className={`${buttonClass} text-center`}>
        {t("allProjects")}
      </Link>
      <Field label={t("name")}>
        <input
          className={inputClass}
          value={project.name}
          onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
        />
      </Field>
      <Field label={t("sizes")}>
        <input
          className={inputClass}
          value={sizes ?? project.sizes.join(", ")}
          onChange={(e) => {
            setSizes(e.target.value);
            update((p) => ({ ...p, sizes: parseTagInput(e.target.value) }));
          }}
          onBlur={() => setSizes(null)}
        />
      </Field>
      {project.files.length > 1 && (
        <Field label={t("patternFile")}>
          <select
            className={inputClass}
            value={project.activeFileId ?? ""}
            onChange={(e) => openFile(e.target.value)}
          >
            {project.files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <p className="text-xs text-gray-600 dark:text-gray-300">
        {t("autosaved")}
      </p>
      <h3 className="font-bold mt-1">{t("recut.panelTitle")}</h3>
      <p className="text-xs">{t("recut.panelHelp")}</p>
      <button
        className={buttonClass}
        disabled={!selected}
        onClick={() => selected && startRecut(selected)}
      >
        {t("recut.selected")}
      </button>
      <RecutBlockStart
        selected={selected}
        onStart={(piece, w, h) => startRecut(piece, { block: { w, h } })}
      />
      {recuts > 0 && (
        <p className="text-xs">{t("recut.logged", { count: recuts })}</p>
      )}
    </>
  );
}

function RecutBlockStart({
  selected,
  onStart,
}: {
  selected: Piece | null;
  onStart: (p: Piece, w: number, h: number) => void;
}) {
  const t = useProjectsT();
  const [w, setW] = useState("500");
  const [h, setH] = useState("300");
  return (
    <div className="flex flex-col gap-1 border border-gray-300 dark:border-gray-700 rounded p-1">
      <span className="text-xs font-medium">{t("recut.blockTitle")}</span>
      <div className="flex gap-1">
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
      <button
        className={buttonClass}
        disabled={!selected || !(Number(w) > 0) || !(Number(h) > 0)}
        onClick={() => selected && onStart(selected, Number(w), Number(h))}
      >
        {t("recut.selectedBlock")}
      </button>
    </div>
  );
}

function Session() {
  const t = useProjectsT();
  const pt = usePiecesT();
  const pieces = usePieces();
  const { project, sessionStart } = useProject();
  const [copied, setCopied] = useState(false);
  const summary = sessionSummary(
    pieces.pieces,
    project?.notes ?? [],
    sessionStart,
    (p) => pieceTitle(pt, p),
  );
  const text = () => {
    const lines: string[] = [];
    lines.push(
      `${project?.name ?? t("title")} - ${t("session.cutOf", { cut: summary.cut, total: summary.total })}`,
    );
    for (const m of summary.materials) {
      const name = materialName(pt, m);
      lines.push("", `${name}: ${m.cut}/${m.total}`);
      for (const l of m.cutThisSession)
        lines.push(`  [x] ${l.title} x${l.cut}`);
      for (const l of m.remaining) lines.push(`  [ ] ${l.title} x${l.left}`);
    }
    if (summary.notes.length) {
      lines.push("", t("session.notes"));
      for (const n of summary.notes) lines.push(`- ${n.text}`);
    }
    return lines.join("\n");
  };
  return (
    <>
      <p className="font-medium">
        {t("session.cutOf", { cut: summary.cut, total: summary.total })}
        {" · "}
        {t("session.thisSession", { count: summary.cutThisSession })}
      </p>
      {summary.total === 0 && <p>{t("session.empty")}</p>}
      {summary.materials.map((m) => (
        <section
          key={m.key}
          className="border border-gray-300 dark:border-gray-700 rounded p-1"
        >
          <h3 className="font-bold">
            {materialName(pt, m)} {m.cut}/{m.total}
          </h3>
          {m.cutThisSession.length > 0 && (
            <>
              <p className="text-xs font-medium">{t("session.cutNow")}</p>
              <ul className="text-xs list-disc ml-4">
                {m.cutThisSession.map((l) => (
                  <li key={l.pieceId}>
                    {l.title} ×{l.cut}
                  </li>
                ))}
              </ul>
            </>
          )}
          {m.remaining.length > 0 ? (
            <>
              <p className="text-xs font-medium">{t("session.left")}</p>
              <ul className="text-xs list-disc ml-4">
                {m.remaining.map((l) => (
                  <li key={l.pieceId}>
                    <button
                      className="underline"
                      onClick={() => pieces.select(l.pieceId)}
                    >
                      {l.title}
                    </button>{" "}
                    ×{l.left}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-xs">{t("session.materialDone")}</p>
          )}
        </section>
      ))}
      {summary.notes.length > 0 && (
        <section>
          <h3 className="font-bold">{t("session.notes")}</h3>
          <ul className="text-xs list-disc ml-4">
            {summary.notes.map((n) => (
              <li key={n.id}>{n.text}</li>
            ))}
          </ul>
        </section>
      )}
      <button
        className={buttonClass}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text());
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {}
        }}
      >
        {copied ? t("session.copied") : t("session.copy")}
      </button>
    </>
  );
}
