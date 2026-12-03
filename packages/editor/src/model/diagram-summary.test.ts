import { describe, expect, it } from "vitest";

import { diagramSummary } from "./diagram-summary";

const diagram = (body: string) => `diagram sample {
  grammar aws
${body}
}
`;

describe("diagramSummary", () => {
  it("tells an empty canvas from a filled one", () => {
    expect(diagramSummary(diagram(""))).toBe("Empty canvas");
    expect(diagramSummary(diagram('  aws.dynamodb orders "Orders"'))).toBe("1 item: Orders");
  });

  it("says when the source cannot be read", () => {
    expect(diagramSummary("diagram {")).toBe("Unfinished source");
  });
});
