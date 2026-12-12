import { describe, expect, test } from "@jest/globals";
import { encodeQr, qrCapacity } from "./qr";

describe("encodeQr", () => {
  test("version 1 is 21 modules with finder patterns and timing", () => {
    const m = encodeQr("HELLO");
    expect(m.length).toBe(21);
    // Top-left finder: solid 7x7 ring.
    for (let i = 0; i < 7; i++) {
      expect(m[0][i]).toBe(true);
      expect(m[6][i]).toBe(true);
      expect(m[i][0]).toBe(true);
      expect(m[i][6]).toBe(true);
    }
    expect(m[3][3]).toBe(true);
    expect(m[1][1]).toBe(false);
    // Timing pattern.
    for (let i = 8; i < 13; i++) expect(m[6][i]).toBe(i % 2 === 0);
    // Dark module.
    expect(m[13][8]).toBe(true);
  });

  test("grows with the payload and is deterministic", () => {
    const a = encodeQr("x".repeat(100));
    expect(a.length).toBeGreaterThan(21);
    expect(encodeQr("x".repeat(100))).toEqual(a);
    expect(a.length % 4).toBe(1);
  });

  test("level L is no larger than level M", () => {
    const text = "https://example.com/en/calibrate?project=abc&piece=def";
    expect(encodeQr(text, "L").length).toBeLessThanOrEqual(
      encodeQr(text, "M").length,
    );
  });

  test("rejects payloads that do not fit", () => {
    expect(() => encodeQr("x".repeat(qrCapacity("M") + 1), "M")).toThrow();
    expect(() => encodeQr("x".repeat(qrCapacity("M")), "M")).not.toThrow();
  });

  test("encodes multi-byte characters", () => {
    expect(() => encodeQr("Ärmel ↑ 袖")).not.toThrow();
  });
});
