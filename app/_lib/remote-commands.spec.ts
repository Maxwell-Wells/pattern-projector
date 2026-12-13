import { RemoteCommandContext, runRemoteCommand } from "./remote-commands";

function makeCtx(over: Partial<RemoteCommandContext> = {}) {
  const calls: string[] = [];
  const ctx: RemoteCommandContext = {
    controlsEnabled: true,
    calibrating: false,
    zoomedOut: false,
    magnifying: false,
    lines: {
      next: () => (calls.push("next"), true),
      prev: () => (calls.push("prev"), true),
      cut: () => (calls.push("cut"), true),
      snapshot: () => ({ lines: [], selected: -1 }),
    },
    rotate90: () => calls.push("rotate"),
    flipHorizontal: () => calls.push("flipH"),
    flipVertical: () => calls.push("flipV"),
    resetAndRecenter: () => calls.push("recenter"),
    nudge: (p) => calls.push(`nudge ${p.x.toFixed(1)},${p.y.toFixed(1)}`),
    toggleInvert: () => calls.push("invert"),
    toggleGrid: () => calls.push("grid"),
    toggleMagnify: () => calls.push("magnify"),
    toggleZoomOut: () => calls.push("zoomOut"),
    ...over,
  };
  return { ctx, calls };
}

const now = 10_000;

describe("runRemoteCommand", () => {
  it("runs one handler per command", () => {
    const { ctx, calls } = makeCtx();
    const run = (cmd: Parameters<typeof runRemoteCommand>[0]) =>
      runRemoteCommand(cmd, now, ctx, now);
    expect(run({ type: "rotate" })).toEqual({ ok: true });
    run({ type: "flipH" });
    run({ type: "flipV" });
    run({ type: "recenter" });
    run({ type: "toggleInvert" });
    run({ type: "toggleGrid" });
    run({ type: "magnify" });
    run({ type: "zoomOut" });
    run({ type: "line.next" });
    run({ type: "line.prev" });
    run({ type: "line.cut" });
    run({ type: "nudge", dx: -1, dy: 1, stepMm: 25.4 });
    expect(calls).toEqual([
      "rotate",
      "flipH",
      "flipV",
      "recenter",
      "invert",
      "grid",
      "magnify",
      "zoomOut",
      "next",
      "prev",
      "cut",
      "nudge -96.0,96.0",
    ]);
  });

  it("ignores stale commands and never acts on them", () => {
    const { ctx, calls } = makeCtx();
    expect(
      runRemoteCommand({ type: "rotate" }, now - 60_000, ctx, now),
    ).toEqual({ ok: false, reason: "stale" });
    expect(calls).toEqual([]);
  });

  it("does nothing when the projector turned commands off", () => {
    const { ctx, calls } = makeCtx({ controlsEnabled: false });
    expect(runRemoteCommand({ type: "line.cut" }, now, ctx, now)).toEqual({
      ok: false,
      reason: "disabled",
    });
    expect(calls).toEqual([]);
  });

  it("refuses to move the projection while calibrating", () => {
    const { ctx, calls } = makeCtx({ calibrating: true });
    for (const type of ["rotate", "flipH", "recenter", "toggleGrid"] as const) {
      expect(runRemoteCommand({ type }, now, ctx, now)).toEqual({
        ok: false,
        reason: "calibrating",
      });
    }
    // Colours may still change.
    expect(runRemoteCommand({ type: "toggleInvert" }, now, ctx, now).ok).toBe(
      true,
    );
    expect(calls).toEqual(["invert"]);
  });

  it("mirrors the header's disabled states", () => {
    const zoomed = makeCtx({ zoomedOut: true });
    expect(runRemoteCommand({ type: "rotate" }, now, zoomed.ctx, now)).toEqual({
      ok: false,
      reason: "zoomed",
    });
    expect(runRemoteCommand({ type: "magnify" }, now, zoomed.ctx, now)).toEqual(
      { ok: false, reason: "zoomed" },
    );
    expect(runRemoteCommand({ type: "zoomOut" }, now, zoomed.ctx, now).ok).toBe(
      true,
    );
    const mag = makeCtx({ magnifying: true });
    expect(runRemoteCommand({ type: "zoomOut" }, now, mag.ctx, now).ok).toBe(
      false,
    );
    expect(
      runRemoteCommand(
        { type: "nudge", dx: 1, dy: 0, stepMm: 5 },
        now,
        mag.ctx,
        now,
      ).ok,
    ).toBe(false);
    expect(zoomed.calls).toEqual(["zoomOut"]);
    expect(mag.calls).toEqual([]);
  });

  it("reports when there is no line to act on", () => {
    const { ctx } = makeCtx({
      lines: {
        next: () => false,
        prev: () => false,
        cut: () => false,
        snapshot: () => ({ lines: [], selected: -1 }),
      },
    });
    expect(runRemoteCommand({ type: "line.cut" }, now, ctx, now)).toEqual({
      ok: false,
      reason: "no-line",
    });
    const none = makeCtx({ lines: null });
    expect(runRemoteCommand({ type: "line.next" }, now, none.ctx, now)).toEqual(
      {
        ok: false,
        reason: "unsupported",
      },
    );
  });

  it("refuses to move a locked pattern but still steps lines", () => {
    const { ctx, calls } = makeCtx({ locked: true });
    expect(runRemoteCommand({ type: "rotate" }, now, ctx, now)).toEqual({
      ok: false,
      reason: "locked",
    });
    expect(runRemoteCommand({ type: "line.next" }, now, ctx, now)).toEqual({
      ok: true,
    });
    expect(calls).toEqual(["next"]);
  });
});
