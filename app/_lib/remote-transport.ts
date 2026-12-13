/**
 * Transports for the companion controller. Both carry the same
 * `RemoteMessage`s (see remote-protocol.ts).
 *
 * - BroadcastLink: a second window of this app on the same device/browser.
 * - WebRtcLink: a phone on the same local network over an RTCDataChannel,
 *   paired by copying two codes (offer, then answer) by QR code or text.
 *   There is no signalling server and no STUN/TURN server: only "host"
 *   candidates (local addresses) are used, so both devices must be on the same
 *   network and the network must allow device-to-device traffic (guest Wi-Fi
 *   and "client isolation" usually do not). Nothing leaves the local network.
 */
import {
  BROADCAST_CHANNEL_NAME,
  RemoteMessage,
  Role,
  SignalDescription,
  bye,
  hello,
  packSignal,
  parseMessageJson,
  ping,
  serialize,
  unpackSignal,
} from "./remote-protocol";

export type LinkStatus =
  | "idle"
  | "waiting" // set up, nobody on the other end yet
  | "connecting"
  | "connected"
  | "failed"
  | "closed";

export interface RemoteLink {
  readonly kind: "broadcast" | "webrtc";
  readonly status: LinkStatus;
  /** Number of peers currently alive (always 0 or 1 for WebRTC). */
  readonly peers: number;
  send(message: RemoteMessage): void;
  /** Sends only if the link is not backed up (used for thumbnails). */
  sendDroppable(message: RemoteMessage): void;
  close(): void;
  onMessage(cb: (m: RemoteMessage) => void): () => void;
  onStatus(cb: (s: LinkStatus, peers: number) => void): () => void;
}

abstract class LinkBase implements RemoteLink {
  abstract readonly kind: "broadcast" | "webrtc";
  protected _status: LinkStatus = "idle";
  protected _peers = 0;
  private messageListeners = new Set<(m: RemoteMessage) => void>();
  private statusListeners = new Set<(s: LinkStatus, peers: number) => void>();

  get status() {
    return this._status;
  }
  get peers() {
    return this._peers;
  }

  abstract send(message: RemoteMessage): void;
  sendDroppable(message: RemoteMessage) {
    this.send(message);
  }
  abstract close(): void;

  onMessage(cb: (m: RemoteMessage) => void) {
    this.messageListeners.add(cb);
    return () => {
      this.messageListeners.delete(cb);
    };
  }
  onStatus(cb: (s: LinkStatus, peers: number) => void) {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }
  protected emit(m: RemoteMessage) {
    this.messageListeners.forEach((cb) => cb(m));
  }
  protected setStatus(status: LinkStatus, peers = this._peers) {
    if (status === this._status && peers === this._peers) return;
    this._status = status;
    this._peers = peers;
    this.statusListeners.forEach((cb) => cb(status, peers));
  }
}

const HEARTBEAT_MS = 2000;
const PEER_TIMEOUT_MS = 7000;

export function randomId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export class BroadcastLink extends LinkBase {
  readonly kind = "broadcast" as const;
  private channel: BroadcastChannel;
  private peerSeen = new Map<string, number>();
  private timer: ReturnType<typeof setInterval>;
  private closed = false;

  constructor(
    private role: Role,
    private id: string = randomId(),
  ) {
    super();
    this.channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    this.channel.onmessage = (ev) => this.handle(ev.data);
    this.setStatus("waiting", 0);
    this.channel.postMessage(serialize(hello(role, id)));
    this.timer = setInterval(() => this.tick(), HEARTBEAT_MS);
  }

  private handle(data: unknown) {
    const r = parseMessageJson(data);
    if (!r.ok) return;
    const m = r.message;
    if (
      (m.kind === "hello" || m.kind === "ping" || m.kind === "bye") &&
      m.role === this.role
    ) {
      return; // another window with our own role
    }
    if (m.kind === "hello" || m.kind === "ping") {
      const known = this.peerSeen.has(m.id);
      this.peerSeen.set(m.id, Date.now());
      if (!known) {
        // Let a newly opened peer know we are here.
        this.channel.postMessage(serialize(hello(this.role, this.id)));
      }
      this.refresh();
    } else if (m.kind === "bye") {
      this.peerSeen.delete(m.id);
      this.refresh();
    } else if (m.kind === "cmd") {
      if (this.role === "host") this.emit(m);
      return;
    } else if (this.role === "remote") {
      this.emit(m); // state, thumb, ack from the host
      return;
    }
    this.emit(m);
  }

  private tick() {
    this.channel.postMessage(serialize(ping(this.role, this.id)));
    this.refresh();
  }

  private refresh() {
    const now = Date.now();
    for (const [id, t] of this.peerSeen) {
      if (now - t > PEER_TIMEOUT_MS) this.peerSeen.delete(id);
    }
    const n = this.peerSeen.size;
    this.setStatus(n > 0 ? "connected" : "waiting", n);
  }

  send(message: RemoteMessage) {
    if (this.closed) return;
    this.channel.postMessage(serialize(message));
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    try {
      this.channel.postMessage(serialize(bye(this.role, this.id)));
    } catch {}
    this.channel.close();
    this.setStatus("closed", 0);
  }
}

export function broadcastSupported(): boolean {
  return typeof BroadcastChannel !== "undefined";
}
export function webRtcSupported(): boolean {
  return typeof RTCPeerConnection !== "undefined";
}

const ICE_GATHER_TIMEOUT_MS = 4000;
const CHANNEL_LABEL = "pattern-projector-remote";
const MAX_BUFFERED_BYTES = 256 * 1024;

function waitForIceGathering(pc: RTCPeerConnection): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") {
      resolve();
      return;
    }
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", check);
      clearTimeout(timeout);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timeout = setTimeout(done, ICE_GATHER_TIMEOUT_MS);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

function localCode(pc: RTCPeerConnection): string {
  const d = pc.localDescription;
  if (!d || (d.type !== "offer" && d.type !== "answer")) {
    throw new Error("No local description");
  }
  if (!/a=candidate:/.test(d.sdp)) {
    throw new Error("No network candidates found. Is this device offline?");
  }
  return packSignal({ type: d.type, sdp: d.sdp });
}

export class WebRtcLink extends LinkBase {
  readonly kind = "webrtc" as const;
  private channel: RTCDataChannel | null = null;
  private closed = false;

  private constructor(private pc: RTCPeerConnection) {
    super();
    // No iceServers: host candidates only, nothing leaves the local network.
    pc.addEventListener("connectionstatechange", () => {
      if (this.closed) return;
      const s = pc.connectionState;
      if (s === "failed") this.setStatus("failed", 0);
      else if (s === "closed") this.setStatus("closed", 0);
      else if (s === "disconnected") this.setStatus("connecting", 0);
    });
    this.setStatus("connecting", 0);
  }

  private attach(channel: RTCDataChannel) {
    this.channel = channel;
    channel.addEventListener("open", () => this.setStatus("connected", 1));
    channel.addEventListener("close", () => {
      if (!this.closed) this.setStatus("closed", 0);
    });
    channel.addEventListener("message", (ev) => {
      const r = parseMessageJson(ev.data);
      if (r.ok) this.emit(r.message);
    });
    if (channel.readyState === "open") this.setStatus("connected", 1);
  }

  /** Projector side: creates the offer code to show as a QR code. */
  static async createOffer(): Promise<{ link: WebRtcLink; code: string }> {
    const pc = new RTCPeerConnection({ iceServers: [] });
    const link = new WebRtcLink(pc);
    link.setStatus("waiting", 0);
    try {
      link.attach(pc.createDataChannel(CHANNEL_LABEL, { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      await waitForIceGathering(pc);
      return { link, code: localCode(pc) };
    } catch (e) {
      link.close();
      throw e;
    }
  }

  /** Projector side: completes pairing with the phone's answer code. */
  async acceptAnswer(code: string): Promise<void> {
    const desc = unpackSignal(code);
    if (!desc || desc.type !== "answer") {
      throw new Error("That is not an answer code.");
    }
    this.setStatus("connecting", 0);
    await this.pc.setRemoteDescription(desc as RTCSessionDescriptionInit);
  }

  /** Phone side: takes the offer code, returns the answer code to show. */
  static async acceptOffer(
    code: string,
  ): Promise<{ link: WebRtcLink; code: string }> {
    const desc: SignalDescription | null = unpackSignal(code);
    if (!desc || desc.type !== "offer") {
      throw new Error("That is not an offer code.");
    }
    const pc = new RTCPeerConnection({ iceServers: [] });
    const link = new WebRtcLink(pc);
    pc.addEventListener("datachannel", (ev) => link.attach(ev.channel));
    try {
      await pc.setRemoteDescription(desc as RTCSessionDescriptionInit);
      await pc.setLocalDescription(await pc.createAnswer());
      await waitForIceGathering(pc);
      link.setStatus("waiting", 0);
      return { link, code: localCode(pc) };
    } catch (e) {
      link.close();
      throw e;
    }
  }

  send(message: RemoteMessage) {
    if (this.channel?.readyState === "open") {
      this.channel.send(serialize(message));
    }
  }

  sendDroppable(message: RemoteMessage) {
    if (
      this.channel?.readyState === "open" &&
      this.channel.bufferedAmount < MAX_BUFFERED_BYTES
    ) {
      this.channel.send(serialize(message));
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.channel?.close();
      this.pc.close();
    } catch {}
    this.setStatus("closed", 0);
  }
}
