import { useTranslations } from "next-intl";
import { ChangeEvent, useRef, useState } from "react";
import Modal from "@/_components/modal/modal";
import { ModalTitle } from "@/_components/modal/modal-title";
import { ModalText } from "@/_components/modal/modal-text";
import { ModalActions } from "@/_components/modal/modal-actions";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import {
  CalibrationProfile,
  isProfileVerified,
} from "@/_lib/calibration-profiles";
import { getThicknessCorrection } from "@/_lib/calibration-corrections";
import { CalibrationTools } from "@/_hooks/use-calibration-tools";

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function VerificationStatus({
  profile,
}: {
  profile: CalibrationProfile;
}) {
  const t = useTranslations("Profiles");
  if (profile.lastVerifiedAt === null) {
    return <span className="text-amber-700">{t("neverVerified")}</span>;
  }
  const verified = isProfileVerified(profile);
  return (
    <span className={verified ? "text-green-700" : "text-amber-700"}>
      {verified ? "✓ " : "⚠ "}
      {t("lastVerified", { date: formatDate(profile.lastVerifiedAt) })}
      {!verified && ` (${t("changedSinceVerified")})`}
    </span>
  );
}

function thicknessFactor(p: CalibrationProfile): number {
  // The factor does not depend on the centre point.
  return getThicknessCorrection(p.thickness, { x: 0, y: 0 }).factor;
}

export default function ProfilesModal({ tools }: { tools: CalibrationTools }) {
  const t = useTranslations("Profiles");
  const c = useTranslations("CalibrationTools");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { store } = tools;

  if (!store) {
    return null;
  }

  function startRename(p: CalibrationProfile) {
    setRenaming(p.id);
    setNameInput(p.name);
  }

  function commitRename() {
    if (renaming) {
      tools.renameProfile(renaming, nameInput);
    }
    setRenaming(null);
  }

  function handleExport() {
    const json = tools.exportJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "calibration-profiles.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const result = tools.importJson(await file.text());
    if (!result) return;
    if (result.error === "invalidFile") {
      setMessage(t("importInvalid"));
    } else if (result.error === "noProfiles") {
      setMessage(t("importNone"));
    } else {
      setMessage(
        t("imported", { count: result.importedIds.length }) +
          (result.skipped
            ? " " + t("importSkipped", { count: result.skipped })
            : ""),
      );
    }
  }

  return (
    <Modal open={true}>
      <ModalTitle>{t("title")}</ModalTitle>
      <ModalText>{t("description")}</ModalText>
      <ul className="px-4 flex flex-col gap-2 text-sm text-gray-900">
        {store.profiles.map((p) => {
          const isActive = p.id === store.activeId;
          const factor = thicknessFactor(p);
          return (
            <li
              key={p.id}
              data-test-id="profile-row"
              className={`rounded border p-2 ${isActive ? "border-purple-600 border-2" : "border-gray-300"}`}
            >
              <div className="flex items-center gap-2 justify-between">
                {renaming === p.id ? (
                  <input
                    autoFocus
                    aria-label={t("rename")}
                    className="flex-1 p-1 border border-gray-300 rounded"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename();
                      if (e.key === "Escape") setRenaming(null);
                      e.stopPropagation();
                    }}
                  />
                ) : (
                  <span className="font-semibold">{p.name}</span>
                )}
                {isActive ? (
                  <span className="text-purple-700 font-semibold">
                    {t("active")}
                  </span>
                ) : (
                  <Button
                    style={ButtonStyle.FILLED}
                    className="!py-1 !px-2"
                    onClick={() => {
                      tools.switchProfile(p.id);
                    }}
                  >
                    {t("switch")}
                  </Button>
                )}
              </div>
              <div className="text-gray-600 mt-1">
                {t("size", {
                  width: p.width,
                  height: p.height,
                  unit: p.unitOfMeasure.toLowerCase(),
                })}
                {factor !== 1 &&
                  ` · ${t("thicknessOn", { factor: factor.toFixed(4) })}`}
                {p.referenceMarks.length > 0 &&
                  ` · ${t("marks", { count: p.referenceMarks.length })}`}
              </div>
              <div className="mt-1">
                <VerificationStatus profile={p} />
              </div>
              {confirmDelete === p.id ? (
                <div className="flex gap-2 items-center mt-2">
                  <span>{t("deleteConfirm", { name: p.name })}</span>
                  <Button
                    className="!py-1 !px-2"
                    onClick={() => {
                      tools.deleteProfile(p.id);
                      setConfirmDelete(null);
                    }}
                  >
                    {t("delete")}
                  </Button>
                  <Button
                    className="!py-1 !px-2"
                    onClick={() => setConfirmDelete(null)}
                  >
                    {c("cancel")}
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2 mt-2">
                  <Button
                    className="!py-1 !px-2"
                    onClick={() => startRename(p)}
                  >
                    {t("rename")}
                  </Button>
                  <Button
                    className="!py-1 !px-2"
                    onClick={() =>
                      tools.duplicateProfile(p.id, t("copySuffix"))
                    }
                  >
                    {t("duplicate")}
                  </Button>
                  {store.profiles.length > 1 && (
                    <Button
                      className="!py-1 !px-2"
                      onClick={() => setConfirmDelete(p.id)}
                    >
                      {t("delete")}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="px-4 py-3 flex flex-wrap gap-2">
        <Button onClick={() => tools.addProfile(t("newProfileName"))}>
          {t("newProfile")}
        </Button>
        <Button onClick={handleExport}>{t("export")}</Button>
        <Button onClick={() => fileRef.current?.click()}>{t("import")}</Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={handleImport}
        />
      </div>
      {message && (
        <p className="px-4 pb-3 text-sm text-purple-700" role="status">
          {message}
        </p>
      )}
      <ModalActions>
        <Button onClick={tools.close}>{c("close")}</Button>
      </ModalActions>
    </Modal>
  );
}
