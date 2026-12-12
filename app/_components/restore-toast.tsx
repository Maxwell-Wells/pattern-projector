import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { IconButton } from "@/_components/buttons/icon-button";
import CloseIcon from "@/_icons/close-icon";
import { RestoreSummary } from "@/_lib/workspace";

const AUTO_DISMISS_MS = 10000;

/**
 * Small, non-modal notice shown in a corner after a file's previous session
 * was restored. It never blocks the projection and dismisses itself.
 */
export default function RestoreToast({
  summary,
  fileName,
  onDismiss,
}: {
  summary: RestoreSummary | null;
  fileName: string;
  onDismiss: () => void;
}) {
  const t = useTranslations("RestoreToast");

  useEffect(() => {
    if (!summary) return;
    const timeout = setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timeout);
  }, [summary, onDismiss]);

  if (!summary) {
    return null;
  }

  const details = [
    summary.moved ? t("position") : null,
    summary.lineCount > 0 ? t("lines", { count: summary.lineCount }) : null,
    Number(summary.patternScale) !== 1
      ? t("scale", { scale: Number(summary.patternScale).toFixed(2) })
      : null,
    summary.undoSteps > 0 ? t("undoSteps", { count: summary.undoSteps }) : null,
  ].filter((d) => d !== null);

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute bottom-4 left-4 z-[60] flex items-start gap-2 max-w-sm rounded border border-gray-400 dark:border-gray-600 bg-white dark:bg-black dark:text-white text-sm shadow p-2 pl-3"
    >
      <div className="flex flex-col">
        <span className="font-medium">{t("title")}</span>
        <span className="text-gray-600 dark:text-gray-400 break-all">
          {fileName}
        </span>
        {details.length > 0 && <span>{details.join(" · ")}</span>}
        <span className="text-gray-600 dark:text-gray-400">
          {t("undoHint")}
        </span>
      </div>
      <IconButton className="!p-1" onClick={onDismiss}>
        <CloseIcon ariaLabel={t("dismiss")} />
      </IconButton>
    </div>
  );
}
