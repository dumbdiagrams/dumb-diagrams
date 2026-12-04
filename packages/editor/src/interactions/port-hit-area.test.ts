import { describe, expect, it } from "vitest";

import { portHitArea } from "./InteractionOverlay";

const node = { icon: { x: 0, y: 0, w: 48, h: 48 }, label: { x: -8, y: 52, w: 64, h: 18 } };

describe("portHitArea", () => {
  it("grows outward and keeps the same reach into the icon", () => {
    for (const zoom of [1, 0.6, 0.25]) {
      const north = portHitArea(node, "n", { x: 24, y: 0 }, zoom);
      expect(north.cy + north.ry).toBeCloseTo(5.5);
      expect(north.cy - north.ry).toBeLessThanOrEqual(-11);
      const east = portHitArea(node, "e", { x: 48, y: 24 }, zoom);
      expect(east.cx - east.rx).toBeCloseTo(48 - 5.5);
    }
  });

  it("leaves the name below the icon free to drag", () => {
    const south = portHitArea(node, "s", { x: 24, y: 48 }, 1);
    expect(south.cy + south.ry).toBeCloseTo(48 + 5.5);
  });

  it("does not let neighbouring ports on a side overlap", () => {
    expect(portHitArea(node, "n", { x: 24, y: 0 }, 1).rx).toBe(6);
  });
});
