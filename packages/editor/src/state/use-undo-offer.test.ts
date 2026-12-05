import { describe, expect, it } from "vitest";

import { followOffer } from "./use-undo-offer";

describe("followOffer", () => {
  const offer = { tabId: "a", before: "one" };

  it("waits for the change, then lasts while it is the latest", () => {
    expect(followOffer(offer, "a", "one")).toEqual(offer);
    const made = followOffer(offer, "a", "two")!;
    expect(followOffer(made, "a", "two")).toEqual(made);
  });

  it("ends on a further change or on another tab", () => {
    const made = followOffer(offer, "a", "two")!;
    expect(followOffer(made, "a", "three")).toBeNull();
    expect(followOffer(made, "b", "two")).toBeNull();
  });
});
