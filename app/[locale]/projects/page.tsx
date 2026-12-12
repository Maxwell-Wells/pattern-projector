"use client";

import {
  ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import PatternProjectorIcon from "@/_icons/pattern-projector-icon";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import ProjectCard from "@/_components/projects/project-card";
import RecutDialog from "@/_components/projects/recut-dialog";
import {
  buttonClass,
  download,
  inputClass,
  primaryButtonClass,
  useProjectsT,
} from "@/_components/projects/ui";
import {
  PROJECT_CHANGED_EVENT,
  createProject,
  exportProject,
  importProject,
  listProjects,
  removeProject,
  saveProject,
} from "@/_lib/projects/actions";
import { Project, libraryTags, searchProjects } from "@/_lib/projects/model";
import isValidFile from "@/_lib/is-valid-file";

export default function ProjectsPage() {
  const t = useProjectsT();
  const h = useTranslations("HomePage");
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recut, setRecut] = useState<Project | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    try {
      setProjects(await listProjects());
    } catch (e) {
      console.error(e);
      setError(t("storageError"));
      setProjects([]);
    }
  }, [t]);
  useEffect(() => {
    reload();
    window.addEventListener(PROJECT_CHANGED_EVENT, reload);
    return () => window.removeEventListener(PROJECT_CHANGED_EVENT, reload);
  }, [reload]);

  const shown = useMemo(
    () => searchProjects(projects ?? [], { text, tags }),
    [projects, text, tags],
  );
  const allTags = useMemo(() => libraryTags(projects ?? []), [projects]);

  async function onCreate(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter((f) =>
      isValidFile(f),
    );
    e.target.value = "";
    if (files.length === 0) {
      setError(t("noValidFile"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createProject(name, files);
      setName("");
    } catch (err) {
      console.error(err);
      setError(t("storageError"));
    }
    setBusy(false);
  }

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      const r = await importProject(await f.text());
      if (!r.ok) setError(t("importFailed"));
    } catch (err) {
      console.error(err);
      setError(t("importFailed"));
    }
    setBusy(false);
  }

  return (
    <main className="p-4 bg-white text-black !overflow-y-scroll h-full overflow-x-hidden">
      <nav className="flex items-center justify-between">
        <a href="./" aria-label={h("welcome.title")}>
          <PatternProjectorIcon ariaLabel="" />
        </a>
        <Button href="/calibrate" style={ButtonStyle.FILLED} className="py-3.5">
          {h("calibrate")}
        </Button>
      </nav>
      <div className="max-w-5xl m-auto flex flex-col gap-3 mt-4">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-gray-700">{t("localOnly")}</p>

        <section className="flex flex-wrap gap-2 items-end border border-gray-300 rounded-lg p-2">
          <label className="flex flex-col text-xs font-medium text-gray-600 grow max-w-xs">
            {t("newName")}
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("newNamePlaceholder")}
            />
          </label>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="application/pdf,image/svg+xml,.pdf,.svg"
            className="hidden"
            onChange={onCreate}
          />
          <button
            className={primaryButtonClass}
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            {t("create")}
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={onImport}
          />
          <button
            className={buttonClass}
            disabled={busy}
            onClick={() => importRef.current?.click()}
          >
            {t("import")}
          </button>
          {busy && <span className="text-sm">{t("working")}</span>}
        </section>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}

        <section className="flex flex-col gap-1">
          <input
            className={inputClass}
            type="search"
            placeholder={t("search")}
            aria-label={t("search")}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {allTags.length > 0 && (
            <p className="flex flex-wrap gap-1">
              {allTags.map((tag) => {
                const on = tags.some(
                  (x) => x.toLowerCase() === tag.toLowerCase(),
                );
                return (
                  <button
                    key={tag}
                    className={`text-xs px-2 py-0.5 rounded-full border ${on ? "bg-purple-600 text-white border-purple-600" : "border-gray-400 hover:bg-gray-100"}`}
                    onClick={() =>
                      setTags(
                        on
                          ? tags.filter(
                              (x) => x.toLowerCase() !== tag.toLowerCase(),
                            )
                          : [...tags, tag],
                      )
                    }
                  >
                    {tag}
                  </button>
                );
              })}
            </p>
          )}
        </section>

        {projects === null ? (
          <p>{t("loading")}</p>
        ) : shown.length === 0 ? (
          <p className="text-gray-600">
            {projects.length === 0 ? t("empty") : t("noMatches")}
          </p>
        ) : (
          <ul className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((p) => (
              <ProjectCard
                key={p.id}
                project={p}
                onSave={(np) => saveProject(np)}
                onDelete={(dp) => removeProject(dp)}
                onExport={async (ep) =>
                  download(
                    await exportProject(ep),
                    `${ep.name.replace(/[^\w.-]+/g, "_")}.project.json`,
                  )
                }
                onTag={(tag) =>
                  setTags((cur) => (cur.includes(tag) ? cur : [...cur, tag]))
                }
                onRecut={setRecut}
              />
            ))}
          </ul>
        )}
      </div>
      {recut && <RecutDialog project={recut} onClose={() => setRecut(null)} />}
    </main>
  );
}
