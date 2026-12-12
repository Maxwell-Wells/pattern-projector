"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

/**
 * Click-to-load YouTube embed. Nothing is requested from YouTube until the
 * user presses play, so the page makes no third-party requests on load.
 */
export default function VideoEmbed({
  src,
  watchUrl,
  className = "",
}: {
  src: string;
  watchUrl: string;
  className?: string;
}) {
  const t = useTranslations("VideoEmbed");
  const [loaded, setLoaded] = useState(false);
  const embedSrc = src
    .replace("https://www.youtube.com/", "https://www.youtube-nocookie.com/")
    .replace(/&amp;/g, "&");

  if (loaded) {
    return (
      <div className={`aspect-w-16 aspect-h-9 ${className}`}>
        <iframe
          src={`${embedSrc}${embedSrc.includes("?") ? "&" : "?"}autoplay=1`}
          title={t("title")}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        ></iframe>
      </div>
    );
  }

  return (
    <div className={`aspect-w-16 aspect-h-9 ${className}`}>
      <div className="flex flex-col items-center justify-center gap-2 rounded-lg bg-gray-100 dark:bg-gray-800 p-4 text-center">
        <button
          type="button"
          onClick={() => setLoaded(true)}
          className="rounded-full bg-purple-700 px-5 py-2 font-semibold text-white hover:bg-purple-800 focus:outline-none focus:ring-4 focus:ring-purple-300"
        >
          {t("play")}
        </button>
        <p className="m-0 text-sm text-gray-600 dark:text-gray-300">
          {t("notice")}{" "}
          <a href={watchUrl} target="_blank" rel="noopener noreferrer">
            {t("openOnYouTube")}
          </a>
        </p>
      </div>
    </div>
  );
}
