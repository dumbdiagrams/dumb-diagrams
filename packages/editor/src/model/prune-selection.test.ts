import { parseDgmResult } from "@dumb-diagrams/runtime/dsl";
import { describe, expect, it } from "vitest";

import { pruneSelection } from "./prune-selection";
import type { Selection } from "./types";

const doc = parseDgmResult(`dgm 1
diagram pruned {
  grammar aws
  aws.aws-lambda a
}
`)._unsafeUnwrap();

describe("pruneSelection", () => {
  it("drops items the diagram no longer has", () => {
    const selection: Selection = [
      { kind: "resource", id: "a" },
      { kind: "edge", id: "a-b" },
    ];
    expect(pruneSelection(doc, selection)).toEqual([{ kind: "resource", id: "a" }]);
  });

  it("returns the same selection when everything remains", () => {
    const selection: Selection = [{ kind: "resource", id: "a" }];
    expect(pruneSelection(doc, selection)).toBe(selection);
  });
});
