import {
  MAX_COMMAND_AGE_MS,
  MAX_NUDGE_MM,
  REMOTE_COMMAND_TYPES,
  REMOTE_PROTOCOL_VERSION,
  ack,
  command,
  extractCode,
  hello,
  isFresh,
  nudgeOffsetPx,
  offerUrl,
  packSignal,
  parseCommand,
  parseMessage,
  parseMessageJson,
  serialize,
  stateMessage,
  thumbMessage,
  unpackSignal,
  RemoteState,
} from "./remote-protocol";

const state: RemoteState = {
  fileName: "dress.pdf",
  calibrating: false,
  lineCount: 3,
  selectedLine: 1,
  theme: "Dark",
  grid: true,
  magnifying: false,
  zoomedOut: false,
  unit: "CM",
  controlsEnabled: true,
};

describe("messages", () => {
  it("round-trips every message kind through JSON", () => {
    const msgs = [
      hello("remote", "abc"),
      command("abc", 4, { type: "rotate" }, 1000),
      ack(4, false, "stale"),
      ack(5, true),
      stateMessage(state),
      thumbMessage(2, 320, 200, "AAAA"),
    ];
    for (const m of msgs) {
      const r = parseMessageJson(serialize(m));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.message.kind).toBe(m.kind);
    }
  });

  it("round-trips every command type", () => {
    for (const type of REMOTE_COMMAND_TYPES) {
      const cmd =
        type === "nudge" ? { type, dx: 1, dy: 0, stepMm: 5 } : { type };
      expect(parseCommand(cmd)).toEqual(cmd);
    }
  });

  it("rejects foreign, malformed and wrong-version messages", () => {
    expect(parseMessage({ hello: 1 })).toEqual({
      ok: false,
      reason: "foreign",
    });
    expect(parseMessage(null)).toEqual({ ok: false, reason: "foreign" });
    expect(
      parseMessage({ ...hello("host", "x"), v: REMOTE_PROTOCOL_VERSION + 1 }),
    ).toEqual({ ok: false, reason: "version" });
    expect(parseMessage({ ...hello("host", "x"), role: "admin" })).toEqual({
      ok: false,
      reason: "malformed",
    });
    expect(parseMessageJson("not json")).toEqual({
      ok: false,
      reason: "malformed",
    });
    expect(parseMessageJson(42)).toEqual({ ok: false, reason: "malformed" });
  });

  it("rejects unknown and over-large commands", () => {
    expect(parseCommand({ type: "deleteEverything" })).toBeNull();
    expect(parseCommand({ type: "nudge", dx: 1, dy: 0, stepMm: 0 })).toBeNull();
    expect(
      parseCommand({ type: "nudge", dx: 1, dy: 0, stepMm: MAX_NUDGE_MM + 1 }),
    ).toBeNull();
    expect(parseCommand({ type: "nudge", dx: 2, dy: 0, stepMm: 5 })).toBeNull();
    expect(parseCommand({ type: "nudge", dx: 0, dy: 0, stepMm: 5 })).toBeNull();
    expect(
      parseCommand({ type: "nudge", dx: 1, dy: 0, stepMm: Infinity }),
    ).toBeNull();
    expect(
      parseCommand({ type: "nudge", dx: 1, dy: 0, stepMm: "5" }),
    ).toBeNull();
  });

  it("validates state and thumbnails", () => {
    expect(parseMessage({ ...stateMessage(state) }).ok).toBe(true);
    expect(
      parseMessage({ ...stateMessage({ ...state, theme: "Pink" as never }) })
        .ok,
    ).toBe(false);
    expect(
      parseMessage({ ...stateMessage({ ...state, lineCount: -1 }) }).ok,
    ).toBe(false);
    expect(parseMessage(thumbMessage(1, 10, 10, "not base64!!")).ok).toBe(
      false,
    );
    expect(parseMessage(thumbMessage(1, 0, 10, "AAAA")).ok).toBe(false);
    expect(parseMessage(thumbMessage(1, 10, 10, "A".repeat(500_000))).ok).toBe(
      false,
    );
  });
});

describe("freshness", () => {
  it("drops stale commands", () => {
    expect(isFresh(1000, 1000 + MAX_COMMAND_AGE_MS)).toBe(true);
    expect(isFresh(1000, 1000 + MAX_COMMAND_AGE_MS + 1)).toBe(false);
    expect(isFresh(1000 + MAX_COMMAND_AGE_MS + 1, 1000)).toBe(false);
  });
});

describe("nudge", () => {
  it("converts millimetres to CSS pixels", () => {
    const o = nudgeOffsetPx({ dx: 1, dy: -1, stepMm: 25.4 });
    expect(o.x).toBeCloseTo(96);
    expect(o.y).toBeCloseTo(-96);
    expect(nudgeOffsetPx({ dx: 0, dy: 1, stepMm: 10 }).x).toBeCloseTo(0);
  });
});

const chromeOffer = [
  "v=0",
  "o=- 8467203953322841423 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "a=group:BUNDLE 0",
  "a=extmap-allow-mixed",
  "a=msid-semantic: WMS",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "c=IN IP4 0.0.0.0",
  "a=candidate:1 1 udp 2113937151 d3c5b5f8-6c1f-4c0b-8a0e-5b4d6a1f9c11.local 56789 typ host generation 0 ufrag 4Gmx network-cost 999",
  "a=candidate:2 1 udp 2113939711 192.168.1.20 51234 typ host generation 0 ufrag 4Gmx network-cost 999",
  "a=candidate:3 1 tcp 1518280447 192.168.1.20 9 typ host tcptype active generation 0 ufrag 4Gmx network-cost 999",
  "a=ice-ufrag:4Gmx",
  "a=ice-pwd:Zk3pLq0vV7n1y0Q8wXr2sT9u",
  "a=ice-options:trickle",
  "a=fingerprint:sha-256 AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:FF",
  "a=setup:actpass",
  "a=mid:0",
  "a=sctp-port:5000",
  "a=max-message-size:262144",
  "",
].join("\r\n");

describe("signalling codes", () => {
  it("packs an offer into a short code and rebuilds an equivalent SDP", () => {
    const code = packSignal({ type: "offer", sdp: chromeOffer });
    expect(code.startsWith("PP1.o.")).toBe(true);
    expect(code.length).toBeLessThan(chromeOffer.length);
    const back = unpackSignal(code);
    expect(back?.type).toBe("offer");
    const sdp = back!.sdp;
    expect(sdp).toContain("a=ice-ufrag:4Gmx");
    expect(sdp).toContain("a=ice-pwd:Zk3pLq0vV7n1y0Q8wXr2sT9u");
    expect(sdp).toContain(
      "a=fingerprint:sha-256 AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:FF",
    );
    expect(sdp).toContain("a=setup:actpass");
    expect(sdp).toContain("192.168.1.20 51234 typ host");
    expect(sdp).toContain(".local 56789 typ host");
    expect(sdp).not.toContain("tcp"); // tcp candidates are dropped
    expect(sdp).toContain("m=application 9 UDP/DTLS/SCTP webrtc-datachannel");
    expect(sdp.endsWith("\r\n")).toBe(true);
  });

  it("keeps the answer's active setup role", () => {
    const answer = chromeOffer.replace("a=setup:actpass", "a=setup:active");
    const back = unpackSignal(packSignal({ type: "answer", sdp: answer }));
    expect(back?.type).toBe("answer");
    expect(back!.sdp).toContain("a=setup:active");
  });

  it("carries the whole SDP when it has an unexpected shape", () => {
    const odd = "v=0\r\nm=audio 9 RTP/AVP 0\r\n";
    const code = packSignal({ type: "offer", sdp: odd });
    expect(code.startsWith("PP1.or.")).toBe(true);
    expect(unpackSignal(code)).toEqual({ type: "offer", sdp: odd });
  });

  it("rejects garbage and tampered codes", () => {
    expect(unpackSignal("")).toBeNull();
    expect(unpackSignal("hello")).toBeNull();
    expect(unpackSignal("PP1.o.@@@")).toBeNull();
    expect(unpackSignal("PP1.o.e30")).toBeNull(); // {}
    const code = packSignal({ type: "offer", sdp: chromeOffer });
    expect(unpackSignal(code.slice(0, -4))).toBeNull();
  });

  it("finds a code inside a URL or pasted text", () => {
    const code = packSignal({ type: "offer", sdp: chromeOffer });
    const url = offerUrl("https://example.org", "en", code);
    expect(url).toBe(`https://example.org/en/remote#o=${code}`);
    expect(extractCode(url)).toBe(code);
    expect(extractCode(`  ${code}\n`)).toBe(code);
    expect(extractCode("nothing here")).toBeNull();
  });
});
