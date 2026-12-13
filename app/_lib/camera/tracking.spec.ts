import { extractTemplate, matchTemplate } from "./tracking";
import { Gray, makeGray, sampleBilinear } from "./gray";

function texture(w: number, h: number): Gray {
  const g = makeGray(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      g.data[y * w + x] =
        128 + 60 * Math.sin(x * 0.31 + y * 0.17) * Math.cos(y * 0.23 - x * 0.05) + 30 * Math.sin(x * 0.9) * Math.sin(y * 0.7);
    }
  }
  return g;
}

function shifted(src: Gray, dx: number, dy: number): Gray {
  const g = makeGray(src.width, src.height);
  for (let y = 0; y < g.height; y++) {
    for (let x = 0; x < g.width; x++) {
      g.data[y * g.width + x] = sampleBilinear(src, x - dx, y - dy);
    }
  }
  return g;
}

describe("template tracking", () => {
  it("follows a shifted texture patch to sub-pixel accuracy", () => {
    const a = texture(200, 150);
    const tpl = extractTemplate(a, 100, 70, 12);
    expect(tpl).not.toBeNull();
    const b = shifted(a, 4.4, -3.3);
    const m = matchTemplate(b, tpl!, 100, 70, 10);
    expect(m).not.toBeNull();
    expect(Math.abs(m!.position.x - 104.4)).toBeLessThan(0.3);
    expect(Math.abs(m!.position.y - 66.7)).toBeLessThan(0.3);
    expect(m!.score).toBeGreaterThan(0.95);
  });

  it("gives a low score when the patch is gone", () => {
    const a = texture(200, 150);
    const tpl = extractTemplate(a, 100, 70, 12)!;
    const flat = makeGray(200, 150).data.fill(100);
    const g = { width: 200, height: 150, data: flat };
    const m = matchTemplate(g, tpl, 100, 70, 6);
    expect(m!.score).toBeLessThan(0.5);
  });

  it("refuses a flat template or one near the border", () => {
    const flat = makeGray(50, 50);
    expect(extractTemplate(flat, 25, 25, 5)).toBeNull();
    expect(extractTemplate(texture(50, 50), 3, 3, 12)).toBeNull();
  });
});
