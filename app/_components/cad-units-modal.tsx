import { useTranslations } from "next-intl";
import Modal from "@/_components/modal/modal";
import ModalContent from "@/_components/modal/modal-content";
import { ModalTitle } from "@/_components/modal/modal-title";
import { ModalText } from "@/_components/modal/modal-text";
import { ModalActions } from "@/_components/modal/modal-actions";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import { DXF_UNIT_CHOICES } from "@/_lib/cad";

/**
 * Asks which units a DXF was drawn in, when the file doesn't say.
 * Never guesses silently: a hint (e.g. from $MEASUREMENT) is only highlighted.
 */
export default function CadUnitsModal({
  open,
  fileName,
  suggestedMmPerUnit,
  onChoose,
  onCancel,
}: {
  open: boolean;
  fileName: string;
  suggestedMmPerUnit: number | null;
  onChoose: (mmPerUnit: number) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("CadMenu");

  return (
    <Modal open={open}>
      <ModalContent>
        <ModalTitle>{t("unitsTitle")}</ModalTitle>
        <ModalText>{t("unitsDescription", { name: fileName })}</ModalText>
        {suggestedMmPerUnit !== null && <ModalText>{t("unitsHint")}</ModalText>}
        <ModalText>{t("changeLater")}</ModalText>
      </ModalContent>
      <ModalActions>
        {/* Own row so the options read in order (ModalActions reverses its children) */}
        <div className="flex flex-wrap justify-end gap-2">
          <Button style={ButtonStyle.OUTLINE} onClick={onCancel}>
            {t("cancel")}
          </Button>
          {DXF_UNIT_CHOICES.map((u) => (
            <Button
              key={u.id}
              style={
                u.mmPerUnit === suggestedMmPerUnit
                  ? ButtonStyle.FILLED
                  : ButtonStyle.OUTLINE
              }
              onClick={() => onChoose(u.mmPerUnit)}
            >
              {t(`unit.${u.id}`)}
            </Button>
          ))}
        </div>
      </ModalActions>
    </Modal>
  );
}
