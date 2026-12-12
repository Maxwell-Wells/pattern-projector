import { useTranslations } from "next-intl";
import VideoEmbed from "@/_components/video-embed";
import Modal from "./modal/modal";
import { ModalTitle } from "./modal/modal-title";
import { ModalText } from "./modal/modal-text";
import { ModalActions } from "./modal/modal-actions";
import { Button } from "./buttons/button";
import ModalFigure from "./modal/modal-figure";
import { ModalSubtitle } from "./modal/modal-subtitle";
import { useState } from "react";

export default function TroubleshootingButton({
  isDarkTheme,
}: {
  isDarkTheme: boolean;
}) {
  const t = useTranslations("Troubleshooting");
  const [troubleshooting, setTroubleshooting] = useState(false);

  return (
    <>
      <Button
        className={`${isDarkTheme ? "bg-black" : "bg-white"} mt-2 absolute left-1/2 -translate-x-1/2`}
        onClick={() => setTroubleshooting(true)}
      >
        {t("notMatching")}
      </Button>
      <Modal open={troubleshooting} onClose={() => setTroubleshooting(false)}>
        <ModalTitle>{t("title")}</ModalTitle>
        <ModalSubtitle>{t("dragCorners.title")}</ModalSubtitle>
        <VideoEmbed
          className="m-4"
          src="https://www.youtube.com/embed/EonY04Uu6gI"
          watchUrl="https://www.youtube.com/watch?v=EonY04Uu6gI"
        />
        <ModalText>{t("dragCorners.description")}</ModalText>
        <ModalText>{t("inputMeasurement")}</ModalText>
        <ModalFigure src="/correct.jpg" caption={t("dragCorners.caption")} />
        <ModalSubtitle>{t("offByOne.title")}</ModalSubtitle>
        <ModalText>{t("offByOne.description")}</ModalText>
        <ModalFigure src="/off-by-one.jpg" caption={t("offByOne.caption")} />
        <ModalSubtitle>{t("unevenSurface.title")}</ModalSubtitle>
        <ModalText>{t("unevenSurface.description")}</ModalText>
        <ModalFigure
          src="/uneven-surface.jpg"
          caption={t("unevenSurface.caption")}
        />
        <ModalSubtitle>{t("dimensionsSwapped.title")}</ModalSubtitle>
        <ModalText>{t("dimensionsSwapped.description")}</ModalText>
        <ModalFigure
          src="/dimensions-swapped.jpg"
          caption={t("dimensionsSwapped.caption")}
        />
        <ModalActions>
          <Button onClick={() => setTroubleshooting(false)}>
            {t("close")}
          </Button>
        </ModalActions>
      </Modal>
    </>
  );
}
