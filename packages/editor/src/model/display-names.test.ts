import { describe, expect, it } from "vitest";
import { parseDgmResult } from "@dumb-diagrams/runtime/dsl";

import { displayNames } from "./display-names";

const parsed = parseDgmResult(`diagram names {
  grammar aws
  aws.cloud cloud "AWS Cloud" {
    aws.aws-lambda first
    aws.aws-lambda second
    aws.dynamodb orders "Orders"
  }
  first -> orders { id e1 }
  second -> orders { id e2 label "writes" }
}
`);
if (parsed.isErr()) throw new Error("The sample diagram must parse");
const doc = parsed.value;

describe("display names", () => {
  it("uses the name drawn on the canvas, numbering the ones that would be identical", () => {
    const names = displayNames(doc);
    expect([names.get("cloud"), names.get("first"), names.get("second"), names.get("orders")]).toEqual([
      "AWS Cloud",
      "Lambda (1)",
      "Lambda (2)",
      "Orders",
    ]);
  });

  it("names an unlabelled connector by what it joins", () => {
    const names = displayNames(doc);
    expect(names.get("e1")).toBe("Lambda (1) → Orders");
    expect(names.get("e2")).toBe("writes");
  });
});
