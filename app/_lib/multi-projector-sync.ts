/**
 * Multi-projector sync protocol (CAL-09).
 *
 * Windows of the same origin talk over a BroadcastChannel. The controller
 * (the window opened without a ?projector= parameter) owns the pattern state;
 * followers apply it. The pattern file travels as an ArrayBuffer. Calibration
 * and region data are not part of this protocol: they live in localStorage,
 * per projector profile.
 */

export const SYNC_CHANNEL_NAME = "pattern-projector-multi";
export const SYNC_PROTOCOL_VERSION = 1;

/** Everything a follower needs to show the same pattern, except the file bytes. */
export interface SyncState {
  /** Identifies the file, see fileIdentity(). Null when no file is open. */
  fileId: string | null;
  /** localTransform as 9 numbers, row-major, in table space. */
  transform: number[];
  /** Serialised stitch settings. */
  stitchSettings: unknown;
  /** Keys of the visible layers, or null when the file has no layers (yet). */
  visibleLayers: string[] | null;
  theme: string;
  overlay: unknown;
  patternScale: string;
  lineThickness: number;
  svgDpi: number | null;
  /** Whether the seam-check pattern is showing. */
  seamCheck: boolean;
}

export interface FilePayload {
  fileId: string;
  name: string;
  type: string;
  lastModified: number;
  buffer: ArrayBuffer;
}

interface Envelope {
  v: number;
  /** Sender window id. */
  from: string;
}

export type SyncMessage =
  | (Envelope & { type: "hello"; profileId: string | null })
  | (Envelope & { type: "state"; rev: number; state: SyncState })
  | (Envelope & { type: "file"; file: FilePayload })
  | (Envelope & { type: "need-file"; fileId: string })
  | (Envelope & { type: "seam"; on: boolean });

export function fileIdentity(file: {
  name: string;
  size: number;
  lastModified: number;
}): string {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

export function newWindowId(): string {
  return `w${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function isSyncMessage(value: unknown): value is SyncMessage {
  if (typeof value !== "object" || value === null) return false;
  const m = value as Partial<SyncMessage>;
  if (m.v !== SYNC_PROTOCOL_VERSION || typeof m.from !== "string") return false;
  switch (m.type) {
    case "hello":
      return true;
    case "state": {
      const s = (m as { state?: SyncState }).state;
      return (
        typeof (m as { rev?: unknown }).rev === "number" &&
        typeof s === "object" &&
        s !== null &&
        Array.isArray(s.transform) &&
        s.transform.length === 9 &&
        s.transform.every((n) => typeof n === "number" && Number.isFinite(n))
      );
    }
    case "file": {
      const f = (m as { file?: FilePayload }).file;
      return (
        typeof f === "object" &&
        f !== null &&
        typeof f.fileId === "string" &&
        typeof f.name === "string" &&
        f.buffer instanceof ArrayBuffer
      );
    }
    case "need-file":
      return typeof (m as { fileId?: unknown }).fileId === "string";
    case "seam":
      return typeof (m as { on?: unknown }).on === "boolean";
    default:
      return false;
  }
}

export function statesEqual(a: SyncState | null, b: SyncState | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Minimal slice of BroadcastChannel so tests can inject a fake. */
export interface ChannelLike {
  postMessage(message: unknown): void;
  addEventListener(
    type: "message",
    listener: (e: { data: unknown }) => void,
  ): void;
  removeEventListener(
    type: "message",
    listener: (e: { data: unknown }) => void,
  ): void;
  close(): void;
}

export interface SyncHandlers {
  /** A newer controller state arrived. */
  onState?: (state: SyncState) => void;
  /** A file arrived (follower). */
  onFile?: (file: FilePayload) => void;
  /** Someone joined: the controller should answer with state and file. */
  onHello?: (from: string, profileId: string | null) => void;
  /** A follower is missing a file: the controller should send it. */
  onNeedFile?: (fileId: string) => void;
  onSeam?: (on: boolean) => void;
}

/**
 * One window's end of the protocol. Followers ignore state that is older than
 * what they have already applied (by revision), and state from windows other
 * than the controller they have locked onto.
 */
export class SyncEndpoint {
  private rev = 0;
  private lastAppliedRev = -1;
  private controllerId: string | null = null;
  private listener: (e: { data: unknown }) => void;

  constructor(
    private channel: ChannelLike,
    readonly windowId: string,
    private isController: boolean,
    private handlers: SyncHandlers,
  ) {
    this.listener = (e) => this.receive(e.data);
    channel.addEventListener("message", this.listener);
  }

  setHandlers(handlers: SyncHandlers) {
    this.handlers = handlers;
  }

  close() {
    this.channel.removeEventListener("message", this.listener);
    this.channel.close();
  }

  private send(
    message: { type: SyncMessage["type"] } & Record<string, unknown>,
  ) {
    this.channel.postMessage({
      v: SYNC_PROTOCOL_VERSION,
      from: this.windowId,
      ...message,
    });
  }

  hello(profileId: string | null) {
    this.send({ type: "hello", profileId });
  }

  sendState(state: SyncState) {
    if (!this.isController) return;
    this.rev += 1;
    this.send({ type: "state", rev: this.rev, state });
  }

  sendFile(file: FilePayload) {
    if (!this.isController) return;
    this.send({ type: "file", file });
  }

  needFile(fileId: string) {
    this.send({ type: "need-file", fileId });
  }

  sendSeam(on: boolean) {
    this.send({ type: "seam", on });
  }

  receive(data: unknown) {
    if (!isSyncMessage(data) || data.from === this.windowId) return;
    switch (data.type) {
      case "hello":
        if (this.isController)
          this.handlers.onHello?.(data.from, data.profileId);
        break;
      case "need-file":
        if (this.isController) this.handlers.onNeedFile?.(data.fileId);
        break;
      case "state":
        if (this.isController) return; // Only one controller: ignore rivals.
        if (this.controllerId !== null && this.controllerId !== data.from) {
          // A different controller started (e.g. it was reloaded): follow it
          // from its first message on.
          this.lastAppliedRev = -1;
        }
        this.controllerId = data.from;
        if (data.rev <= this.lastAppliedRev) return;
        this.lastAppliedRev = data.rev;
        this.handlers.onState?.(data.state);
        break;
      case "file":
        if (this.isController) return;
        this.handlers.onFile?.(data.file);
        break;
      case "seam":
        this.handlers.onSeam?.(data.on);
        break;
    }
  }
}

/**
 * Coalesces rapid updates (dragging a pattern): the first call goes out
 * immediately, then at most one more per interval with the latest value.
 */
export function createThrottle<T>(
  send: (value: T) => void,
  intervalMs: number,
  now: () => number = Date.now,
  schedule: (fn: () => void, ms: number) => unknown = setTimeout,
): (value: T) => void {
  let last = -Infinity;
  let pending: { value: T } | null = null;
  let timer: unknown = null;
  const flush = () => {
    timer = null;
    if (pending) {
      const { value } = pending;
      pending = null;
      last = now();
      send(value);
    }
  };
  return (value: T) => {
    const elapsed = now() - last;
    if (elapsed >= intervalMs && timer === null) {
      last = now();
      send(value);
    } else {
      pending = { value };
      if (timer === null) {
        timer = schedule(flush, Math.max(0, intervalMs - elapsed));
      }
    }
  };
}
