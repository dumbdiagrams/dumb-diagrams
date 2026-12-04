import { describe, expect, it } from "vitest";

import { createEmptyDocument, type ResourceLabel } from "../core/index.js";
import { layoutDocument } from "./index.js";

function drawn(label: ResourceLabel) {
  const doc = createEmptyDocument("labels");
  doc.resources.push({
    id: "item",
    type: "cloud-agnostic.server",
    label,
    role: "primary",
    props: { iconAsset: "logo" },
  });
  const node = layoutDocument(doc).nodes[0]!;
  return [node.serviceLines ?? [], node.roleLines ?? []];
}

describe("custom icon labels", () => {
  it("draws a main and a secondary label like a catalog resource", () => {
    expect(drawn({ service: "Billing", role: "EU" })).toEqual([["Billing"], ["EU"]]);
    expect(drawn({ service: "Billing", role: "EU", hideService: true })).toEqual([[], ["EU"]]);
    expect(drawn({ service: "Billing", role: "billing" })).toEqual([["Billing"], []]);
  });

  it("names the icon by a lone quoted label, and draws nothing without one", () => {
    expect(drawn({ role: "Billing" })).toEqual([["Billing"], []]);
    expect(drawn({})).toEqual([[], []]);
    expect(drawn({ role: "EU", hideService: true })).toEqual([[], ["EU"]]);
    // "Server" is only the borrowed catalog type, not this icon's name.
    expect(drawn({ service: "Billing", role: "Server" })).toEqual([["Billing"], ["Server"]]);
  });
});
