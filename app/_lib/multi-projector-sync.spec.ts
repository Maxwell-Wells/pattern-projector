import {
  ChannelLike,
  FilePayload,
  SyncEndpoint,
  SyncState,
  createThrottle,
  fileIdentity,
  isSyncMessage,
  statesEqual,
} from "@/_lib/multi-projector-sync";

function clone(v: unknown): unknown {
  if (v instanceof ArrayBuffer) return v.slice(0);
  if (Array.isArray(v)) return v.map(clone);
  if (typeof v === "object" && v !== null) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]));
  }
  return v;
}

class FakeBus {
  channels: FakeChannel[] = [];
  channel(): FakeChannel {
    const c = new FakeChannel(this);
    this.channels.push(c);
    return c;
  }
}
class FakeChannel implements ChannelLike {
  listeners: ((e: { data: unknown }) => void)[] = [];
  closed = false;
  constructor(private bus: FakeBus) {}
  postMessage(message: unknown) {
    // Like BroadcastChannel: structured clone, no echo to the sender.
    const copy = clone(message);
    for (const c of this.bus.channels) {
      if (c !== this && !c.closed)
        c.listeners.forEach((l) => l({ data: copy }));
    }
  }
  addEventListener(_: "message", l: (e: { data: unknown }) => void) {
    this.listeners.push(l);
  }
  removeEventListener(_: "message", l: (e: { data: unknown }) => void) {
    this.listeners = this.listeners.filter((x) => x !== l);
  }
  close() {
    this.closed = true;
  }
}

const state = (over: Partial<SyncState> = {}): SyncState => ({
  fileId: "f|1|2",
  transform: [1, 0, 10, 0, 1, 20, 0, 0, 1],
  stitchSettings: { lineCount: 1 },
  visibleLayers: null,
  theme: "Light",
  overlay: {},
  patternScale: "1.00",
  lineThickness: 0,
  svgDpi: null,
  seamCheck: false,
  ...over,
});

test("fileIdentity", () => {
  expect(fileIdentity({ name: "a.pdf", size: 3, lastModified: 4 })).toBe(
    "a.pdf|3|4",
  );
});

test("controller state reaches followers, not itself", () => {
  const bus = new FakeBus();
  const got: SyncState[] = [];
  const own: SyncState[] = [];
  const c = new SyncEndpoint(bus.channel(), "c", true, {
    onState: (s) => own.push(s),
  });
  new SyncEndpoint(bus.channel(), "f", false, { onState: (s) => got.push(s) });
  c.sendState(state());
  expect(got).toHaveLength(1);
  expect(got[0].transform[2]).toBe(10);
  expect(own).toHaveLength(0);
});

test("followers cannot publish state", () => {
  const bus = new FakeBus();
  const got: SyncState[] = [];
  new SyncEndpoint(bus.channel(), "c", true, { onState: (s) => got.push(s) });
  const f = new SyncEndpoint(bus.channel(), "f", false, {});
  f.sendState(state());
  expect(got).toHaveLength(0);
});

test("a controller ignores a rival controller's state", () => {
  const bus = new FakeBus();
  const got: SyncState[] = [];
  new SyncEndpoint(bus.channel(), "c1", true, { onState: (s) => got.push(s) });
  const c2 = new SyncEndpoint(bus.channel(), "c2", true, {});
  c2.sendState(state());
  expect(got).toHaveLength(0);
});

test("stale revisions are dropped; a new controller resets ordering", () => {
  const bus = new FakeBus();
  const got: number[] = [];
  const f = new SyncEndpoint(bus.channel(), "f", false, {
    onState: (s) => got.push(s.transform[2]),
  });
  const msg = (from: string, rev: number, tx: number) => ({
    v: 1,
    from,
    type: "state",
    rev,
    state: state({ transform: [1, 0, tx, 0, 1, 0, 0, 0, 1] }),
  });
  f.receive(msg("c", 2, 2));
  f.receive(msg("c", 1, 1)); // late
  f.receive(msg("c", 2, 99)); // duplicate
  f.receive(msg("c", 3, 3));
  f.receive(msg("c-reloaded", 1, 100));
  expect(got).toEqual([2, 3, 100]);
});

test("hello makes the controller answer; file travels as an ArrayBuffer", () => {
  const bus = new FakeBus();
  const bytes = new Uint8Array([1, 2, 3, 4, 5]);
  const received: FilePayload[] = [];
  const c = new SyncEndpoint(bus.channel(), "c", true, {
    onHello: () => {
      c.sendState(state());
      c.sendFile({
        fileId: "f|1|2",
        name: "pattern.pdf",
        type: "application/pdf",
        lastModified: 2,
        buffer: bytes.buffer.slice(0),
      });
    },
  });
  const f = new SyncEndpoint(bus.channel(), "f", false, {
    onFile: (file) => received.push(file),
  });
  f.hello("p2");
  expect(received).toHaveLength(1);
  expect(received[0].buffer).toBeInstanceOf(ArrayBuffer);
  expect(Array.from(new Uint8Array(received[0].buffer))).toEqual([
    1, 2, 3, 4, 5,
  ]);
  expect(received[0].name).toBe("pattern.pdf");
});

test("need-file reaches the controller only", () => {
  const bus = new FakeBus();
  const asked: string[] = [];
  new SyncEndpoint(bus.channel(), "c", true, {
    onNeedFile: (id) => asked.push(id),
  });
  const f1 = new SyncEndpoint(bus.channel(), "f1", false, {
    onNeedFile: () => asked.push("wrong"),
  });
  f1.needFile("x");
  expect(asked).toEqual(["x"]);
});

test("seam toggles reach every other window", () => {
  const bus = new FakeBus();
  const seen: boolean[] = [];
  const a = new SyncEndpoint(bus.channel(), "a", true, {});
  new SyncEndpoint(bus.channel(), "b", false, {
    onSeam: (on) => seen.push(on),
  });
  new SyncEndpoint(bus.channel(), "c", false, {
    onSeam: (on) => seen.push(on),
  });
  a.sendSeam(true);
  expect(seen).toEqual([true, true]);
});

test("message validation", () => {
  expect(isSyncMessage(null)).toBe(false);
  expect(isSyncMessage({ v: 2, from: "a", type: "hello" })).toBe(false);
  expect(
    isSyncMessage({ v: 1, from: "a", type: "hello", profileId: null }),
  ).toBe(true);
  expect(
    isSyncMessage({
      v: 1,
      from: "a",
      type: "state",
      rev: 1,
      state: { transform: [1, 2] },
    }),
  ).toBe(false);
  expect(
    isSyncMessage({
      v: 1,
      from: "a",
      type: "state",
      rev: 1,
      state: { transform: [1, 0, 0, 0, 1, 0, 0, 0, NaN] },
    }),
  ).toBe(false);
  expect(
    isSyncMessage({ v: 1, from: "a", type: "file", file: { buffer: "x" } }),
  ).toBe(false);
});

test("closed endpoint stops listening", () => {
  const bus = new FakeBus();
  const got: SyncState[] = [];
  const c = new SyncEndpoint(bus.channel(), "c", true, {});
  const f = new SyncEndpoint(bus.channel(), "f", false, {
    onState: (s) => got.push(s),
  });
  f.close();
  c.sendState(state());
  expect(got).toHaveLength(0);
});

test("statesEqual", () => {
  expect(statesEqual(state(), state())).toBe(true);
  expect(statesEqual(state(), state({ theme: "Dark" }))).toBe(false);
  expect(statesEqual(null, state())).toBe(false);
});

test("throttle sends first immediately and the latest value later", () => {
  let t = 0;
  const timers: (() => void)[] = [];
  const sent: number[] = [];
  const th = createThrottle<number>(
    (v) => sent.push(v),
    50,
    () => t,
    (fn) => timers.push(fn),
  );
  th(1);
  t = 10;
  th(2);
  t = 20;
  th(3);
  expect(sent).toEqual([1]);
  t = 60;
  timers.shift()!();
  expect(sent).toEqual([1, 3]);
});
