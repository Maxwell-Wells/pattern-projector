/**
 * Message protocol between the projector window ("host") and a companion
 * controller ("remote": a second window on the same device, or a phone).
 *
 * Both transports (BroadcastChannel and WebRTC DataChannel) carry exactly the
 * same JSON messages. Everything that arrives is untrusted and is validated by
 * `parseMessage` before it is acted on.
 *
 * Safety rules baked into the protocol:
 * - Every command is a single discrete action caused by one button press on
 *   the remote. There is no streaming/dragging command, so the projection can
 *   never move because of a gesture or a flaky connection.
 * - Commands carry a send time and are dropped if stale (`isFresh`), so a
 *   command queued behind a dead connection is never replayed later.
 * - Nudge distances are bounded.
 */

export const REMOTE_PROTOCOL_VERSION = 1;
export const REMOTE_APP_ID = "pattern-projector-remote";
export const BROADCAST_CHANNEL_NAME = "pattern-projector-remote-v1";

/** Commands older than this when they arrive are ignored. */
export const MAX_COMMAND_AGE_MS = 3000;
/** Largest nudge a single command may request. */
export const MAX_NUDGE_MM = 50;
/** Step sizes offered by the remote's nudge control. */
export const NUDGE_STEPS_MM = [1, 2, 5, 10, 25];
/** Upper bound for the base64 thumbnail payload (characters). Kept below the 256 KiB SCTP message limit. */
export const MAX_THUMB_CHARS = 200_000;

export type Direction = -1 | 0 | 1;

export type RemoteCommand =
  | { type: "line.next" }
  | { type: "line.prev" }
  | { type: "line.cut" }
  | { type: "nudge"; dx: Direction; dy: Direction; stepMm: number }
  | { type: "rotate" }
  | { type: "flipH" }
  | { type: "flipV" }
  | { type: "recenter" }
  | { type: "toggleInvert" }
  | { type: "toggleGrid" }
  | { type: "magnify" }
  | { type: "zoomOut" };

export type RemoteCommandType = RemoteCommand["type"];

export const REMOTE_COMMAND_TYPES: RemoteCommandType[] = [
  "line.next",
  "line.prev",
  "line.cut",
  "nudge",
  "rotate",
  "flipH",
  "flipV",
  "recenter",
  "toggleInvert",
  "toggleGrid",
  "magnify",
  "zoomOut",
];

export type RemoteTheme = "Light" | "Dark" | "Green" | "Custom";

/** What the remote needs to know to label and enable its buttons. */
export interface RemoteState {
  fileName: string | null;
  calibrating: boolean;
  lineCount: number;
  /** Index of the selected line, or -1. */
  selectedLine: number;
  theme: RemoteTheme;
  grid: boolean;
  magnifying: boolean;
  zoomedOut: boolean;
  unit: "IN" | "CM";
  /** When false the projector ignores commands ("Allow commands" is off). */
  controlsEnabled: boolean;
}

export type Role = "host" | "remote";

interface Envelope {
  app: typeof REMOTE_APP_ID;
  v: number;
}

export type RemoteMessage =
  | (Envelope & { kind: "hello"; role: Role; id: string })
  | (Envelope & { kind: "bye"; role: Role; id: string })
  | (Envelope & { kind: "ping"; role: Role; id: string })
  | (Envelope & {
      kind: "cmd";
      id: string;
      seq: number;
      sentAt: number;
      cmd: RemoteCommand;
    })
  | (Envelope & {
      kind: "ack";
      seq: number;
      ok: boolean;
      /** Short machine-readable reason when ok is false. */
      reason?: AckReason;
    })
  | (Envelope & { kind: "state"; state: RemoteState })
  | (Envelope & {
      kind: "thumb";
      seq: number;
      width: number;
      height: number;
      /** Base64 JPEG, without the data: prefix. */
      data: string;
    });

export type AckReason =
  | "disabled"
  | "stale"
  | "calibrating"
  | "zoomed"
  | "no-line"
  | "locked"
  | "unsupported";

const base = () => ({
  app: REMOTE_APP_ID,
  v: REMOTE_PROTOCOL_VERSION,
});

export function hello(role: Role, id: string): RemoteMessage {
  return { ...base(), kind: "hello", role, id } as RemoteMessage;
}
export function bye(role: Role, id: string): RemoteMessage {
  return { ...base(), kind: "bye", role, id } as RemoteMessage;
}
export function ping(role: Role, id: string): RemoteMessage {
  return { ...base(), kind: "ping", role, id } as RemoteMessage;
}
export function command(
  id: string,
  seq: number,
  cmd: RemoteCommand,
  now: number = Date.now(),
): RemoteMessage {
  return { ...base(), kind: "cmd", id, seq, sentAt: now, cmd } as RemoteMessage;
}
export function ack(
  seq: number,
  ok: boolean,
  reason?: AckReason,
): RemoteMessage {
  const m: RemoteMessage = { ...base(), kind: "ack", seq, ok } as RemoteMessage;
  if (reason) (m as { reason?: AckReason }).reason = reason;
  return m;
}
export function stateMessage(state: RemoteState): RemoteMessage {
  return { ...base(), kind: "state", state } as RemoteMessage;
}
export function thumbMessage(
  seq: number,
  width: number,
  height: number,
  data: string,
): RemoteMessage {
  return {
    ...base(),
    kind: "thumb",
    seq,
    width,
    height,
    data,
  } as RemoteMessage;
}

export type ParseResult =
  | { ok: true; message: RemoteMessage }
  | { ok: false; reason: "malformed" | "foreign" | "version" };

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}
function isDir(x: unknown): x is Direction {
  return x === -1 || x === 0 || x === 1;
}
function isInt(x: unknown, min: number, max: number): x is number {
  return Number.isInteger(x) && (x as number) >= min && (x as number) <= max;
}
function isShortString(x: unknown, max = 200): x is string {
  return typeof x === "string" && x.length <= max;
}

export function parseCommand(raw: unknown): RemoteCommand | null {
  if (!isObj(raw) || typeof raw.type !== "string") return null;
  switch (raw.type) {
    case "nudge": {
      const { dx, dy, stepMm } = raw;
      if (!isDir(dx) || !isDir(dy) || (dx === 0 && dy === 0)) return null;
      if (
        typeof stepMm !== "number" ||
        !Number.isFinite(stepMm) ||
        stepMm <= 0 ||
        stepMm > MAX_NUDGE_MM
      ) {
        return null;
      }
      return { type: "nudge", dx, dy, stepMm };
    }
    case "line.next":
    case "line.prev":
    case "line.cut":
    case "rotate":
    case "flipH":
    case "flipV":
    case "recenter":
    case "toggleInvert":
    case "toggleGrid":
    case "magnify":
    case "zoomOut":
      return { type: raw.type };
    default:
      return null;
  }
}

export function parseState(raw: unknown): RemoteState | null {
  if (!isObj(raw)) return null;
  const theme = raw.theme;
  if (
    theme !== "Light" &&
    theme !== "Dark" &&
    theme !== "Green" &&
    theme !== "Custom"
  )
    return null;
  if (raw.unit !== "IN" && raw.unit !== "CM") return null;
  if (!(raw.fileName === null || isShortString(raw.fileName, 300))) {
    return null;
  }
  if (!isInt(raw.lineCount, 0, 10000) || !isInt(raw.selectedLine, -1, 10000)) {
    return null;
  }
  for (const k of [
    "calibrating",
    "grid",
    "magnifying",
    "zoomedOut",
    "controlsEnabled",
  ]) {
    if (typeof raw[k] !== "boolean") return null;
  }
  return {
    fileName: raw.fileName as string | null,
    calibrating: raw.calibrating as boolean,
    lineCount: raw.lineCount as number,
    selectedLine: raw.selectedLine as number,
    theme,
    grid: raw.grid as boolean,
    magnifying: raw.magnifying as boolean,
    zoomedOut: raw.zoomedOut as boolean,
    unit: raw.unit,
    controlsEnabled: raw.controlsEnabled as boolean,
  };
}

const ACK_REASONS: AckReason[] = [
  "disabled",
  "stale",
  "calibrating",
  "zoomed",
  "no-line",
  "locked",
  "unsupported",
];

/** Validates an untrusted value (already JSON-decoded) as a protocol message. */
export function parseMessage(raw: unknown): ParseResult {
  if (!isObj(raw) || raw.app !== REMOTE_APP_ID) {
    return { ok: false, reason: "foreign" };
  }
  if (raw.v !== REMOTE_PROTOCOL_VERSION) {
    return {
      ok: false,
      reason: typeof raw.v === "number" ? "version" : "malformed",
    };
  }
  const malformed = { ok: false, reason: "malformed" } as const;
  const env = { app: REMOTE_APP_ID, v: REMOTE_PROTOCOL_VERSION } as const;
  switch (raw.kind) {
    case "hello":
    case "bye":
    case "ping": {
      if (
        (raw.role !== "host" && raw.role !== "remote") ||
        !isShortString(raw.id, 64)
      ) {
        return malformed;
      }
      return {
        ok: true,
        message: { ...env, kind: raw.kind, role: raw.role, id: raw.id },
      };
    }
    case "cmd": {
      const cmd = parseCommand(raw.cmd);
      if (
        !cmd ||
        !isShortString(raw.id, 64) ||
        !isInt(raw.seq, 0, Number.MAX_SAFE_INTEGER) ||
        typeof raw.sentAt !== "number" ||
        !Number.isFinite(raw.sentAt)
      ) {
        return malformed;
      }
      return {
        ok: true,
        message: {
          ...env,
          kind: "cmd",
          id: raw.id,
          seq: raw.seq,
          sentAt: raw.sentAt,
          cmd,
        },
      };
    }
    case "ack": {
      if (
        !isInt(raw.seq, 0, Number.MAX_SAFE_INTEGER) ||
        typeof raw.ok !== "boolean"
      ) {
        return malformed;
      }
      const reason = ACK_REASONS.includes(raw.reason as AckReason)
        ? (raw.reason as AckReason)
        : undefined;
      return {
        ok: true,
        message: { ...env, kind: "ack", seq: raw.seq, ok: raw.ok, reason },
      };
    }
    case "state": {
      const state = parseState(raw.state);
      return state
        ? { ok: true, message: { ...env, kind: "state", state } }
        : malformed;
    }
    case "thumb": {
      if (
        !isInt(raw.seq, 0, Number.MAX_SAFE_INTEGER) ||
        !isInt(raw.width, 1, 4096) ||
        !isInt(raw.height, 1, 4096) ||
        typeof raw.data !== "string" ||
        raw.data.length === 0 ||
        raw.data.length > MAX_THUMB_CHARS ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(raw.data)
      ) {
        return malformed;
      }
      return {
        ok: true,
        message: {
          ...env,
          kind: "thumb",
          seq: raw.seq,
          width: raw.width,
          height: raw.height,
          data: raw.data,
        },
      };
    }
    default:
      return malformed;
  }
}

/** Parses a JSON string as received over a transport. */
export function parseMessageJson(text: unknown): ParseResult {
  if (typeof text !== "string" || text.length > MAX_THUMB_CHARS + 2000) {
    return { ok: false, reason: "malformed" };
  }
  try {
    return parseMessage(JSON.parse(text));
  } catch {
    return { ok: false, reason: "malformed" };
  }
}

export function serialize(message: RemoteMessage): string {
  return JSON.stringify(message);
}

/** True when a command is recent enough to be acted on. */
export function isFresh(sentAt: number, now: number = Date.now()): boolean {
  const age = now - sentAt;
  // Allow a little clock skew between devices in the future direction too.
  return age <= MAX_COMMAND_AGE_MS && age >= -MAX_COMMAND_AGE_MS;
}

/** Converts a nudge in millimetres to CSS pixels (96 per inch). */
export function mmToCssPx(mm: number): number {
  return (mm / 25.4) * 96;
}

/** CSS pixel offset for a validated nudge command. */
export function nudgeOffsetPx(cmd: {
  dx: Direction;
  dy: Direction;
  stepMm: number;
}): { x: number; y: number } {
  const d = mmToCssPx(cmd.stepMm);
  return { x: cmd.dx * d, y: cmd.dy * d };
}

// ---------------------------------------------------------------------------
// Signalling: compact serverless pairing codes for WebRTC.
//
// A data-channel-only SDP is mostly boilerplate. We keep only the fields that
// vary (ICE credentials, DTLS fingerprint, host candidates) and rebuild a
// standard SDP from them, which makes the code short enough for a QR code.
// If an SDP has an unexpected shape the whole text is carried instead.
// ---------------------------------------------------------------------------

export type SignalKind = "offer" | "answer";

export interface SignalDescription {
  type: SignalKind;
  sdp: string;
}

const CODE_PREFIX = "PP1";

function toBase64Url(binary: string): string {
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
function fromBase64Url(text: string): string {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  return atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
}
function utf8ToBinary(text: string): string {
  return unescape(encodeURIComponent(text));
}
function binaryToUtf8(bin: string): string {
  return decodeURIComponent(escape(bin));
}

interface PackedSdp {
  u: string; // ice-ufrag
  p: string; // ice-pwd
  f: string; // fingerprint, base64url of the digest bytes
  h?: string; // fingerprint hash function if not sha-256
  m: string; // mid
  s?: 1; // setup:active (default actpass)
  c: [string, number, number][]; // [address, port, priority] UDP host candidates
  z?: number; // max-message-size if not default
}

function hexToBinary(hex: string): string {
  return hex
    .split(":")
    .map((h) => String.fromCharCode(parseInt(h, 16)))
    .join("");
}
function binaryToHex(bin: string): string {
  return Array.from(bin, (c) =>
    c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"),
  ).join(":");
}

function attr(sdp: string, name: string): string | null {
  const m = new RegExp(`^a=${name}:(.*?)\\r?$`, "m").exec(sdp);
  return m ? m[1] : null;
}

function packSdp(sdp: string): PackedSdp | null {
  if (!/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel/m.test(sdp)) {
    return null;
  }
  if ((sdp.match(/^m=/gm) ?? []).length !== 1) return null;
  const u = attr(sdp, "ice-ufrag");
  const p = attr(sdp, "ice-pwd");
  const fp = attr(sdp, "fingerprint");
  const mid = attr(sdp, "mid");
  const setup = attr(sdp, "setup");
  if (!u || !p || !fp || mid === null) return null;
  const fpMatch = /^(\S+) ([0-9A-Fa-f:]+)$/.exec(fp);
  if (!fpMatch) return null;
  if (setup !== "actpass" && setup !== "active") return null;
  const c: [string, number, number][] = [];
  for (const line of sdp.split(/\r?\n/)) {
    const m = /^a=candidate:\S+ 1 udp (\d+) (\S+) (\d+) typ host\b/.exec(line);
    if (m) c.push([m[2], Number(m[3]), Number(m[1])]);
  }
  const packed: PackedSdp = {
    u,
    p,
    f: toBase64Url(hexToBinary(fpMatch[2])),
    m: mid,
    c,
  };
  if (fpMatch[1] !== "sha-256") packed.h = fpMatch[1];
  if (setup === "active") packed.s = 1;
  const max = attr(sdp, "max-message-size");
  if (max && Number(max) !== 262144) packed.z = Number(max);
  return packed;
}

function unpackSdp(p: PackedSdp): string {
  const lines = [
    "v=0",
    "o=- 4611731400430051336 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    `a=group:BUNDLE ${p.m}`,
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    `a=ice-ufrag:${p.u}`,
    `a=ice-pwd:${p.p}`,
    "a=ice-options:trickle",
    `a=fingerprint:${p.h ?? "sha-256"} ${binaryToHex(fromBase64Url(p.f))}`,
    `a=setup:${p.s ? "active" : "actpass"}`,
    `a=mid:${p.m}`,
    "a=sctp-port:5000",
    `a=max-message-size:${p.z ?? 262144}`,
  ];
  p.c.forEach(([addr, port, prio], i) => {
    lines.push(`a=candidate:${i + 1} 1 udp ${prio} ${addr} ${port} typ host`);
  });
  return lines.join("\r\n") + "\r\n";
}

/** Encodes an offer/answer as a short copy-and-paste / QR friendly code. */
export function packSignal(desc: SignalDescription): string {
  const kind = desc.type === "offer" ? "o" : "a";
  const packed = packSdp(desc.sdp);
  if (packed) {
    return `${CODE_PREFIX}.${kind}.${toBase64Url(utf8ToBinary(JSON.stringify(packed)))}`;
  }
  return `${CODE_PREFIX}.${kind}r.${toBase64Url(utf8ToBinary(desc.sdp))}`;
}

/** Decodes a code from `packSignal`. Returns null if it is not valid. */
export function unpackSignal(code: string): SignalDescription | null {
  const m = /^PP1\.(o|a)(r?)\.([A-Za-z0-9_-]+)$/.exec(code.trim());
  if (!m) return null;
  const type: SignalKind = m[1] === "o" ? "offer" : "answer";
  try {
    const text = binaryToUtf8(fromBase64Url(m[3]));
    if (m[2] === "r") {
      return /^v=0/.test(text) && text.length < 20000
        ? { type, sdp: text }
        : null;
    }
    const raw = JSON.parse(text);
    if (
      !isObj(raw) ||
      !isShortString(raw.u, 256) ||
      !isShortString(raw.p, 256) ||
      !isShortString(raw.f, 200) ||
      !isShortString(raw.m, 32) ||
      !Array.isArray(raw.c) ||
      raw.c.length > 16
    ) {
      return null;
    }
    const c: [string, number, number][] = [];
    for (const e of raw.c) {
      if (
        !Array.isArray(e) ||
        !isShortString(e[0], 255) ||
        /\s/.test(e[0]) ||
        !isInt(e[1], 1, 65535) ||
        !isInt(e[2], 0, 4294967295)
      ) {
        return null;
      }
      c.push([e[0], e[1], e[2]]);
    }
    if (
      (raw.h !== undefined &&
        !(isShortString(raw.h, 16) && /^[\w-]+$/.test(raw.h))) ||
      !/^[A-Za-z0-9_-]+$/.test(raw.f) ||
      !/^[\w-]+$/.test(raw.m) ||
      /\s/.test(raw.u) ||
      /\s/.test(raw.p)
    ) {
      return null;
    }
    const packed: PackedSdp = {
      u: raw.u,
      p: raw.p,
      f: raw.f,
      m: raw.m,
      c,
    };
    if (typeof raw.h === "string") packed.h = raw.h;
    if (raw.s === 1) packed.s = 1;
    if (isInt(raw.z, 1, 1 << 30)) packed.z = raw.z;
    return { type, sdp: unpackSdp(packed) };
  } catch {
    return null;
  }
}

/** The path that the phone opens after scanning the projector's QR code. */
export function offerUrl(origin: string, locale: string, code: string): string {
  return `${origin}/${locale}/remote#o=${code}`;
}

/** Extracts a pairing code from a URL fragment, a full URL or a bare code. */
export function extractCode(text: string): string | null {
  const t = text.trim();
  const m = /(PP1\.(?:o|a)r?\.[A-Za-z0-9_-]+)/.exec(t);
  return m ? m[1] : null;
}
