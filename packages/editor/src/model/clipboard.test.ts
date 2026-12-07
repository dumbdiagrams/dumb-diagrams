import { DIAGRAM_LIMITS, getDefaultView } from "@dumb-diagrams/runtime/core";
import { parseDgmResult } from "@dumb-diagrams/runtime/dsl";
import { layoutDocument } from "@dumb-diagrams/runtime/layout";
import { createAsyncDocsFixture } from "@dumb-diagrams/runtime/test-fixtures";
import { describe, expect, it } from "vitest";

import { duplicateSelectionResult, pasteClipboardResult, serializeClipboardResult } from "./clipboard";
import type { Selection } from "./types";

/** No view block: every position comes from automatic layout. */
const automatic = () =>
  parseDgmResult(`dgm 1
diagram copies {
  grammar aws
  flow lr
  cloud-agnostic.client sensors
  aws.cloud cloud "AWS Cloud" {
    aws.aws-iot-core iot
    aws.aws-lambda normalize
  }
  sensors -> iot { id e1 }
  iot -> normalize { id e2 }
}
`)._unsafeUnwrap();

const iotAndLambda: Selection = [
  { kind: "resource", id: "iot" },
  { kind: "resource", id: "normalize" },
];

const cornerOf = (layout: ReturnType<typeof layoutDocument>, id: string) => {
  const { x, y } = layout.nodes.find((node) => node.id === id)!.obstacle;
  return { x: Math.round(x), y: Math.round(y) };
};

describe("pure clipboard model APIs", () => {
  it("round trips a selection without mutating the source document", () => {
    const source = createAsyncDocsFixture();
    const before = structuredClone(source);
    const serialized = serializeClipboardResult(source, [{ kind: "resource", id: "client" }]);

    expect(serialized.isOk()).toBe(true);
    if (serialized.isErr()) return;
    const pasted = pasteClipboardResult(source, serialized.value, { x: 600, y: 600 });

    expect(pasted.isOk()).toBe(true);
    expect(source).toEqual(before);
    if (pasted.isErr()) return;
    expect(pasted.value.selection).toContainEqual(expect.objectContaining({ kind: "resource" }));
    expect(pasted.value.doc.resources).toHaveLength(source.resources.length + 1);
  });

  it("reports duplicate-selection limits without throwing or mutating the document", () => {
    const doc = createAsyncDocsFixture();
    doc.annotations = Array.from({ length: DIAGRAM_LIMITS.clipboardItems + 1 }, (_, index) => ({
      id: `note-${index}`,
      text: "Note",
      style: "paper" as const,
    }));
    const before = structuredClone(doc);
    const result = duplicateSelectionResult(
      doc,
      doc.annotations.map(({ id }) => ({ kind: "annotation", id })),
      layoutDocument(createAsyncDocsFixture()),
    );
    expect(result.isErr() && result.error.code).toBe("clipboard-object-limit");
    expect(doc).toEqual(before);
  });

  it("duplicates items without saved positions clear of their originals, keeping their arrangement", () => {
    const doc = automatic();
    const layout = layoutDocument(doc);
    for (const selection of [iotAndLambda, [...iotAndLambda].reverse()]) {
      const copy = duplicateSelectionResult(doc, selection, layout)._unsafeUnwrap();
      const places = getDefaultView(copy.doc).places;
      const [iot, normalize] = ["iot", "normalize"].map((id) => {
        const original = cornerOf(layout, id);
        return { x: places[`${id}-2`]!.x! - original.x, y: places[`${id}-2`]!.y! - original.y };
      });
      expect(Math.abs(iot!.x - normalize!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(iot!.y - normalize!.y)).toBeLessThanOrEqual(1);
      const size = layout.nodes.find((node) => node.id === "iot")!.obstacle;
      expect(Math.abs(iot!.x) >= size.w || Math.abs(iot!.y) >= size.h).toBe(true);
    }
  });

  it("pastes items without saved positions in their drawn arrangement, top-left at the target", () => {
    const doc = automatic();
    const layout = layoutDocument(doc);
    const selection: Selection = [
      { kind: "resource", id: "normalize" },
      { kind: "resource", id: "sensors" },
    ];
    const payload = serializeClipboardResult(doc, selection, layout)._unsafeUnwrap();
    const pasted = pasteClipboardResult(doc, payload, { x: 1000, y: 800 })._unsafeUnwrap();
    const places = getDefaultView(pasted.doc).places;
    const copies = pasted.selection.map((item) => places[item.id]!);

    // The copied cloud around `normalize` is part of the arrangement.
    const cloud = places["cloud-2"]!;
    expect(Math.min(...copies.map((place) => place.x!), cloud.x!)).toBe(1000);
    expect(Math.min(...copies.map((place) => place.y!), cloud.y!)).toBe(800);
    const apart = cornerOf(layout, "normalize").x - cornerOf(layout, "sensors").x;
    expect(Math.abs(places["normalize-2"]!.x! - places["sensors-2"]!.x! - apart)).toBeLessThanOrEqual(1);
  });

  it("keeps duplicates inside the boundary they came from instead of copying it", () => {
    const doc = automatic();
    const copy = duplicateSelectionResult(doc, iotAndLambda, layoutDocument(doc))._unsafeUnwrap();

    expect(copy.doc.groups).toHaveLength(1);
    expect(copy.doc.groups[0]!.children).toEqual(["iot", "normalize", "iot-2", "normalize-2"]);
    expect(copy.doc.resources.find((resource) => resource.id === "iot-2")?.parent).toBe("cloud");
    expect(copy.selection.map((item) => item.id)).toEqual(["iot-2", "normalize-2", "e2-2"]);
  });

  it("duplicates a nested boundary beside the original, inside the same parent", () => {
    const doc = createAsyncDocsFixture();
    const nested = doc.groups.find((group) => group.parent)!;
    const copy = duplicateSelectionResult(doc, [{ kind: "group", id: nested.id }], layoutDocument(doc))._unsafeUnwrap();
    const copied = copy.selection.find((item) => item.kind === "group")!;

    expect(copy.doc.groups.find((group) => group.id === copied.id)?.parent).toBe(nested.parent);
    expect(copy.doc.groups.find((group) => group.id === nested.parent)?.children).toContain(copied.id);
  });

  it("returns stable errors for malformed and oversized payloads", () => {
    const doc = createAsyncDocsFixture();
    const malformed = pasteClipboardResult(doc, "{", { x: 0, y: 0 });
    expect(malformed.isErr() && malformed.error.code).toBe("clipboard-invalid-json");

    const oversized = pasteClipboardResult(doc, "x".repeat(DIAGRAM_LIMITS.clipboardBytes + 1), { x: 0, y: 0 });
    expect(oversized.isErr() && oversized.error.code).toBe("clipboard-too-large");
    expect(doc).toEqual(createAsyncDocsFixture());
  });

  it("rejects malformed structured clipboard members without changing the document", () => {
    const doc = createAsyncDocsFixture();
    const result = pasteClipboardResult(
      doc,
      JSON.stringify({
        type: "dumb-diagrams/clipboard",
        resources: [{ resource: { id: 42 } }],
      }),
      { x: 0, y: 0 },
    );

    expect(result.isErr() && result.error.code).toBe("clipboard-invalid-resource");
    expect(doc).toEqual(createAsyncDocsFixture());
  });

  it("round-trips boundary style 'none' and resource hideService label settings", () => {
    const doc = createAsyncDocsFixture();
    const group = doc.groups.find((candidate) => candidate.id === "use1")!;
    group.style = "none";
    const client = doc.resources.find((candidate) => candidate.id === "client")!;
    client.label = { ...client.label, hideService: true };

    const serialized = serializeClipboardResult(doc, [
      { kind: "group", id: "use1" },
      { kind: "resource", id: "client" },
    ]);
    expect(serialized.isOk()).toBe(true);
    if (serialized.isErr()) return;

    const pasted = pasteClipboardResult(doc, serialized.value, { x: 640, y: 640 });
    expect(pasted.isOk()).toBe(true);
    if (pasted.isErr()) return;

    const pastedGroupId = pasted.value.selection.find((item) => item.kind === "group")?.id;
    const pastedClientId = pasted.value.selection.find(
      (item) => item.kind === "resource" && item.id.startsWith("client"),
    )?.id;
    expect(pasted.value.doc.groups.find((candidate) => candidate.id === pastedGroupId)?.style).toBe("none");
    expect(pasted.value.doc.resources.find((candidate) => candidate.id === pastedClientId)?.label.hideService).toBe(
      true,
    );
  });
});
