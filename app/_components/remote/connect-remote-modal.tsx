import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/_components/buttons/button";
import Modal from "@/_components/modal/modal";
import ModalContent from "@/_components/modal/modal-content";
import { ModalActions } from "@/_components/modal/modal-actions";
import { ModalTitle } from "@/_components/modal/modal-title";
import QrCode from "@/_components/remote/qr-code";
import QrScanner, {
  qrScanningSupported,
} from "@/_components/remote/qr-scanner";
import { useRemoteHost } from "@/_components/remote/remote-host";
import { ButtonStyle } from "@/_components/theme/styles";
import { extractCode } from "@/_lib/remote-protocol";

/** "Connect remote": status, second-window link and phone pairing. */
export default function ConnectRemoteModal({ open }: { open: boolean }) {
  const t = useTranslations("Remote");
  const locale = useLocale();
  const host = useRemoteHost();
  const [pairing, setPairing] = useState<{ code: string; url: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [scanning, setScanning] = useState(false);
  const [copied, setCopied] = useState(false);

  const phoneConnected = host.phoneStatus === "connected";

  // Forget the pairing code once connected or when the dialog closes.
  useEffect(() => {
    if (!open || phoneConnected) {
      setPairing(null);
      setScanning(false);
      setAnswer("");
    }
  }, [open, phoneConnected]);

  async function startPairing() {
    setBusy(true);
    setError(null);
    try {
      setPairing(await host.pairPhone());
    } catch {
      setError(t("pairFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function connect(text: string) {
    setError(null);
    if (!extractCode(text)) {
      setError(t("invalidCode"));
      return;
    }
    try {
      await host.submitAnswer(text);
    } catch {
      setError(t("invalidCode"));
    }
  }

  function openWindow() {
    window.open(
      `/${locale}/remote`,
      "pattern-projector-remote",
      "popup,width=440,height=860",
    );
  }

  async function copyLink() {
    if (!pairing) return;
    try {
      await navigator.clipboard.writeText(pairing.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  const status =
    host.peers > 0
      ? t("statusConnected", { count: host.peers })
      : t("statusNone");

  return (
    <Modal open={open}>
      <ModalContent>
        <ModalTitle>{t("title")}</ModalTitle>
        <p
          className={`mb-3 text-sm font-semibold ${host.peers > 0 ? "text-green-800" : "text-gray-700"}`}
          role="status"
        >
          {status}
        </p>

        <label className="mb-1 flex items-start gap-2 text-sm text-gray-900">
          <input
            type="checkbox"
            className="mt-1"
            checked={host.controlsEnabled}
            onChange={(e) => host.setControlsEnabled(e.target.checked)}
          />
          <span>
            {t("allowCommands")}
            <span className="block text-xs text-gray-600">
              {t("allowCommandsHint")}
            </span>
          </span>
        </label>

        {host.canBroadcast && (
          <section className="mt-4">
            <h3 className="text-sm font-semibold text-gray-900">
              {t("sameDevice")}
            </h3>
            <p className="mb-2 text-xs text-gray-600">{t("sameDeviceHint")}</p>
            <Button onClick={openWindow}>{t("openWindow")}</Button>
          </section>
        )}

        {host.canPhone && (
          <section className="mt-4">
            <h3 className="text-sm font-semibold text-gray-900">
              {t("phone")}
            </h3>
            {phoneConnected ? (
              <div className="mt-1 flex items-center gap-2">
                <span className="text-sm text-green-800">
                  {t("phoneConnected")}
                </span>
                <Button onClick={host.disconnectPhone}>
                  {t("disconnect")}
                </Button>
              </div>
            ) : pairing ? (
              <div className="mt-1 flex flex-col gap-2">
                <p className="text-xs text-gray-700">{t("step1")}</p>
                <QrCode text={pairing.url} ariaLabel={t("offerQrLabel")} />
                <div className="flex gap-2">
                  <Button onClick={copyLink}>
                    {copied ? t("copied") : t("copyLink")}
                  </Button>
                </div>
                <p className="text-xs text-gray-700">{t("step2")}</p>
                {scanning ? (
                  <QrScanner
                    onCode={(text) => {
                      setScanning(false);
                      connect(text);
                    }}
                    onClose={() => setScanning(false)}
                  />
                ) : (
                  qrScanningSupported() && (
                    <Button onClick={() => setScanning(true)}>
                      {t("scanAnswer")}
                    </Button>
                  )
                )}
                {!qrScanningSupported() && (
                  <p className="text-xs text-gray-600">
                    {t("scanUnsupported")}
                  </p>
                )}
                <textarea
                  className="h-16 w-full rounded border border-gray-400 p-1 font-mono text-xs text-black"
                  placeholder={t("answerPlaceholder")}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  aria-label={t("answerPlaceholder")}
                />
                <Button
                  style={ButtonStyle.FILLED}
                  onClick={() => connect(answer)}
                >
                  {t("connect")}
                </Button>
              </div>
            ) : (
              <div className="mt-1">
                <Button onClick={startPairing}>
                  {busy ? t("preparing") : t("showCode")}
                </Button>
              </div>
            )}
            {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
            <p className="mt-2 text-xs text-gray-600">{t("limitations")}</p>
          </section>
        )}
      </ModalContent>
      <ModalActions>
        <Button onClick={host.closeModal}>{t("close")}</Button>
      </ModalActions>
    </Modal>
  );
}
