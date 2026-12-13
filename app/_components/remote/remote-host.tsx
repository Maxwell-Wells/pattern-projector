"use client";

import {
  Dispatch,
  MutableRefObject,
  ReactNode,
  SetStateAction,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocale } from "next-intl";

import { Point } from "@/_lib/point";
import { useProjectionActions } from "@/_hooks/use-projection-actions";
import { useTransformContext } from "@/_hooks/use-transform-context";
import { DisplaySettings, nextTheme } from "@/_lib/display-settings";
import { LineControls, LineSummary } from "@/_lib/line-controls";
import { SNAPSHOT_ROOT_ATTR, snapshotMat } from "@/_lib/projection-snapshot";
import { RemoteCommandContext, runRemoteCommand } from "@/_lib/remote-commands";
import {
  MAX_THUMB_CHARS,
  RemoteMessage,
  RemoteState,
  ack,
  extractCode,
  offerUrl,
  stateMessage,
  thumbMessage,
} from "@/_lib/remote-protocol";
import {
  BroadcastLink,
  LinkStatus,
  RemoteLink,
  WebRtcLink,
  broadcastSupported,
  webRtcSupported,
} from "@/_lib/remote-transport";
import { getPtDensity } from "@/_lib/unit";
import ConnectRemoteModal from "@/_components/remote/connect-remote-modal";

export interface RemoteHostApi {
  /** Number of remotes (windows + phone) currently connected. */
  peers: number;
  broadcastPeers: number;
  phoneStatus: LinkStatus | "none";
  controlsEnabled: boolean;
  setControlsEnabled: (enabled: boolean) => void;
  canBroadcast: boolean;
  canPhone: boolean;
  openModal: () => void;
  closeModal: () => void;
  pairPhone: () => Promise<{ code: string; url: string }>;
  submitAnswer: (text: string) => Promise<void>;
  disconnectPhone: () => void;
}

const defaultApi: RemoteHostApi = {
  peers: 0,
  broadcastPeers: 0,
  phoneStatus: "none",
  controlsEnabled: true,
  setControlsEnabled: () => {},
  canBroadcast: false,
  canPhone: false,
  openModal: () => {},
  closeModal: () => {},
  pairPhone: async () => {
    throw new Error("unavailable");
  },
  submitAnswer: async () => {},
  disconnectPhone: () => {},
};

const RemoteHostContext = createContext<RemoteHostApi>(defaultApi);

export function useRemoteHost() {
  return useContext(RemoteHostContext);
}

const THUMB_MAX_PX = 720;
const THUMB_REFRESH_MS = 2000;

export default function RemoteHostProvider({
  children,
  displaySettings,
  setDisplaySettings,
  magnifying,
  setMagnifying,
  zoomedOut,
  setZoomedOut,
  isCalibrating,
  fileName,
  width,
  height,
  unitOfMeasure,
  layoutWidth,
  layoutHeight,
  lineControlsRef,
  lineSummary,
  workingCenter,
  locked = false,
}: {
  children: ReactNode;
  displaySettings: DisplaySettings;
  setDisplaySettings: (s: DisplaySettings) => void;
  magnifying: boolean;
  setMagnifying: Dispatch<SetStateAction<boolean>>;
  zoomedOut: boolean;
  setZoomedOut: Dispatch<SetStateAction<boolean>>;
  isCalibrating: boolean;
  fileName: string | null;
  width: number;
  height: number;
  unitOfMeasure: string;
  layoutWidth: number;
  layoutHeight: number;
  lineControlsRef: MutableRefObject<LineControls | null>;
  lineSummary: LineSummary;
  /** Centre for rotate/flip/recentre (the reach-zone working centre). */
  workingCenter?: Point;
  /** Lock mode (POS-08): moving commands are refused. */
  locked?: boolean;
}) {
  const locale = useLocale();
  const transform = useTransformContext();
  const actions = useProjectionActions({
    width,
    height,
    unitOfMeasure,
    layoutWidth,
    layoutHeight,
    center: workingCenter,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [controlsEnabled, setControlsEnabled] = useState(true);
  // Feature detection must wait for the client to match server rendering.
  const [support, setSupport] = useState({ broadcast: false, phone: false });
  useEffect(() => {
    setSupport({ broadcast: broadcastSupported(), phone: webRtcSupported() });
  }, []);
  const [broadcastPeers, setBroadcastPeers] = useState(0);
  const [phoneStatus, setPhoneStatus] = useState<LinkStatus | "none">("none");

  const broadcastRef = useRef<BroadcastLink | null>(null);
  const phoneRef = useRef<WebRtcLink | null>(null);
  const lastSeq = useRef(new Map<string, number>());
  const thumbSeq = useRef(0);
  const lastThumbData = useRef("");

  const gridOn =
    displaySettings.overlay.grid && !displaySettings.overlay.disabled;
  const state: RemoteState = useMemo(
    () => ({
      fileName,
      calibrating: isCalibrating,
      lineCount: lineSummary.count,
      selectedLine: lineSummary.selected,
      theme: displaySettings.theme,
      grid: gridOn,
      magnifying,
      zoomedOut,
      unit: unitOfMeasure === "CM" ? "CM" : "IN",
      controlsEnabled,
    }),
    [
      fileName,
      isCalibrating,
      lineSummary,
      displaySettings.theme,
      gridOn,
      magnifying,
      zoomedOut,
      unitOfMeasure,
      controlsEnabled,
    ],
  );

  // Latest values for use inside long-lived callbacks.
  const live = useRef({
    state,
    displaySettings,
    setDisplaySettings,
    setMagnifying,
    setZoomedOut,
    actions,
    transform,
    width,
    height,
    unitOfMeasure,
    lineSummary,
    locked,
  });
  live.current = {
    state,
    displaySettings,
    setDisplaySettings,
    setMagnifying,
    setZoomedOut,
    actions,
    transform,
    width,
    height,
    unitOfMeasure,
    lineSummary,
    locked,
  };

  const links = useCallback(
    () =>
      [broadcastRef.current, phoneRef.current].filter(
        (l): l is BroadcastLink | WebRtcLink => l !== null && l.peers > 0,
      ),
    [],
  );

  const sendState = useCallback(
    (link?: RemoteLink) => {
      const msg = stateMessage(live.current.state);
      if (link) link.send(msg);
      else links().forEach((l) => l.send(msg));
    },
    [links],
  );

  const sendThumb = useCallback(
    async (target?: RemoteLink, force = false) => {
      const targets = target ? [target] : links();
      if (targets.length === 0) return;
      const {
        state: st,
        transform,
        width,
        height,
        unitOfMeasure,
      } = live.current;
      if (st.calibrating || st.zoomedOut || st.magnifying) return;
      const root = document.querySelector<HTMLElement>(
        `[${SNAPSHOT_ROOT_ATTR}]`,
      );
      if (!root) return;
      const density = getPtDensity(unitOfMeasure);
      const { lines, selected } = lineControlsRef.current?.snapshot() ?? {
        lines: [],
        selected: -1,
      };
      let snap = null;
      for (const quality of [0.7, 0.5, 0.35]) {
        snap = await snapshotMat({
          root,
          transform,
          matWidth: width * density,
          matHeight: height * density,
          maxSize: THUMB_MAX_PX,
          lines,
          selectedLine: selected,
          jpegQuality: quality,
        });
        if (!snap || snap.data.length <= MAX_THUMB_CHARS) break;
      }
      if (!snap || snap.data.length > MAX_THUMB_CHARS) return;
      if (!force && snap.data === lastThumbData.current) return;
      lastThumbData.current = snap.data;
      const msg = thumbMessage(
        ++thumbSeq.current,
        snap.width,
        snap.height,
        snap.data,
      );
      targets.forEach((l) => l.sendDroppable(msg));
    },
    [links, lineControlsRef],
  );

  const handleMessage = useCallback(
    (link: RemoteLink, m: RemoteMessage) => {
      if (m.kind === "hello") {
        sendState(link);
        sendThumb(link, true);
        return;
      }
      if (m.kind !== "cmd") return;
      const last = lastSeq.current.get(m.id) ?? -1;
      if (m.seq <= last) return; // duplicate or replayed
      lastSeq.current.set(m.id, m.seq);
      const l = live.current;
      const ctx: RemoteCommandContext = {
        controlsEnabled: l.state.controlsEnabled,
        calibrating: l.state.calibrating,
        zoomedOut: l.state.zoomedOut,
        magnifying: l.state.magnifying,
        locked: l.locked,
        lines: lineControlsRef.current,
        rotate90: l.actions.rotate90,
        flipHorizontal: l.actions.flipHorizontal,
        flipVertical: l.actions.flipVertical,
        resetAndRecenter: l.actions.resetAndRecenter,
        nudge: l.actions.nudge,
        toggleInvert: () =>
          l.setDisplaySettings({
            ...l.displaySettings,
            theme: nextTheme(l.displaySettings.theme),
          }),
        toggleGrid: () => {
          const o = l.displaySettings.overlay;
          const on = o.grid && !o.disabled;
          l.setDisplaySettings({
            ...l.displaySettings,
            overlay: { ...o, grid: !on, disabled: false },
          });
        },
        toggleMagnify: () => l.setMagnifying((v) => !v),
        toggleZoomOut: () => l.setZoomedOut((v) => !v),
      };
      const outcome = runRemoteCommand(m.cmd, m.sentAt, ctx);
      link.send(
        ack(m.seq, outcome.ok, outcome.ok ? undefined : outcome.reason),
      );
    },
    [lineControlsRef, sendState, sendThumb],
  );

  const attach = useCallback(
    (link: RemoteLink, onStatus: (s: LinkStatus, peers: number) => void) => {
      const offMessage = link.onMessage((m) => handleMessage(link, m));
      const offStatus = link.onStatus((s, peers) => {
        onStatus(s, peers);
        if (s === "connected") {
          sendState(link);
          sendThumb(link, true);
        }
      });
      return () => {
        offMessage();
        offStatus();
      };
    },
    [handleMessage, sendState, sendThumb],
  );

  // Second-window link: listens quietly for a remote window on this device.
  useEffect(() => {
    if (!broadcastSupported()) return;
    const link = new BroadcastLink("host");
    broadcastRef.current = link;
    const detach = attach(link, (_s, peers) => setBroadcastPeers(peers));
    const closeOnLeave = () => link.close();
    window.addEventListener("pagehide", closeOnLeave);
    return () => {
      window.removeEventListener("pagehide", closeOnLeave);
      detach();
      link.close();
      broadcastRef.current = null;
    };
  }, [attach]);

  // Phone link teardown on unmount.
  useEffect(
    () => () => {
      phoneRef.current?.close();
      phoneRef.current = null;
    },
    [],
  );

  // Push state whenever it changes.
  useEffect(() => {
    sendState();
  }, [state, sendState]);

  // Push thumbnails shortly after anything visible changes, and refresh
  // slowly while a remote is connected (PDF pages render after load).
  const connected = broadcastPeers > 0 || phoneStatus === "connected";
  useEffect(() => {
    if (!connected) return;
    const quick = setTimeout(() => sendThumb(), 350);
    const slow = setInterval(() => sendThumb(), THUMB_REFRESH_MS);
    return () => {
      clearTimeout(quick);
      clearInterval(slow);
    };
  }, [
    connected,
    transform,
    lineSummary,
    fileName,
    layoutWidth,
    layoutHeight,
    state,
    sendThumb,
  ]);

  const disconnectPhone = useCallback(() => {
    phoneRef.current?.close();
    phoneRef.current = null;
    setPhoneStatus("none");
  }, []);

  const pairPhone = useCallback(async () => {
    disconnectPhone();
    const { link, code } = await WebRtcLink.createOffer();
    phoneRef.current = link;
    setPhoneStatus(link.status);
    attach(link, (s) => {
      if (phoneRef.current === link) setPhoneStatus(s);
    });
    return { code, url: offerUrl(window.location.origin, locale, code) };
  }, [attach, disconnectPhone, locale]);

  const submitAnswer = useCallback(async (text: string) => {
    const code = extractCode(text);
    const link = phoneRef.current;
    if (!code || !link) throw new Error("invalid");
    await link.acceptAnswer(code);
  }, []);

  const api: RemoteHostApi = useMemo(
    () => ({
      peers: broadcastPeers + (phoneStatus === "connected" ? 1 : 0),
      broadcastPeers,
      phoneStatus,
      controlsEnabled,
      setControlsEnabled,
      canBroadcast: support.broadcast,
      canPhone: support.phone,
      openModal: () => setModalOpen(true),
      closeModal: () => setModalOpen(false),
      pairPhone,
      submitAnswer,
      disconnectPhone,
    }),
    [
      broadcastPeers,
      phoneStatus,
      controlsEnabled,
      pairPhone,
      submitAnswer,
      disconnectPhone,
      support,
    ],
  );

  return (
    <RemoteHostContext.Provider value={api}>
      {children}
      <ConnectRemoteModal open={modalOpen} />
    </RemoteHostContext.Provider>
  );
}
