import { describe, expect, it } from "vitest";

import { parseCatalogDragPayload, parseNoteDragStyle, serializeCatalogDragPayload } from "./catalog-dnd";

describe("catalog drag payloads", () => {
  it("round-trips resource and group drag payloads", () => {
    const resourcePayload = serializeCatalogDragPayload({ type: "aws.aws-lambda", assetKind: "resource" });
    expect(parseCatalogDragPayload(resourcePayload)).toEqual({
      type: "aws.aws-lambda",
      assetKind: "resource",
    });

    const groupPayload = serializeCatalogDragPayload({ type: "aws.vpc", assetKind: "group" });
    expect(parseCatalogDragPayload(groupPayload)).toEqual({
      type: "aws.vpc",
      assetKind: "group",
    });
  });

  it("accepts payloads without assetKind and rejects malformed or invalid payloads", () => {
    expect(parseCatalogDragPayload(JSON.stringify({ type: "cloud-agnostic.server" }))).toEqual({
      type: "cloud-agnostic.server",
      assetKind: undefined,
    });
    expect(parseCatalogDragPayload("not-json")).toBeNull();
    expect(parseCatalogDragPayload("null")).toBeNull();
    expect(parseCatalogDragPayload(JSON.stringify({ type: "" }))).toBeNull();
    expect(parseCatalogDragPayload(JSON.stringify({ type: 42 }))).toBeNull();
    expect(parseCatalogDragPayload(JSON.stringify({ type: "aws.vpc", assetKind: "edge" }))).toBeNull();
  });
});

describe("parseNoteDragStyle", () => {
  it("accepts lowercase hyphenated note styles and rejects empty or unsafe values", () => {
    expect(parseNoteDragStyle("paper")).toBe("paper");
    expect(parseNoteDragStyle("callout")).toBe("callout");
    expect(parseNoteDragStyle("sticky-note")).toBe("sticky-note");
    expect(parseNoteDragStyle("")).toBeNull();
    expect(parseNoteDragStyle("Paper")).toBeNull();
    expect(parseNoteDragStyle("paper<script>")).toBeNull();
  });
});
