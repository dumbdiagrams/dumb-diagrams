import { describe, expect, it } from "vitest";

import { numberDuplicates } from "./number-duplicates";

describe("numberDuplicates", () => {
  it("numbers repeats and leaves entries with their own detail alone", () => {
    expect(
      numberDuplicates([
        ["Untitled Diagram", ""],
        ["Untitled Diagram", ""],
        ["Orders", "orders.dgm"],
        ["Orders", "orders-copy.dgm"],
        ["Untitled Diagram", ""],
      ]),
    ).toEqual(["Untitled Diagram", "Untitled Diagram (2)", "Orders", "Orders", "Untitled Diagram (3)"]);
  });
});
