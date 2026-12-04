import { describe, expect, it } from "vitest";

import { placeTooltip } from "./HostedExperience";

describe("placeTooltip", () => {
  const viewport = { width: 1200, height: 800 };

  it("centers the tooltip in the viewport when no target rect is found", () => {
    expect(placeTooltip(null, "below", 360, 200, viewport)).toEqual({
      width: 360,
      left: 420,
      top: 300,
    });
  });

  it("places the tooltip to the right of a left-side drawer when room allows", () => {
    const rect = { left: 48, top: 80, right: 360, bottom: 700 };
    expect(placeTooltip(rect, "right", 360, 200, viewport)).toEqual({
      width: 360,
      left: 376,
      top: 96,
    });
  });

  it("places the tooltip to the left of a right-side panel when room allows", () => {
    const rect = { left: 820, top: 80, right: 1180, bottom: 700 };
    expect(placeTooltip(rect, "left", 360, 200, viewport)).toEqual({
      width: 360,
      left: 444,
      top: 96,
    });
  });

  it("falls back below or above and clamps within viewport margins when side placement cannot fit", () => {
    // Near the right edge so 'right' cannot fit; fits below instead.
    const topRight = { left: 900, top: 40, right: 1150, bottom: 100 };
    expect(placeTooltip(topRight, "right", 360, 200, viewport)).toEqual({
      width: 360,
      left: 824, // clamped to 1200 - 360 - 16
      top: 114,
    });

    // Near the bottom edge so 'below' overflows and flips above the target.
    const nearBottom = { left: 100, top: 680, right: 260, bottom: 760 };
    expect(placeTooltip(nearBottom, "below", 360, 200, viewport)).toEqual({
      width: 360,
      left: 100,
      top: 466, // 680 - 200 - 14
    });

    // Very short viewport clamps top to the 16px floor.
    expect(
      placeTooltip({ left: 10, top: 50, right: 100, bottom: 150 }, "below", 360, 220, { width: 400, height: 200 }),
    ).toEqual({
      width: 360,
      left: 16,
      top: 16,
    });
  });
});
