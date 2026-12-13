"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import QrCode from "@/_components/remote/qr-code";
import ThumbnailViewer from "@/_components/remote/thumbnail-viewer";
import { themeFilter, Theme } from "@/_lib/display-settings";
import {
  AckReason,
  NUDGE_STEPS_MM,
  RemoteCommand,
  RemoteState,
  command,
  extractCode,
  hello,
} from "@/_lib/remote-protocol";
import {
  BroadcastLink,
  LinkStatus,
  RemoteLink,
  WebRtcLink,
  broadcastSupported,
  randomId,
  webRtcSupported,
} from "@/_lib/remote-transport";

interface Thumb {
  url: string;
  width: number;
  height: number;
}

function BigButton({
  label,
  onClick,
  disabled,
  active,
  className = "",
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`min-h-[4.5rem] rounded-xl border-2 border-black px-2 text-lg font-bold leading-tight select-none active:bg-purple-300 disabled:border-gray-400 disabled:text-gray-400 ${
        active ? "bg-purple-200" : "bg-white"
      } ${className}`}
    >
      {label}
    </button>
  );
}

export default function RemotePage() {
  const t = useTranslations("RemotePage");
  const id = useRef(randomId());
  const seq = useRef(0);
  const linkRef = useRef<RemoteLink | null>(null);

  const [status, setStatus] = useState<LinkStatus>("idle");
  const [state, setState] = useState<RemoteState | null>(null);
  const [thumb, setThumb] = useState<Thumb | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stepMm, setStepMm] = useState(5);
  const [answer, setAnswer] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"pick" | "broadcast" | "webrtc">("pick");

  const adopt = useCallback(
    (link: RemoteLink) => {
      linkRef.current?.close();
      linkRef.current = link;
      setStatus(link.status);
      link.onStatus((s) => {
        if (linkRef.current !== link) return;
        setStatus(s);
        if (s === "connected") {
          setAnswer(null);
          link.send(hello("remote", id.current));
        }
      });
      link.onMessage((m) => {
        if (m.kind === "state") setState(m.state);
        else if (m.kind === "thumb") {
          setThumb({
            url: `data:image/jpeg;base64,${m.data}`,
            width: m.width,
            height: m.height,
          });
        } else if (m.kind === "ack" && !m.ok) {
          const reason: AckReason = m.reason ?? "unsupported";
          setNotice(t("ackFailed", { reason: t(`reason_${reason}`) }));
        }
      });
    },
    [t],
  );

  const startPhone = useCallback(
    async (text: string) => {
      const code = extractCode(text);
      if (!code) {
        setError(t("badCode"));
        return;
      }
      setError(null);
      setMode("webrtc");
      try {
        const { link, code: answerCode } = await WebRtcLink.acceptOffer(code);
        adopt(link);
        setAnswer(answerCode);
      } catch (e) {
        setMode("pick");
        setError(
          t("pairFailed", { message: e instanceof Error ? e.message : "?" }),
        );
      }
    },
    [adopt, t],
  );

  // Choose the transport from the URL on load.
  useEffect(() => {
    const hash = window.location.hash;
    const code = extractCode(hash);
    if (code && /^#o=/.test(hash)) {
      // Keep the offer out of history and address bar once read.
      history.replaceState(null, "", window.location.pathname);
      if (webRtcSupported()) startPhone(code);
      else setError(t("unsupported"));
    } else if (broadcastSupported()) {
      setMode("broadcast");
      adopt(new BroadcastLink("remote", id.current));
    }
    const close = () => linkRef.current?.close();
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const send = useCallback((cmd: RemoteCommand) => {
    const link = linkRef.current;
    if (!link || link.status !== "connected") return;
    navigator.vibrate?.(25);
    link.send(command(id.current, ++seq.current, cmd));
  }, []);

  const connected = status === "connected";
  const enabled = connected && !!state && state.controlsEnabled;
  const moving =
    enabled && !state.calibrating && !state.zoomedOut && !state.magnifying;
  const hasLines = enabled && !state.calibrating && state.lineCount > 0;
  const filter = state ? themeFilter(state.theme as Theme) : "none";

  const statusText = connected
    ? t("connected")
    : status === "failed"
      ? t("failed")
      : status === "closed"
        ? t("closed")
        : mode === "webrtc"
          ? t("connecting")
          : t("waiting");

  const nudgeBtn = (label: string, dx: -1 | 0 | 1, dy: -1 | 0 | 1) => (
    <BigButton
      label={label}
      disabled={!moving}
      onClick={() => send({ type: "nudge", dx, dy, stepMm })}
    />
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-3 bg-gray-100 p-3 text-black">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t("title")}</h1>
        <span
          role="status"
          className={`rounded-full px-3 py-1 text-sm font-semibold ${connected ? "bg-green-200 text-green-900" : "bg-gray-300 text-gray-800"}`}
        >
          {statusText}
        </span>
      </header>

      {error && <p className="text-red-700">{error}</p>}

      {answer && !connected && (
        <section className="rounded-xl bg-white p-3 text-center">
          <h2 className="font-semibold">{t("answerTitle")}</h2>
          <p className="mb-2 text-sm text-gray-700">{t("answerHint")}</p>
          <QrCode text={answer} ariaLabel={t("answerQrLabel")} size={300} />
          <button
            type="button"
            className="mt-2 rounded-lg border-2 border-black px-4 py-2 font-semibold"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(answer);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {}
            }}
          >
            {copied ? t("copied") : t("copyCode")}
          </button>
          <textarea
            readOnly
            value={answer}
            aria-label={t("answerQrLabel")}
            className="mt-2 h-16 w-full break-all rounded border p-1 font-mono text-xs"
            onFocus={(e) => e.currentTarget.select()}
          />
        </section>
      )}

      {mode !== "webrtc" && !connected && (
        <section className="rounded-xl bg-white p-3 text-sm">
          <h2 className="font-semibold">{t("pairTitle")}</h2>
          <p className="text-gray-700">{t("pairSameDevice")}</p>
          <p className="mb-2 text-gray-700">{t("pairPhoneHint")}</p>
          <label className="block font-semibold" htmlFor="offer">
            {t("pasteOffer")}
          </label>
          <textarea
            id="offer"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={t("pasteOfferPlaceholder")}
            className="h-16 w-full rounded border p-1 font-mono text-xs"
          />
          <button
            type="button"
            className="mt-1 rounded-lg border-2 border-black px-4 py-2 font-semibold"
            onClick={() => startPhone(pasted)}
          >
            {t("useOffer")}
          </button>
        </section>
      )}

      {connected && state && (
        <p className="text-center text-sm text-gray-700">
          {state.fileName ?? t("noFile")}
          {state.calibrating && ` - ${t("calibratingNote")}`}
        </p>
      )}
      {connected && state && !state.controlsEnabled && (
        <p className="rounded bg-yellow-200 p-2 text-center text-sm">
          {t("controlsOff")}
        </p>
      )}
      <p
        aria-live="polite"
        className={`min-h-[1.5rem] text-center text-sm text-red-800 ${notice ? "" : "invisible"}`}
      >
        {notice ?? "."}
      </p>

      <section aria-label={t("thumbnail")}>
        <ThumbnailViewer thumb={thumb} filter={filter} />
      </section>

      <section className="grid grid-cols-3 gap-2">
        <BigButton
          label={t("prevLine")}
          disabled={!hasLines}
          onClick={() => send({ type: "line.prev" })}
        />
        <div className="flex items-center justify-center text-center text-sm font-semibold">
          {state && state.lineCount > 0
            ? t("lineStatus", {
                current: state.selectedLine + 1,
                count: state.lineCount,
              })
            : t("noLines")}
        </div>
        <BigButton
          label={t("nextLine")}
          disabled={!hasLines}
          onClick={() => send({ type: "line.next" })}
        />
        <BigButton
          label={t("markCut")}
          className="col-span-3 !bg-red-100 disabled:!bg-white"
          disabled={!hasLines || (state?.selectedLine ?? -1) < 0}
          onClick={() => send({ type: "line.cut" })}
        />
      </section>

      <section>
        <h2 className="mb-1 text-sm font-semibold">{t("nudge")}</h2>
        <div className="grid grid-cols-3 gap-2">
          <span />
          {nudgeBtn(`↑ ${t("up")}`, 0, -1)}
          <span />
          {nudgeBtn(`← ${t("left")}`, -1, 0)}
          <span />
          {nudgeBtn(`${t("right")} →`, 1, 0)}
          <span />
          {nudgeBtn(`↓ ${t("down")}`, 0, 1)}
          <span />
        </div>
        <div
          className="mt-2 flex items-center gap-2"
          role="group"
          aria-label={t("step")}
        >
          <span className="text-sm font-semibold">{t("step")}</span>
          {NUDGE_STEPS_MM.map((mm) => (
            <button
              key={mm}
              type="button"
              aria-pressed={mm === stepMm}
              onClick={() => setStepMm(mm)}
              className={`min-h-[3rem] flex-1 rounded-lg border-2 border-black text-base font-bold ${mm === stepMm ? "bg-purple-200" : "bg-white"}`}
            >
              {t("stepValue", { mm })}
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2">
        <BigButton
          label={t("rotate")}
          disabled={!moving}
          onClick={() => send({ type: "rotate" })}
        />
        <BigButton
          label={t("recenter")}
          disabled={!moving}
          onClick={() => send({ type: "recenter" })}
        />
        <BigButton
          label={t("flipH")}
          disabled={!moving}
          onClick={() => send({ type: "flipH" })}
        />
        <BigButton
          label={t("flipV")}
          disabled={!moving}
          onClick={() => send({ type: "flipV" })}
        />
        <BigButton
          label={t("invert")}
          disabled={!enabled}
          active={state ? state.theme !== "Light" : false}
          onClick={() => send({ type: "toggleInvert" })}
        />
        <BigButton
          label={t("grid")}
          disabled={!enabled || !!state?.calibrating}
          active={state?.grid}
          onClick={() => send({ type: "toggleGrid" })}
        />
        <BigButton
          label={t("magnify")}
          disabled={!enabled || !!state?.calibrating || !!state?.zoomedOut}
          active={state?.magnifying}
          onClick={() => send({ type: "magnify" })}
        />
        <BigButton
          label={t("zoomOut")}
          disabled={!enabled || !!state?.calibrating || !!state?.magnifying}
          active={state?.zoomedOut}
          onClick={() => send({ type: "zoomOut" })}
        />
      </section>
    </main>
  );
}
