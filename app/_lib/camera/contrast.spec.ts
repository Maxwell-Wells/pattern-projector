import { lineColourFilter, sampleFabric, suggestLineColour } from "./contrast";

function frame(w: number, h: number, rgb: number[], noise = 0) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const n = noise ? ((i * 7919) % 100) / 100 * noise - noise / 2 : 0;
    d[i * 4] = rgb[0] + n;
    d[i * 4 + 1] = rgb[1] + n;
    d[i * 4 + 2] = rgb[2] + n;
    d[i * 4 + 3] = 255;
  }
  return d;
}

describe("DISP-03 contrast", () => {
  it("samples the median fabric colour inside a region and ignores small outliers", () => {
    const w = 80;
    const h = 60;
    const d = frame(w, h, [20, 30, 90]);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; }
    const s = sampleFabric(d, w, h, null, 1);
    expect(s?.rgb).toEqual([20, 30, 90]);
  });

  it("limits sampling to the polygon", () => {
    const w = 40;
    const h = 40;
    const d = frame(w, h, [200, 0, 0]);
    for (let y = 0; y < h; y++) for (let x = 20; x < w; x++) { const i = (y * w + x) * 4; d[i] = 0; d[i + 1] = 200; }
    const left = [{ x: 0, y: 0 }, { x: 19, y: 0 }, { x: 19, y: 39 }, { x: 0, y: 39 }];
    expect(sampleFabric(d, w, h, left, 1)?.rgb).toEqual([200, 0, 0]);
  });

  it("recommends a bright colour (not red or magenta) on dark navy", () => {
    const s = suggestLineColour({ rgb: [15, 20, 60], texture: 0.02, pixels: 100 });
    expect(["white", "yellow", "green"]).toContain(s.best);
    expect(s.lightFabric).toBe(false);
  });

  it("avoids yellow on a yellow fabric", () => {
    const s = suggestLineColour({ rgb: [240, 220, 40], texture: 0.02, pixels: 100 });
    expect(s.best).not.toBe("yellow");
    expect(["yellow", "green"]).toContain(s.ranking[s.ranking.length - 1].colour);
  });

  it("avoids red on red and flags busy light fabric", () => {
    const s = suggestLineColour({ rgb: [200, 20, 20], texture: 0.2, pixels: 100 });
    expect(s.best).not.toBe("red");
    expect(s.busy).toBe(true);
    const w = suggestLineColour({ rgb: [245, 245, 240], texture: 0.01, pixels: 100 });
    expect(w.lightFabric).toBe(true);
    expect(w.best).not.toBe("white");
  });

  it("produces css filters", () => {
    expect(lineColourFilter("white")).toBe("invert(1)");
    expect(lineColourFilter("green")).toContain("hue-rotate(80deg)");
  });
});
