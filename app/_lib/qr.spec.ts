import {
  encodeQr,
  qrByteCapacity,
  qrCapacity,
  rsDivisor,
  rsRemainder,
} from "./qr";

describe("qr encoder", () => {
  it("computes the Reed-Solomon codewords of the ISO HELLO WORLD example", () => {
    // Version 1-M: 16 data codewords, 10 error correction codewords.
    const data = [
      32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17,
    ];
    expect(rsRemainder(data, rsDivisor(10))).toEqual([
      196, 35, 39, 119, 235, 215, 231, 226, 93, 23,
    ]);
  });

  it("picks the smallest version that fits", () => {
    expect(encodeQr("hello", "L").length).toBe(21); // version 1
    const cap1 = qrByteCapacity(1, "L");
    expect(cap1).toBe(17);
    expect(encodeQr("a".repeat(cap1), "L").length).toBe(21);
    expect(encodeQr("a".repeat(cap1 + 1), "L").length).toBe(25); // version 2
  });

  it("matches the published byte capacities", () => {
    expect(qrByteCapacity(40, "L")).toBe(2953);
    expect(qrByteCapacity(40, "H")).toBe(1273);
    expect(qrByteCapacity(10, "M")).toBe(213);
  });

  it("draws finder patterns, timing patterns and the dark module", () => {
    const m = encodeQr("pattern projector", "M");
    const n = m.length;
    for (const [ox, oy] of [
      [0, 0],
      [n - 7, 0],
      [0, n - 7],
    ]) {
      expect(m[oy][ox]).toBe(true);
      expect(m[oy + 3][ox + 3]).toBe(true);
      expect(m[oy + 1][ox + 1]).toBe(false);
      expect(m[oy][ox + 6]).toBe(true);
      expect(m[oy + 6][ox + 6]).toBe(true);
    }
    for (let i = 8; i < n - 8; i++) {
      expect(m[6][i]).toBe(i % 2 === 0);
      expect(m[i][6]).toBe(i % 2 === 0);
    }
    expect(m[n - 8][8]).toBe(true);
  });

  it("is deterministic and handles UTF-8", () => {
    const a = encodeQr("héllo ✓", "Q");
    expect(encodeQr("héllo ✓", "Q")).toEqual(a);
  });

  it("throws when the text is too long", () => {
    expect(() => encodeQr("a".repeat(3000), "L")).toThrow();
  });

  // Formerly the separate projects (piece label) encoder's tests.
  it("caps the version for small labels", () => {
    const link = "x".repeat(qrCapacity("M", 10));
    expect(encodeQr(link, "M", { maxVersion: 10 }).length).toBe(57);
    expect(() => encodeQr(link + "x", "M", { maxVersion: 10 })).toThrow();
    expect(qrCapacity("M", 10)).toBe(213);
  });

  it("level L is no larger than level M", () => {
    const text = "https://example.com/en/calibrate?project=abc&piece=def";
    expect(encodeQr(text, "L").length).toBeLessThanOrEqual(
      encodeQr(text, "M").length,
    );
  });

  it("encodes multi-byte characters and lone surrogates", () => {
    expect(() => encodeQr("Ärmel ↑ 袖")).not.toThrow();
    expect(() => encodeQr("bad \ud800 surrogate")).not.toThrow();
  });

  it("grows by 4 modules per version", () => {
    const a = encodeQr("x".repeat(100), "M");
    expect(a.length).toBeGreaterThan(21);
    expect(a.length % 4).toBe(1);
  });
});
