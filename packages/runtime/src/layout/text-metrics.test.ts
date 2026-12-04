import { describe, expect, it } from "vitest";

import { estimateTextWidth } from "./text-metrics.js";

describe("Unicode-aware text metrics", () => {
  it("preserves the historical Latin estimate", () => {
    expect(estimateTextWidth("static content", 11)).toBe("static content".length * 11 * 0.55);
  });

  it("uses conservative wide-glyph metrics without counting combining marks twice", () => {
    expect(estimateTextWidth("漢".repeat(120), 12)).toBe(1512);
    expect(estimateTextWidth(String.fromCodePoint(0x20000).repeat(120), 12)).toBe(1512);
    expect(estimateTextWidth(`漢${String.fromCodePoint(0x30000)}a`, 12)).toBeCloseTo((2 * 1.05 + 0.55) * 12);
    expect(estimateTextWidth("e\u0301", 12)).toBeCloseTo(12 * 0.55);
  });

  it("keeps mixed-direction labels bounded by every script run", () => {
    const mixed = "مرحبا 漢字 e\u0301";
    expect(estimateTextWidth(mixed, 12)).toBeGreaterThan("مرحبا 漢字 e\u0301".length * 12 * 0.55);
  });
});
