import { describe, expect, it } from "vitest";

import { readableIssue } from "./readable-issue";

const names = new Map([
  ["a-b", "Lambda → DynamoDB"],
  ["c-d", "writes"],
  ["region", "Region"],
  ["aws-lambda", "Lambda"],
  ["dynamodb", "DynamoDB"],
]);

describe("readableIssue", () => {
  it.each([
    [
      "Label of edge a-b overlaps boundary label region",
      "Label of connector “Lambda → DynamoDB” overlaps boundary label “Region”",
    ],
    ["Edge a-b passes through icon of dynamodb", "Connector “Lambda → DynamoDB” passes through icon of “DynamoDB”"],
    ["Edges a-b and c-d cross", "Connectors “Lambda → DynamoDB” and “writes” cross"],
    ["Resources aws-lambda and dynamodb icons overlap", "Resources “Lambda” and “DynamoDB” icons overlap"],
    [
      "Number of edge a-b overlaps label of edge c-d",
      "Number of connector “Lambda → DynamoDB” overlaps label of connector “writes”",
    ],
    ["Edge a-b does not start on icon aws-lambda", "Connector “Lambda → DynamoDB” does not start on icon “Lambda”"],
    ["The region is fine", "The region is fine"],
  ])("%s", (message, expected) => expect(readableIssue(message, names)).toBe(expected));
});
