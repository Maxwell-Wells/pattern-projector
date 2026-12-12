"use client";

/**
 * Side-menu panel for the niche modes: switch modes on or off and use their
 * tools. Leather (NICHE-01), fabric outline capture (FAB-03), quilting
 * (NICHE-02), cosplay/foam (NICHE-03) and costume shop (NICHE-04).
 */
import { useNiche } from "@/_hooks/use-niche";
import { MODE_IDS } from "@/_lib/niche";
import { useNicheT } from "./niche-text";
import { Check, buttonClass, helpClass } from "./ui";
import { LeatherSection, OutlineSection } from "./leather-section";
import { QuiltingSection } from "./quilting-section";
import { FoamSection } from "./foam-section";
import { CostumeSection } from "./costume-section";

export default function ModesPanel() {
  const t = useNicheT();
  const niche = useNiche();
  const m = niche.settings.modes;
  return (
    <menu className="flex flex-col gap-2 p-2 w-80 max-h-[calc(100vh-4rem)] overflow-y-auto items-stretch bg-white dark:bg-black border-b border-r border-gray-200 dark:border-gray-700 text-sm">
      <h2 className="font-bold">{t("title")}</h2>
      <p className={helpClass}>{t("intro")}</p>
      <div className="flex flex-col gap-1">
        {MODE_IDS.map((id) => (
          <div key={id}>
            <Check
              label={t(`mode.${id}`)}
              checked={m[id]}
              onChange={(v) => niche.setModeEnabled(id, v)}
            />
            <p className={`${helpClass} ml-6`}>{t(`mode.${id}Help`)}</p>
          </div>
        ))}
      </div>
      {niche.tool !== "none" && (
        <div className="flex flex-col gap-1 p-2 rounded-md border border-purple-600">
          <p className="text-xs font-bold">{t(`toolHelp.${niche.tool}`)}</p>
          <div className="flex gap-1">
            {(niche.tool === "hide" || niche.tool === "zone") && (
              <button
                type="button"
                className={buttonClass}
                disabled={niche.draft.length < 3}
                onClick={niche.closeDraft}
              >
                {t("finish")}
              </button>
            )}
            <button
              type="button"
              className={buttonClass}
              disabled={niche.draft.length === 0}
              onClick={() => niche.setDraft((d) => d.slice(0, -1))}
            >
              {t("undoPoint")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => niche.setTool("none")}
            >
              {t("cancel")}
            </button>
          </div>
        </div>
      )}
      {(m.leather || m.outline) && <OutlineSection />}
      {m.leather && <LeatherSection />}
      {m.quilting && <QuiltingSection />}
      {m.foam && <FoamSection />}
      {m.costume && <CostumeSection />}
    </menu>
  );
}
