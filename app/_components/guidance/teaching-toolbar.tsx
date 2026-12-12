"use client";

import { useTranslations } from "next-intl";
import { Teaching } from "@/_hooks/use-teaching";
import {
  ANNOTATION_COLORS,
  AnnotationTool,
  THEME_COLOR,
} from "@/_lib/annotations";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";

/** Toolbar for teaching mode. Lives in the menu so it hides when idle. */
export default function TeachingToolbar({
  teaching,
  hasFile,
  themeColor,
}: {
  teaching: Teaching;
  hasFile: boolean;
  themeColor: string;
}) {
  const t = useTranslations("Teaching");
  if (!teaching.active) return null;
  const total = teaching.lesson.slides.length;
  const current = teaching.lesson.current;
  const tools: [AnnotationTool, string][] = [
    [AnnotationTool.None, t("move")],
    [AnnotationTool.Pen, t("pen")],
    [AnnotationTool.Highlighter, t("highlighter")],
  ];

  return (
    <div
      role="toolbar"
      aria-label={t("toolbar")}
      className="pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-2 z-[70] flex flex-wrap items-center justify-center gap-2 p-2 max-w-[95vw] rounded-lg border-2 border-black dark:border-white bg-white dark:bg-black text-black dark:text-white text-sm"
    >
      <div className="flex gap-1">
        {tools.map(([tool, label]) => (
          <Button
            key={tool}
            style={
              teaching.tool === tool ? ButtonStyle.FILLED : ButtonStyle.OUTLINE
            }
            onClick={() => teaching.setTool(tool)}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="flex gap-1 items-center" role="group" aria-label={t("color")}>
        {ANNOTATION_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c === THEME_COLOR ? t("colorTheme") : t(`colors.${c}` as any)}
            aria-pressed={teaching.color === c}
            onClick={() => teaching.setColor(c)}
            className={`w-6 h-6 rounded-full border-2 ${teaching.color === c ? "border-purple-600 ring-2 ring-purple-600" : "border-gray-500"}`}
            style={{ background: c === THEME_COLOR ? themeColor : c }}
          />
        ))}
      </div>
      <label className="flex items-center gap-1">
        <input
          type="checkbox"
          checked={teaching.spotlight}
          onChange={(e) => teaching.setSpotlight(e.target.checked)}
        />
        {t("spotlight")}
      </label>
      {teaching.spotlight && (
        <input
          type="range"
          aria-label={t("spotlightSize")}
          min={40}
          max={400}
          value={teaching.spotlightRadius}
          onChange={(e) => teaching.setSpotlightRadius(Number(e.target.value))}
        />
      )}
      <div className="flex gap-1 items-center">
        <Button onClick={() => teaching.goTo(current - 1)}>
          <span aria-label={t("previousSlide")}>‹</span>
        </Button>
        <span aria-live="polite">
          {t("slide", { current: current + 1, total })}
        </span>
        <Button onClick={() => teaching.goTo(current + 1)}>
          <span aria-label={t("nextSlide")}>›</span>
        </Button>
        <Button onClick={teaching.addSlide}>{t("addSlide")}</Button>
        {total > 1 && (
          <Button onClick={teaching.deleteSlide}>{t("deleteSlide")}</Button>
        )}
      </div>
      <div className="flex gap-1 items-center">
        <Button onClick={teaching.undo}>{t("undo")}</Button>
        <Button onClick={teaching.clear}>{t("clear")}</Button>
        {hasFile ? (
          <>
            <Button style={ButtonStyle.FILLED} onClick={teaching.save}>
              {t("saveLesson")}
            </Button>
            {teaching.hasSaved && teaching.dirty && (
              <Button onClick={teaching.revert}>{t("revert")}</Button>
            )}
            <span className="text-xs">
              {teaching.dirty ? t("unsaved") : t("saved")}
            </span>
          </>
        ) : (
          <span className="text-xs">{t("noFile")}</span>
        )}
      </div>
    </div>
  );
}
