"use client";

import { ReactNode, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { getBlob } from "@/_lib/projects/db";

export type ProjectsT = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** Translator for the "Projects" namespace with dynamic keys allowed. */
export function useProjectsT(): ProjectsT {
  return useTranslations("Projects") as unknown as ProjectsT;
}

export const inputClass =
  "p-1.5 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-md focus:ring-2 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white w-full";
export const buttonClass =
  "px-2 py-1 text-sm rounded-md border border-gray-400 dark:border-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40";
export const primaryButtonClass =
  "px-2 py-1 text-sm rounded-md border border-purple-600 bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-40";

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-xs font-medium text-gray-600 dark:text-gray-300 w-full">
      {label}
      {children}
    </label>
  );
}

/** Object URL of a stored blob; revoked on unmount. */
export function useBlobUrl(blobId: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked: string | null = null;
    let cancelled = false;
    setUrl(null);
    if (!blobId) return;
    getBlob(blobId).then((b) => {
      if (!b || cancelled) return;
      revoked = URL.createObjectURL(b);
      setUrl(revoked);
    });
    return () => {
      cancelled = true;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [blobId]);
  return url;
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
