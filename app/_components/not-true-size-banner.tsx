import { useTranslations } from "next-intl";

/**
 * A large, high-contrast band across the top of the projection while the
 * view is magnified or zoomed out (B5). The small status text is easy to miss
 * when you are looking at the fabric, and anything cut now is the wrong size.
 */
export default function NotTrueSizeBanner({
  magnifying,
  zoomedOut,
}: {
  magnifying: boolean;
  zoomedOut: boolean;
}) {
  const t = useTranslations("NotTrueSize");
  if (!magnifying && !zoomedOut) return null;
  return (
    <div
      role="status"
      aria-live="assertive"
      data-testid="not-true-size-banner"
      className="pointer-events-none fixed inset-x-0 top-20 z-[55] flex justify-center px-4"
    >
      <p className="rounded-lg border-4 border-red-600 bg-yellow-300 px-6 py-3 text-center text-3xl lg:text-5xl font-extrabold uppercase tracking-wide text-black shadow-xl">
        {magnifying ? t("magnifying") : t("zoomedOut")}
      </p>
    </div>
  );
}
