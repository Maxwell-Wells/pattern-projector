import { useTranslations } from "next-intl";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import { testSquareLabel } from "@/_lib/calibration-patterns";
import DockedCard from "./docked-card";

/**
 * Asks the user to measure the projected test square. Shown after switching
 * profiles (never assume a stored calibration still matches the table), and on
 * demand.
 */
export default function VerifyPanel({
  profileName,
  reason,
  unitOfMeasure,
  thicknessActive,
  onYes,
  onNo,
  onLater,
}: {
  profileName: string;
  reason: "switch" | "manual";
  unitOfMeasure: string;
  thicknessActive: boolean;
  onYes: () => void;
  onNo: () => void;
  onLater: () => void;
}) {
  const t = useTranslations("VerifyPrompt");
  const size = testSquareLabel(unitOfMeasure);
  return (
    <DockedCard
      title={
        reason === "switch"
          ? t("title", { name: profileName })
          : t("titleGeneric")
      }
      actions={
        <>
          <Button onClick={onLater}>{t("later")}</Button>
          <Button onClick={onNo}>{t("no")}</Button>
          <Button style={ButtonStyle.FILLED} onClick={onYes}>
            {t("yes")}
          </Button>
        </>
      }
    >
      <p>{t("description", { size })}</p>
      <p className="font-semibold mt-2">{t("question", { size })}</p>
      {thicknessActive && <p className="mt-2 text-gray-500">{t("matLevel")}</p>}
      <p className="mt-2 text-gray-500">{t("notVerifiedNote")}</p>
    </DockedCard>
  );
}
