"use client";

import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useMessages, useTranslations } from "next-intl";
import {
  GLOSSARY_TERM_IDS,
  GlossaryEntry,
  GlossaryTermId,
  parseAliases,
  searchGlossary,
} from "@/_lib/glossary";
import GlossaryDiagram, { hasDiagram } from "./glossary-diagrams";

/** All glossary entries in the current language, in glossary order. */
export function useGlossaryEntries(): GlossaryEntry[] {
  const messages = useMessages() as any;
  return useMemo(() => {
    const terms = messages?.Glossary?.terms ?? {};
    return GLOSSARY_TERM_IDS.filter((id) => terms[id]).map((id) => ({
      id,
      term: terms[id].term as string,
      definition: terms[id].definition as string,
      aliases: parseAliases(terms[id].aliases),
    }));
  }, [messages]);
}

/**
 * Rich-text tag handlers for every glossary term, so messages can say
 * `<ease>ease</ease>` and get a tappable word.
 */
export function useTermTags(onOpen: (id: GlossaryTermId) => void) {
  return useMemo(() => {
    const tags: Record<string, (chunks: ReactNode) => ReactNode> = {};
    for (const id of GLOSSARY_TERM_IDS) {
      tags[id] = (chunks) => (
        <button
          type="button"
          onClick={() => onOpen(id)}
          className="underline decoration-dotted underline-offset-2 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900 rounded-sm"
        >
          {chunks}
        </button>
      );
    }
    return tags;
  }, [onOpen]);
}

export function GlossaryEntryCard({
  entry,
  className = "",
}: {
  entry: GlossaryEntry;
  className?: string;
}) {
  const t = useTranslations("Glossary");
  return (
    <div
      id={`term-${entry.id}`}
      className={`flex gap-3 items-start ${className}`}
      data-testid={`glossary-term-${entry.id}`}
    >
      <div className="flex-1 min-w-0">
        <h3 className="font-semibold">{entry.term}</h3>
        <p className="text-sm">{entry.definition}</p>
        {entry.aliases.length > 0 && (
          <p className="text-xs text-gray-600 dark:text-gray-400">
            {t("alsoCalled", { aliases: entry.aliases.join(", ") })}
          </p>
        )}
      </div>
      {hasDiagram(entry.id) && (
        <div className="w-28 shrink-0">
          <GlossaryDiagram
            id={entry.id}
            label={t("diagram", { term: entry.term })}
            className="w-full h-auto text-black dark:text-white"
          />
        </div>
      )}
    </div>
  );
}

/** Searchable list of every term. `focusId` scrolls to and shows one term. */
export default function GlossaryPanel({
  focusId,
  compact = false,
}: {
  focusId?: GlossaryTermId | null;
  compact?: boolean;
}) {
  const t = useTranslations("Glossary");
  const entries = useGlossaryEntries();
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchGlossary(entries, query), [entries, query]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusId) return;
    setQuery("");
    const el = document.getElementById(`term-${focusId}`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [focusId]);

  return (
    <div className="flex flex-col gap-2 not-prose">
      <input
        type="search"
        aria-label={t("search")}
        placeholder={t("searchPlaceholder")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full rounded border-2 border-black dark:border-white bg-white dark:bg-black px-2 py-1 text-sm"
      />
      <p className="text-xs text-gray-600 dark:text-gray-400" aria-live="polite">
        {t("count", { count: results.length })}
      </p>
      <div
        ref={listRef}
        className={`flex flex-col gap-3 ${compact ? "" : ""}`}
      >
        {results.length === 0 ? (
          <p className="text-sm">{t("noResults", { query })}</p>
        ) : (
          results.map((entry) => (
            <GlossaryEntryCard
              key={entry.id}
              entry={entry}
              className={`border-b border-gray-300 dark:border-gray-700 pb-3 ${focusId === entry.id ? "bg-purple-100 dark:bg-purple-950 rounded p-1" : ""}`}
            />
          ))
        )}
      </div>
    </div>
  );
}
