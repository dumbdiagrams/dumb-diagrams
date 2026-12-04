import { parseDgmResult } from "@dumb-diagrams/runtime/dsl";
import { describe, expect, it } from "vitest";

import { describeSelection, selectedItems, sharedValue, unselectedContents } from "./selection-summary";

const doc = parseDgmResult(`dgm 1
diagram shared {
  grammar aws
  aws.cloud box "Box" {
    aws.lambda a "A"
  }
  aws.lambda b "B"
  a -> b { label "calls" }
}`)._unsafeUnwrap();

describe("selection summary", () => {
  it("sorts the selection by kind and ignores ids that are gone", () => {
    const items = selectedItems(doc, [
      { kind: "resource", id: "a" },
      { kind: "resource", id: "b" },
      { kind: "group", id: "box" },
      { kind: "edge", id: doc.edges[0]!.id },
      { kind: "annotation", id: "deleted" },
    ]);
    expect(describeSelection(items)).toBe("2 services · 1 boundary · 1 connector");
  });

  it("lists what sits inside selected boundaries without being selected", () => {
    const box = { kind: "group" as const, id: "box" };
    const outside = { kind: "resource" as const, id: "b" };
    expect(unselectedContents(doc, [box, outside])).toEqual([{ kind: "resource", id: "a" }]);
    expect(unselectedContents(doc, [box, { kind: "resource", id: "a" }])).toEqual([]);
    expect(unselectedContents(doc, [outside])).toEqual([]);
  });

  it("reports a value only when every item has it", () => {
    expect(sharedValue([{ hidden: false }, { hidden: false }], (item) => item.hidden)).toBe(false);
    expect(sharedValue([{ hidden: false }, { hidden: true }], (item) => item.hidden)).toBeNull();
    expect(sharedValue([], () => true)).toBeNull();
  });
});
