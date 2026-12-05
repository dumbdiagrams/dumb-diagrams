import { describe, expect, it } from "vitest";

import { shiftBelowChrome } from "./visible-canvas";

const min = { x: 76, y: 112 };

describe("shiftBelowChrome", () => {
  it("brings a page that grew under the toolbar back below it", () => {
    const shift = shiftBelowChrome({ x: 300, y: 130, w: 500, h: 400 }, 1.6, min);
    expect(shift.x).toBe(0);
    expect(shift.y).toBeCloseTo(102);
  });

  it("leaves a page that stays clear alone", () => {
    expect(shiftBelowChrome({ x: 400, y: 400, w: 200, h: 100 }, 1.5, min)).toEqual({ x: 0, y: 0 });
  });

  it("never moves a page further than where it already was", () => {
    // Already panned under the toolbar by hand: zooming must not push it further out of view.
    expect(shiftBelowChrome({ x: 300, y: 40, w: 500, h: 400 }, 1.5, min)).toEqual({ x: 0, y: 100 });
  });
});
