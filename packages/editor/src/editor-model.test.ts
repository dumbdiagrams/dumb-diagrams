import type { DiagramDocument } from "@dumb-diagrams/runtime/core";
import { describe, expect, it } from "vitest";

import { getDefaultView } from "@dumb-diagrams/runtime/core";
import { createAsyncDocsFixture } from "@dumb-diagrams/runtime/test-fixtures";
import { getCatalogEntry } from "@dumb-diagrams/runtime/catalog";
import { parseDgmResult, printDgm } from "@dumb-diagrams/runtime/dsl";
import { layoutDocument } from "@dumb-diagrams/runtime/layout";
import { compileDiagram } from "@dumb-diagrams/runtime/render";
import { normalizeOrthogonalRoute } from "@dumb-diagrams/runtime/route";
import { getAnnotationBounds } from "@dumb-diagrams/runtime/render";
import { GROUP_STYLES } from "@dumb-diagrams/runtime/grammar-aws";

import { compileDiagramSource } from "./diagram-compiler.js";

import {
  addAnnotation,
  addText,
  annotationSize,
  annotationStyle,
  arrangeByFlow,
  clearView,
  deleteSelection,
  isSelected,
  MAX_EDGE_STEP,
  moveSelection,
  needsAutoFix,
  primarySelection,
  reconnectEdge,
  renameGroup,
  renameResource,
  resourceIconSize,
  sendToBack,
  sendToFront,
  setEdgeBadgePosition,
  setEdgeLabelPosition,
  setAnnotationStyle,
  setGroupLabelPosition,
  setGroupIconHidden,
  setBoundaryAppearance,
  setPlace,
  setResourceLabelPosition,
  setResourceMainLabel,
  setResourceMainLabelHidden,
  setResourcesMainLabelHidden,
  setSize,
  toggleSelectionItem,
  updateTextFormat,
  setGroupPlace,
  setGroupBounds,
  fitGroupToContents,
  removeSelectionPreservingGroupContents,
  setRoute,
  setResourceIconSize,
  swapResourceType,
  setTitle,
  swapEdgeDirection,
  updateEdge,
  updateEdgePreservingLayout,
} from "./editor-model.js";
import { addGroupResult, addResourceResult, canPlaceCatalogEntry } from "./model/catalog-placement.js";
import { pasteClipboardResult, serializeClipboardResult } from "./model/clipboard.js";
import {
  canGroupSelection,
  dragSelection,
  groupingBlocker,
  ungroupSelection,
  ungroupTargets,
  groupSelection,
  reparentPreservingAbsolutePosition,
  ungroup,
} from "./model/grouping.js";

const parseDgm = (source: string) => parseDgmResult(source)._unsafeUnwrap();

describe("editor commands", () => {
  it.each([6, 8.5, 13.25, 64, 96])(
    "preserves custom font size %s through source and clipboard round-trips",
    (fontSize) => {
      const original = createAsyncDocsFixture();
      const added = addAnnotation(original, "Custom size", { x: 80, y: 80 }, "code");
      const formatted = updateTextFormat(added.doc, added.id, { fontSize });
      expect(formatted.annotations.find((note) => note.id === added.id)?.fontSize).toBe(fontSize);
      expect(parseDgm(printDgm(formatted)).annotations.find((note) => note.id === added.id)?.fontSize).toBe(fontSize);

      const serialized = serializeClipboardResult(formatted, [{ kind: "annotation", id: added.id }])._unsafeUnwrap();
      const pasted = pasteClipboardResult(original, serialized, { x: 400, y: 400 })._unsafeUnwrap();
      const pastedId = pasted.selection.find((item) => item.kind === "annotation")?.id;
      expect(pasted.doc.annotations.find((note) => note.id === pastedId)?.fontSize).toBe(fontSize);
    },
  );

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, 5.9, 96.1])(
    "keeps the annotation unchanged for invalid font size %s",
    (fontSize) => {
      const added = addAnnotation(createAsyncDocsFixture(), "Keep this size", { x: 80, y: 80 }, "code");
      expect(updateTextFormat(added.doc, added.id, { fontSize })).toBe(added.doc);
    },
  );

  it("resizes annotation placements and preserves card formatting", () => {
    const doc = createAsyncDocsFixture();
    const added = addAnnotation(doc, "const job = await queue.receive();", { x: 80, y: 80 }, undefined, "code");
    const resized = setSize(added.doc, added.id, 620, 320);
    expect(getDefaultView(resized).annotations?.[added.id]).toMatchObject({ w: 620, h: 320 });
    expect(getDefaultView(resized).places[added.id]).toBeUndefined();
    const formatted = updateTextFormat(resized, added.id, {
      font: "mono",
      fontSize: 20,
      theme: "code",
    });
    expect(formatted.annotations.find((note) => note.id === added.id)).toMatchObject({
      font: "mono",
      fontSize: 20,
      background: "#112d51",
      color: "#d1fae5",
    });
    const roundtrip = parseDgm(printDgm(formatted));
    expect(roundtrip.annotations).toEqual(formatted.annotations);
    getDefaultView(resized).annotations![added.id]!.locked = true;
    expect(setSize(resized, added.id, 900, 500)).toBe(resized);
  });

  it("moves generated annotations from their rendered position", () => {
    const doc = createAsyncDocsFixture();
    doc.annotations.push({ id: "generated", text: "Worker status", anchor: "client", style: "callout" });
    const compiled = compileDiagramSource(printDgm(doc), false);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;
    const bounds = getAnnotationBounds(doc, compiled.layout, "generated")!;
    const moved = moveSelection(doc, [{ kind: "annotation", id: "generated" }], 32, 24, compiled.layout);
    expect(getDefaultView(moved).annotations?.generated).toMatchObject({
      x: Math.round(bounds.x + 32),
      y: Math.round(bounds.y + 24),
    });
  });

  it("keeps selection helpers and missing-target edits predictable", () => {
    const doc = createAsyncDocsFixture();
    const item = { kind: "resource" as const, id: "client" };
    const selection = [item];

    expect(annotationStyle({})).toBe("paper");
    expect(annotationStyle({ style: "code" })).toBe("code");
    expect(annotationSize("callout")).toMatchObject({ w: 280, h: 104 });
    expect(annotationSize("unknown" as never)).toMatchObject({ w: 220, h: 96 });
    expect(primarySelection([])).toBeNull();
    expect(primarySelection(selection)).toEqual(item);
    expect(isSelected(selection, "resource", "client")).toBe(true);
    expect(isSelected(selection, "resource", "missing")).toBe(false);
    expect(toggleSelectionItem(selection, item, false)).toBe(selection);
    expect(toggleSelectionItem(selection, { kind: "group", id: "main" }, false)).toEqual([
      { kind: "group", id: "main" },
    ]);
    expect(toggleSelectionItem(selection, item, true)).toEqual([]);
    expect(toggleSelectionItem(selection, { kind: "group", id: "main" }, true)).toHaveLength(2);

    const locked = structuredClone(doc);
    getDefaultView(locked).places.client = { locked: true };
    getDefaultView(locked).places.main = { locked: true };
    expect(setPlace(locked, "client", 10, 20)).toBe(locked);
    expect(setResourceIconSize(doc, "missing", "small")).toBe(doc);
    expect(setResourceLabelPosition(doc, "missing", "top")).toBe(doc);
    expect(setGroupLabelPosition(doc, "missing", "top-left")).toBe(doc);
    expect(setGroupIconHidden(doc, "missing", true)).toBe(doc);
    expect(setSize(doc, "client", 160, 160)).toBe(doc);
    expect(setSize(locked, "main", 160, 160)).toBe(locked);
    expect(setGroupPlace(doc, "main", 10, 20, 8, 8)).not.toBe(doc);
    expect(sendToFront(doc, "missing")).toBe(doc);
    expect(sendToBack(doc, "missing")).toBe(doc);
    expect(reconnectEdge(doc, "missing", {})).toBe(doc);
    expect(swapEdgeDirection(doc, "missing")).toBe(doc);
  });

  it("limits arrow numbers to the supported 0-99 range", () => {
    const doc = createAsyncDocsFixture();

    expect(updateEdge(doc, "e1", { step: MAX_EDGE_STEP }).edges.find((edge) => edge.id === "e1")?.step).toBe(
      MAX_EDGE_STEP,
    );
    expect(updateEdge(doc, "e1", { step: MAX_EDGE_STEP + 1 })).toBe(doc);
    expect(updateEdge(doc, "e1", { step: -1 })).toBe(doc);
  });

  it("changes connector meaning without rotating the approved layout", () => {
    const doc = createAsyncDocsFixture();
    const edge = doc.edges[0]!;
    edge.kind = "peer";
    const before = layoutDocument(doc);
    const next = updateEdgePreservingLayout(doc, edge.id, { kind: "flow" }, before);
    const after = layoutDocument(next);

    expect(after.groups.map((group) => ({ x: group.bounds.x, y: group.bounds.y }))).toEqual(
      before.groups.map((group) => ({
        x: Math.round(group.bounds.x),
        y: Math.round(group.bounds.y),
      })),
    );
    expect(after.nodes.map((node) => ({ x: node.obstacle.x, y: node.obstacle.y }))).toEqual(
      before.nodes.map((node) => ({
        x: Math.round(node.obstacle.x),
        y: Math.round(node.obstacle.y),
      })),
    );
  });

  it("allows manual catalog items to be staged outside generated containment rules", () => {
    const doc = createAsyncDocsFixture();
    const service = getCatalogEntry("aws.elastic-container-service")!;
    const boundary = getCatalogEntry("aws.vpc")!;

    expect(service.allowedParents).not.toContain("region");
    expect(canPlaceCatalogEntry(doc, service, "use1")).toEqual({ ok: true });
    const placedServiceResult = addResourceResult(doc, service, "use1", { x: 2_000, y: 48 });
    expect(placedServiceResult.isOk()).toBe(true);
    if (placedServiceResult.isErr()) return;
    const placedService = placedServiceResult.value;
    expect(placedService.doc.resources.find((resource) => resource.id === placedService.id)).toMatchObject({
      type: service.type,
      parent: "use1",
    });

    expect(boundary.allowRoot).toBe(false);
    expect(canPlaceCatalogEntry(doc, boundary)).toEqual({ ok: true });
    const placedBoundaryResult = addGroupResult(
      doc,
      "vpc",
      boundary.name,
      undefined,
      { x: 2_000, y: 48 },
      boundary.type,
    );
    expect(placedBoundaryResult.isOk()).toBe(true);
    if (placedBoundaryResult.isErr()) return;
    const placedBoundary = placedBoundaryResult.value;
    expect(placedBoundary.doc.groups.find((group) => group.id === placedBoundary.id)).toMatchObject({
      type: boundary.type,
      parent: undefined,
    });
  });

  it("returns catalog placement failures without mutating the document", () => {
    const doc = createAsyncDocsFixture();
    const service = getCatalogEntry("aws.elastic-container-service")!;
    const group = getCatalogEntry("aws.vpc")!;

    const missingResourceParent = addResourceResult(doc, service, "missing", { x: 40, y: 80 });
    expect(missingResourceParent.isErr()).toBe(true);
    if (missingResourceParent.isOk()) return;
    expect(missingResourceParent.error).toEqual({
      code: "parent-not-found",
      message: "The selected parent group no longer exists.",
    });

    const missingGroupParent = addGroupResult(doc, "vpc", group.name, "missing", { x: 40, y: 80 }, group.type);
    expect(missingGroupParent.isErr()).toBe(true);
    if (missingGroupParent.isOk()) return;
    expect(missingGroupParent.error.code).toBe("parent-not-found");

    const resourceAsGroup = addGroupResult(doc, "logical", service.name, undefined, { x: 40, y: 80 }, service.type);
    expect(resourceAsGroup.isErr()).toBe(true);
    if (resourceAsGroup.isOk()) return;
    expect(resourceAsGroup.error).toEqual({
      code: "not-a-group",
      message: `${service.name} is not a group.`,
    });
    expect(doc.groups.some((candidate) => candidate.type === service.type)).toBe(false);
  });

  it("renames resources without changing ids", () => {
    const doc = createAsyncDocsFixture();
    const next = renameResource(doc, "client", "Browser");
    expect(next.resources.find((resource) => resource.id === "client")?.label.role).toBe("Browser");
  });

  const customIconDoc = (label: DiagramDocument["resources"][number]["label"]) => {
    const doc = createAsyncDocsFixture();
    const resource = doc.resources.find((candidate) => candidate.id === "client")!;
    resource.props.iconAsset = "icon-1";
    resource.label = label;
    return doc;
  };
  const clientLabel = (doc: DiagramDocument) => doc.resources.find((candidate) => candidate.id === "client")!.label;

  it("gives custom icons a main and a secondary label of their own", () => {
    const secondary = renameResource(customIconDoc({ service: "Billing" }), "client", "EU");
    expect(clientLabel(secondary)).toEqual({ service: "Billing", role: "EU" });
    const renamed = setResourceMainLabel(secondary, "client", "Invoicing");
    expect(clientLabel(renamed)).toEqual({ service: "Invoicing", role: "EU" });
    const hidden = setResourceMainLabelHidden(renamed, "client", true);
    expect(clientLabel(hidden)).toEqual({ service: "Invoicing", role: "EU", hideService: true });
  });

  it("keeps a secondary label secondary on a custom icon without a main one", () => {
    const cleared = setResourceMainLabel(customIconDoc({ service: "Billing", role: "EU" }), "client", "");
    expect(clientLabel(cleared)).toEqual({ role: "EU", hideService: true });
    expect(clientLabel(setResourceMainLabel(customIconDoc({ service: "Billing" }), "client", ""))).toEqual({});
    const secondaryOnly = renameResource(customIconDoc({}), "client", "EU");
    expect(clientLabel(secondaryOnly)).toEqual({ role: "EU", hideService: true });
    expect(clientLabel(renameResource(secondaryOnly, "client", ""))).toEqual({});
    expect(clientLabel(setResourceMainLabel(secondaryOnly, "client", "Billing"))).toEqual({
      service: "Billing",
      role: "EU",
    });
    expect(clientLabel(setResourceMainLabelHidden(customIconDoc({}), "client", true))).toEqual({});
  });

  it("treats a lone quoted label on a custom icon as its name when editing", () => {
    const secondary = renameResource(customIconDoc({ role: "Billing" }), "client", "EU");
    expect(clientLabel(secondary)).toEqual({ service: "Billing", role: "EU" });
    const hidden = setResourceMainLabelHidden(customIconDoc({ role: "Billing" }), "client", true);
    expect(clientLabel(hidden)).toEqual({ service: "Billing", hideService: true });
  });

  it("persists resource and group display-label positions", () => {
    const doc = createAsyncDocsFixture();
    const resource = setResourceLabelPosition(doc, "client", "top");
    const group = setGroupLabelPosition(resource, "use1", "top-right");

    expect(group.resources.find((candidate) => candidate.id === "client")?.label.position).toBe("top");
    expect(group.groups.find((candidate) => candidate.id === "use1")?.labelPosition).toBe("top-right");
  });

  it("persists group icon visibility independently of its catalog type", () => {
    const doc = createAsyncDocsFixture();
    doc.groups[0]!.type = "cloud-agnostic.boundary";

    const hidden = setGroupIconHidden(doc, "use1", true);
    expect(hidden.groups.find((group) => group.id === "use1")?.hideIcon).toBe(true);

    const shown = setGroupIconHidden(hidden, "use1", false);
    expect(shown.groups.find((group) => group.id === "use1")?.hideIcon).toBeUndefined();
  });

  it("persists boundary line, color, and fill customization", () => {
    const doc = createAsyncDocsFixture();
    const next = setBoundaryAppearance(doc, "use1", {
      style: "solid",
      color: "purple",
      fill: "none",
    });

    expect(next.groups.find((group) => group.id === "use1")).toMatchObject({
      style: "solid",
      color: "purple",
      fill: "none",
    });
    const borderless = setBoundaryAppearance(next, "use1", { style: "none" });
    expect(borderless.groups.find((group) => group.id === "use1")?.style).toBe("none");
    expect(setBoundaryAppearance(doc, "missing", { color: "red" })).toBe(doc);
  });

  it("sets diagram title independently from id", () => {
    const doc = createAsyncDocsFixture();
    const next = setTitle(doc, "Async Docs");
    expect(next.title).toBe("Async Docs");
    expect(next.id).toBe("async-docs");
  });

  it("persists note styles and gives each style a useful default size", () => {
    const doc = createAsyncDocsFixture();
    getDefaultView(doc).places.client = { zIndex: 12 };
    const added = addAnnotation(doc, "const worker = await run()", { x: 80, y: 80 });
    const code = setAnnotationStyle(added.doc, added.id, "code");
    const codeNote = code.annotations.find((annotation) => annotation.id === added.id);

    expect(codeNote?.style).toBe("code");
    expect(getDefaultView(code).annotations?.[added.id]).toMatchObject({ w: 420, h: 160, zIndex: 13 });

    const paper = setAnnotationStyle(code, added.id, "paper");
    expect(paper.annotations.find((annotation) => annotation.id === added.id)?.style).toBeUndefined();
    expect(getDefaultView(paper).annotations?.[added.id]).toMatchObject({ w: 220, h: 96 });
  });

  it("adds plain text items with an editable text style", () => {
    const doc = createAsyncDocsFixture();
    const added = addText(doc, "A manual annotation", { x: 80, y: 80 });

    expect(added.doc.annotations.find((annotation) => annotation.id === added.id)).toMatchObject({
      text: "A manual annotation",
      style: "text",
    });
    expect(getDefaultView(added.doc).annotations?.[added.id]).toMatchObject({ w: 240, h: 48 });

    const formatted = updateTextFormat(added.doc, added.id, {
      font: "mono",
      fontSize: 20,
      align: "right",
    });
    expect(formatted.annotations.find((annotation) => annotation.id === added.id)).toMatchObject({
      font: "mono",
      fontSize: 20,
      align: "right",
    });
  });

  it("moves every selected item once, including unplaced ones and a selected boundary's contents", () => {
    const doc = createAsyncDocsFixture();
    const layout = layoutDocument(doc);
    const everything = [
      ...doc.groups.map(({ id }) => ({ kind: "group" as const, id })),
      ...doc.resources.map(({ id }) => ({ kind: "resource" as const, id })),
    ];
    const next = moveSelection(doc, everything, 8, 0, layout);
    for (const node of layout.nodes) {
      expect(getDefaultView(next).places[node.id]?.x, node.id).toBe(Math.round(node.obstacle.x + 8));
    }
  });

  it("auto-fix clears manual placement and routes without changing hierarchy", () => {
    const doc = createAsyncDocsFixture();
    const view = getDefaultView(doc);
    view.places.main = { x: 12, y: 18, pin: true };
    view.places.api_alb = { x: 24, y: 30, pin: true };
    view.routes.e1 = {
      pin: true,
      points: [
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ],
    };

    expect(needsAutoFix(doc)).toBe(true);
    const fixed = clearView(doc);
    const fixedView = getDefaultView(fixed);

    expect(fixed.groups.find((group) => group.id === "use1")?.children).toEqual(
      doc.groups.find((group) => group.id === "use1")?.children,
    );
    expect(fixed.groups.find((group) => group.id === "main")?.children).toEqual(
      doc.groups.find((group) => group.id === "main")?.children,
    );
    expect(fixedView.places.main).not.toHaveProperty("x");
    expect(fixedView.places.api_alb).not.toHaveProperty("y");
    expect(fixedView.routes).toEqual({});
    expect(needsAutoFix(fixed)).toBe(false);

    const layout = layoutDocument(fixed);
    const region = layout.groups.find((group) => group.id === "use1")!;
    const vpc = layout.groups.find((group) => group.id === "main")!;
    const subnet = layout.groups.find((group) => group.id === "pubA")!;
    const alb = layout.nodes.find((node) => node.id === "api_alb")!;

    expect(vpc.bounds.x).toBeGreaterThanOrEqual(region.content.x);
    expect(vpc.bounds.y).toBeGreaterThanOrEqual(region.content.y);
    expect(alb.obstacle.x).toBeGreaterThanOrEqual(subnet.content.x);
    expect(alb.obstacle.y).toBeGreaterThanOrEqual(subnet.content.y);
  });

  it("moves a selected group subtree once per gesture delta", () => {
    const doc = createAsyncDocsFixture();
    const view = getDefaultView(doc);
    view.places.appA = { x: 200, y: 200, pin: true };
    view.places.apiA = { x: 240, y: 240, pin: true };
    view.places.workerA = { x: 280, y: 240, pin: true };
    const next = moveSelection(doc, [{ kind: "group", id: "appA" }], 8, 16, layoutDocument(doc));
    expect(getDefaultView(next).places.appA).toMatchObject({ x: 208, y: 216 });
    expect(getDefaultView(next).places.apiA).toMatchObject({ x: 248, y: 256 });
    expect(getDefaultView(next).places.workerA).toMatchObject({ x: 288, y: 256 });
  });

  it("keeps a dragged resource at its pinned drop position", () => {
    const doc = createAsyncDocsFixture();
    const before = layoutDocument(doc);
    const next = moveSelection(doc, [{ kind: "resource", id: "apiA" }], 112, 64, before);
    const afterNode = layoutDocument(next).nodes.find((node) => node.id === "apiA")!;
    const place = getDefaultView(next).places.apiA!;

    expect(afterNode.obstacle.x).toBe(place.x);
    expect(afterNode.obstacle.y).toBe(place.y);
  });

  it("moves from rendered geometry when an unpinned place has stale hints", () => {
    const doc = createAsyncDocsFixture();
    getDefaultView(doc).places.apiA = { x: 8, y: 8, pin: false };
    const before = layoutDocument(doc);
    const beforeNode = before.nodes.find((node) => node.id === "apiA")!;
    const next = moveSelection(doc, [{ kind: "resource", id: "apiA" }], 48, 24, before);

    expect(getDefaultView(next).places.apiA).toMatchObject({
      x: Math.round(beforeNode.obstacle.x + 48),
      y: Math.round(beforeNode.obstacle.y + 24),
      pin: true,
    });
  });

  it("preserves negative drop positions so the canvas can expand on every side", () => {
    const doc = createAsyncDocsFixture();
    doc.annotations.push({ id: "note", text: "Move me", style: "text" });
    getDefaultView(doc).annotations = {
      note: { x: 48, y: 48, w: 240, h: 48, pin: true },
    };
    const layout = layoutDocument(doc);
    const node = layout.nodes.find((candidate) => candidate.id === "client")!;
    const next = moveSelection(
      doc,
      [
        { kind: "resource", id: "client" },
        { kind: "annotation", id: "note" },
      ],
      -Math.max(node.obstacle.x, 48) - 72,
      -Math.max(node.obstacle.y, 48) - 48,
      layout,
    );
    const view = getDefaultView(next);

    expect(view.places.client!.x).toBeLessThan(0);
    expect(view.places.client!.y).toBeLessThan(0);
    expect(view.annotations!.note!.x).toBeLessThan(0);
    expect(view.annotations!.note!.y).toBeLessThan(0);
  });

  it("pastes nested groups without duplicating child ids", () => {
    const doc = createAsyncDocsFixture();
    const serialized = serializeClipboardResult(doc, [{ kind: "group", id: "appA" }]);
    expect(serialized.isOk()).toBe(true);
    if (serialized.isErr()) return;
    const pasted = pasteClipboardResult(doc, serialized.value, { x: 600, y: 600 });
    expect(pasted.isOk()).toBe(true);
    if (pasted.isErr()) return;
    const result = pasted.value;
    const pastedGroupId = result.selection.find((item) => item.kind === "group")?.id;
    const pastedGroup = result.doc.groups.find((group) => group.id === pastedGroupId);
    expect(pastedGroup).toBeTruthy();
    expect(new Set(pastedGroup?.children).size).toBe(pastedGroup?.children.length);
    expect(pastedGroup?.children).toHaveLength(2);
  });

  it("keeps a copied nested resource inside copied ancestor groups", () => {
    const doc = createAsyncDocsFixture();
    const serialized = serializeClipboardResult(doc, [{ kind: "resource", id: "artifacts" }]);
    expect(serialized.isOk()).toBe(true);
    if (serialized.isErr()) return;
    const pasted = pasteClipboardResult(doc, serialized.value, { x: 600, y: 600 });
    expect(pasted.isOk()).toBe(true);
    if (pasted.isErr()) return;
    const result = pasted.value;
    const pastedResourceId = result.selection.find((item) => item.kind === "resource")?.id;
    const pastedResource = result.doc.resources.find((resource) => resource.id === pastedResourceId);
    const pastedParent = result.doc.groups.find((group) => group.id === pastedResource?.parent);

    expect(pastedResource?.parent).toBeTruthy();
    expect(pastedParent).toBeTruthy();
    expect(pastedParent?.children).toContain(pastedResourceId);
  });

  it("deletes multiple selected items", () => {
    const doc = createAsyncDocsFixture();
    const next = deleteSelection(doc, [
      { kind: "edge", id: "e1" },
      { kind: "edge", id: "e2" },
    ]);
    expect(next.edges.some((edge) => edge.id === "e1")).toBe(false);
    expect(next.edges.some((edge) => edge.id === "e2")).toBe(false);
  });

  it("hides and restores main labels on several resources without moving any icon", () => {
    const doc = createAsyncDocsFixture();
    const layout = layoutDocument(doc);
    const ids = doc.resources.map((resource) => resource.id);
    const icons = (result: ReturnType<typeof layoutDocument>) =>
      Object.fromEntries(result.nodes.map((node) => [node.id, [Math.round(node.icon.x), Math.round(node.icon.y)]]));

    const hidden = setResourcesMainLabelHidden(doc, ids, true, layout);
    expect(hidden.resources.every((resource) => resource.label.hideService)).toBe(true);
    expect(icons(layoutDocument(hidden))).toEqual(icons(layout));

    const shown = setResourcesMainLabelHidden(hidden, ids, false, layoutDocument(hidden));
    expect(shown.resources.some((resource) => resource.label.hideService)).toBe(false);
    expect(icons(layoutDocument(shown))).toEqual(icons(layout));
  });

  it("moves the labels of several resources above their icons without moving any icon", () => {
    const doc = createAsyncDocsFixture();
    const layout = layoutDocument(doc);
    const next = doc.resources.reduce(
      (current, resource) => setResourceLabelPosition(current, resource.id, "top", layout),
      doc,
    );
    expect(next.resources.every((resource) => resource.label.position === "top")).toBe(true);
    const after = layoutDocument(next);
    for (const node of layout.nodes) {
      const moved = after.nodes.find((candidate) => candidate.id === node.id)!;
      expect(Math.abs(moved.icon.x - node.icon.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(moved.icon.y - node.icon.y)).toBeLessThanOrEqual(1);
    }
  });

  it("does not shift unpinned child places when first pinning a group", () => {
    const doc = createAsyncDocsFixture();
    const view = getDefaultView(doc);
    view.places.workerA = { x: 120, y: 88, pin: true };
    const layout = layoutDocument(doc);
    const group = layout.groups.find((candidate) => candidate.id === "appA");
    expect(group).toBeTruthy();
    const next = setGroupPlace(doc, "appA", group!.bounds.x, group!.bounds.y, 0, 0);
    expect(getDefaultView(next).places.workerA).toMatchObject({ x: 120, y: 88 });
  });

  it("persists explicit dimensions for a resized group", () => {
    const doc = createAsyncDocsFixture();
    const next = setSize(doc, "appA", 360, 240);
    const place = getDefaultView(next).places.appA;

    expect(place).toMatchObject({ w: 360, h: 240, pin: true });
    const group = layoutDocument(next).groups.find((candidate) => candidate.id === "appA");
    expect(group?.bounds).toMatchObject({ w: 360, h: 240 });
  });

  it("persists rounded manual group bounds without moving descendants", () => {
    const doc = createAsyncDocsFixture();
    const view = getDefaultView(doc);
    view.places.apiA = { x: 120, y: 140, pin: true };
    view.places.workerA = { x: 220, y: 180, pin: true };
    const next = setGroupBounds(doc, "appA", { x: 10.4, y: 20.6, w: 400.5, h: 250.2 });

    expect(view.places.apiA).toEqual({ x: 120, y: 140, pin: true });
    expect(getDefaultView(next).places.appA).toMatchObject({
      x: 10,
      y: 21,
      w: 401,
      h: 250,
      pin: true,
      manual: true,
    });
    expect(getDefaultView(next).places.apiA).toEqual(view.places.apiA);
    expect(setGroupBounds(doc, "missing", { x: 0, y: 0, w: 1, h: 1 })).toBe(doc);
  });

  it("fits a group around nested and border-child geometry using group style insets", () => {
    const doc = createAsyncDocsFixture();
    const layout = layoutDocument(doc);
    doc.groups.find((group) => group.id === "appA")!.borderChildren = [{ id: "client", side: "e" }];
    const client = layout.nodes.find((node) => node.id === "client")!.obstacle;
    const api = layout.nodes.find((node) => node.id === "apiA")!.obstacle;
    const worker = layout.nodes.find((node) => node.id === "workerA")!.obstacle;
    const next = fitGroupToContents(doc, "appA", layout);
    const style = GROUP_STYLES["subnet-private"];
    const minX = Math.min(client.x, api.x, worker.x);
    const minY = Math.min(client.y, api.y, worker.y);
    const maxX = Math.max(client.x + client.w, api.x + api.w, worker.x + worker.w);
    const maxY = Math.max(client.y + client.h, api.y + api.h, worker.y + worker.h);

    expect(getDefaultView(next).places.appA).toMatchObject({
      x: Math.round(minX - style.padding),
      y: Math.round(minY - style.headerHeight - style.padding),
      w: Math.round(maxX - minX + style.padding * 2),
      h: Math.round(maxY - minY + style.headerHeight + style.padding * 2),
      pin: true,
      manual: true,
    });
    expect(getDefaultView(next).places.apiA).toEqual(getDefaultView(doc).places.apiA);
  });

  it("reparents groups and resources without changing absolute places or routes", () => {
    const doc = createAsyncDocsFixture();
    getDefaultView(doc).places.apiA = { x: 120, y: 140, pin: true };
    getDefaultView(doc).routes.e2 = {
      pin: true,
      points: [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
    };
    const beforePlace = structuredClone(getDefaultView(doc).places.apiA);
    const beforeRoute = structuredClone(getDefaultView(doc).routes.e2);
    const next = reparentPreservingAbsolutePosition(doc, { kind: "resource", id: "apiA" }, "appB");

    expect(next.resources.find((resource) => resource.id === "apiA")?.parent).toBe("appB");
    expect(next.groups.find((group) => group.id === "appA")?.children).not.toContain("apiA");
    expect(next.groups.find((group) => group.id === "appB")?.children).toContain("apiA");
    expect(getDefaultView(next).places.apiA).toEqual(beforePlace);
    expect(getDefaultView(next).routes.e2).toEqual(beforeRoute);
    expect(reparentPreservingAbsolutePosition(doc, { kind: "group", id: "main" }, "appA")).toBe(doc);
    expect(reparentPreservingAbsolutePosition(doc, { kind: "resource", id: "apiA" }, "missing")).toBe(doc);
  });

  it("groups direct siblings while preserving hierarchy, geometry, and edge identity", () => {
    const doc = createAsyncDocsFixture();
    const before = layoutDocument(doc);
    const beforeGeometry = new Map([
      ...before.nodes.map((node) => [node.id, node.obstacle] as const),
      ...before.groups.map((group) => [group.id, group.bounds] as const),
    ]);
    const beforeEdges = structuredClone(doc.edges);
    const result = groupSelection(
      doc,
      [
        { kind: "resource", id: "jobs_dlq" },
        { kind: "resource", id: "jobs" },
      ],
      before,
      "Processing",
    );

    expect(result).toBeTruthy();
    const next = result!.doc;
    const group = next.groups.find((candidate) => candidate.id === result!.id)!;
    expect(group).toMatchObject({ kind: "logical", label: "Processing", parent: "queues" });
    expect(group.children).toEqual(["jobs", "jobs_dlq"]);
    expect(next.groups.find((candidate) => candidate.id === "queues")?.children).toEqual([result!.id]);
    expect(next.resources.find((resource) => resource.id === "jobs")?.parent).toBe(result!.id);
    expect(next.resources.find((resource) => resource.id === "jobs_dlq")?.parent).toBe(result!.id);
    expect(next.edges).toEqual(beforeEdges);

    const after = layoutDocument(next);
    for (const id of ["jobs", "jobs_dlq"]) {
      expect(after.nodes.find((node) => node.id === id)?.obstacle).toEqual(beforeGeometry.get(id));
    }
    const style = GROUP_STYLES.logical;
    const expected = {
      x: Math.min(beforeGeometry.get("jobs")!.x, beforeGeometry.get("jobs_dlq")!.x) - style.padding,
      y:
        Math.min(beforeGeometry.get("jobs")!.y, beforeGeometry.get("jobs_dlq")!.y) - style.headerHeight - style.padding,
    };
    expect(getDefaultView(next).places[result!.id]).toMatchObject(expected);
  });

  it("uses a selected enclosing group as the parent instead of creating another wrapper", () => {
    const doc = createAsyncDocsFixture();
    doc.groups.unshift({
      id: "cloud",
      kind: "cloud",
      type: "aws.cloud",
      label: "AWS Cloud",
      children: [],
    });
    const layout = layoutDocument(doc);
    const cloud = layout.groups.find((group) => group.id === "cloud")!;
    const region = layout.groups.find((group) => group.id === "use1")!.bounds;
    const client = layout.nodes.find((node) => node.id === "client")!.obstacle;
    const beforeGeometry = new Map([
      ["use1", structuredClone(region)],
      ["client", structuredClone(client)],
    ]);
    const minX = Math.min(region.x, client.x);
    const minY = Math.min(region.y, client.y);
    const maxX = Math.max(region.x + region.w, client.x + client.w);
    const maxY = Math.max(region.y + region.h, client.y + client.h);
    cloud.bounds = {
      x: minX - 64,
      y: minY - 64,
      w: maxX - minX + 128,
      h: maxY - minY + 128,
    };

    const beforeGroupCount = doc.groups.length;
    const result = groupSelection(
      doc,
      [
        { kind: "group", id: "cloud" },
        { kind: "group", id: "use1" },
        { kind: "resource", id: "client" },
      ],
      layout,
    );

    expect(result?.id).toBe("cloud");
    expect(result?.doc.groups).toHaveLength(beforeGroupCount);
    expect(result?.doc.groups.find((group) => group.id === "cloud")?.children.sort()).toEqual(["client", "use1"]);
    expect(result?.doc.groups.find((group) => group.id === "use1")?.parent).toBe("cloud");
    expect(result?.doc.resources.find((resource) => resource.id === "client")?.parent).toBe("cloud");
    expect(result?.doc.groups.some((group) => group.label === "Group")).toBe(false);
    expect(getDefaultView(result!.doc).places.cloud).toMatchObject({
      ...cloud.bounds,
      pin: true,
      manual: true,
    });
    const after = layoutDocument(result!.doc);
    const afterRegion = after.groups.find((group) => group.id === "use1")!.bounds;
    const afterClient = after.nodes.find((node) => node.id === "client")!.obstacle;
    for (const key of ["x", "y", "w", "h"] as const) {
      expect(Math.abs(afterRegion[key] - beforeGeometry.get("use1")![key])).toBeLessThanOrEqual(4);
      expect(Math.abs(afterClient[key] - beforeGeometry.get("client")![key])).toBeLessThanOrEqual(4);
    }
  });

  it("creates groups with a blank label that compiles and survives a round trip", () => {
    const doc = createAsyncDocsFixture();
    const result = groupSelection(
      doc,
      [
        { kind: "resource", id: "jobs" },
        { kind: "resource", id: "jobs_dlq" },
      ],
      layoutDocument(doc),
    )!;
    expect(result.doc.groups.find((group) => group.id === result.id)?.label).toBe("");
    expect(compileDiagram(result.doc).issues.filter((issue) => issue.level === "error")).toEqual([]);
    const reparsed = parseDgmResult(printDgm(result.doc))._unsafeUnwrap();
    expect(reparsed.groups.find((group) => group.id === result.id)?.label).toBe("");
  });

  it("groups nested siblings and rejects invalid or ancestor selections", () => {
    const doc = createAsyncDocsFixture();
    const layout = layoutDocument(doc);

    const nested = groupSelection(
      doc,
      [
        { kind: "resource", id: "jobs" },
        { kind: "resource", id: "jobs_dlq" },
      ],
      layout,
    );
    expect(nested).toBeTruthy();
    expect(nested!.doc.groups.find((group) => group.id === nested!.id)?.children).toEqual(["jobs", "jobs_dlq"]);
    expect(nested!.doc.groups.find((group) => group.id === "queues")?.children).toEqual([nested!.id]);
    expect(
      groupSelection(
        doc,
        [
          { kind: "edge", id: "e1" },
          { kind: "resource", id: "apiA" },
        ],
        layout,
      ),
    ).toBeNull();
    expect(
      groupSelection(
        doc,
        [
          { kind: "resource", id: "apiA" },
          { kind: "resource", id: "missing" },
        ],
        layout,
      ),
    ).toBeNull();
    expect(
      groupSelection(
        doc,
        [
          { kind: "resource", id: "apiA" },
          { kind: "resource", id: "apiB" },
        ],
        layout,
      ),
    ).toBeNull();
    expect(
      groupSelection(
        doc,
        [
          { kind: "group", id: "azA" },
          { kind: "group", id: "appA" },
        ],
        layout,
      ),
    ).toBeNull();
    expect(groupSelection(doc, [{ kind: "resource", id: "apiA" }], layout)).toBeNull();
  });

  it("centralizes group eligibility for sibling resources and groups", () => {
    const doc = createAsyncDocsFixture();

    expect(
      canGroupSelection(doc, [
        { kind: "resource", id: "jobs" },
        { kind: "resource", id: "jobs_dlq" },
      ]),
    ).toBe(true);
    expect(
      canGroupSelection(doc, [
        { kind: "resource", id: "apiA" },
        { kind: "resource", id: "apiB" },
      ]),
    ).toBe(false);
    expect(
      canGroupSelection(doc, [
        { kind: "group", id: "appA" },
        { kind: "resource", id: "apiA" },
      ]),
    ).toBe(false);
    expect(
      canGroupSelection(doc, [
        { kind: "resource", id: "jobs" },
        { kind: "edge", id: "e1" },
      ]),
    ).toBe(false);
    expect(
      canGroupSelection(doc, [
        { kind: "resource", id: "jobs" },
        { kind: "resource", id: "jobs_dlq" },
        { kind: "edge", id: "e6" },
      ]),
    ).toBe(true);
    expect(
      canGroupSelection(doc, [
        { kind: "group", id: "queues" },
        { kind: "group", id: "storage" },
        { kind: "edge", id: "e1" },
      ]),
    ).toBe(true);
    expect(
      canGroupSelection(doc, [
        { kind: "resource", id: "missing" },
        { kind: "resource", id: "jobs" },
      ]),
    ).toBe(false);
  });

  it("ungroups while promoting direct children and preserving connections", () => {
    const doc = createAsyncDocsFixture();
    getDefaultView(doc).places.appA = { x: 12, y: 18, w: 200, h: 160, pin: true, manual: true };
    getDefaultView(doc).routes.e2 = {
      pin: true,
      points: [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
    };
    const { doc: next, selection } = ungroup(doc, "appA");

    expect(selection).toEqual([
      { kind: "resource", id: "apiA" },
      { kind: "resource", id: "workerA" },
    ]);
    expect(next.groups.some((group) => group.id === "appA")).toBe(true);
    expect(next.groups.find((group) => group.id === "appA")?.children).toEqual([]);
    expect(next.groups.find((group) => group.id === "azA")?.children).toEqual(
      expect.arrayContaining(["pubA", "appA", "apiA", "workerA"]),
    );
    expect(next.resources.find((resource) => resource.id === "apiA")?.parent).toBe("azA");
    expect(next.resources.find((resource) => resource.id === "workerA")?.parent).toBe("azA");
    expect(getDefaultView(next).places.appA).toMatchObject(getDefaultView(doc).places.appA!);
    expect(getDefaultView(next).routes.e2).toEqual(getDefaultView(doc).routes.e2);
    expect(next.edges.find((edge) => edge.id === "e2")).toEqual(doc.edges.find((edge) => edge.id === "e2"));
  });

  it("safely removes selected groups while deleting selected ordinary items", () => {
    const doc = createAsyncDocsFixture();
    const selection = [
      { kind: "group", id: "main" } as const,
      { kind: "group", id: "azA" } as const,
      { kind: "resource", id: "client" } as const,
    ];
    const next = removeSelectionPreservingGroupContents(doc, [...selection].reverse());

    expect(next.groups.some((group) => group.id === "main" || group.id === "azA")).toBe(false);
    expect(next.resources.some((resource) => resource.id === "client")).toBe(false);
    expect(next.resources.some((resource) => resource.id === "apiA")).toBe(true);
    expect(next.resources.some((resource) => resource.id === "workerA")).toBe(true);
    expect(removeSelectionPreservingGroupContents(doc, selection)).toEqual(next);
    expect(deleteSelection(doc, [{ kind: "group", id: "appA" }])).not.toEqual(doc);
    expect(
      deleteSelection(doc, [{ kind: "group", id: "appA" }]).resources.some((resource) => resource.id === "apiA"),
    ).toBe(false);
  });

  it("does not wrap projected boundary roots in a new group", () => {
    const doc = createAsyncDocsFixture();
    const layout = layoutDocument(doc);
    const mixed = [
      { kind: "group" as const, id: "queues" },
      { kind: "group" as const, id: "storage" },
      { kind: "resource" as const, id: "jobs" },
      { kind: "edge" as const, id: "e1" },
    ];

    // Only the two boundaries are roots, and neither holds the other, so nothing new is wrapped around them.
    expect(canGroupSelection(doc, mixed, layout)).toBe(false);
    expect(groupSelection(doc, mixed, layout)).toBeNull();
    expect(groupingBlocker(doc, mixed, layout)).toBe("Select only one boundary to group into");
  });

  it("rejects projected grouping candidates with fewer than two roots or different parents", () => {
    const doc = createAsyncDocsFixture();
    expect(
      canGroupSelection(doc, [
        { kind: "group", id: "queues" },
        { kind: "resource", id: "jobs" },
        { kind: "edge", id: "e6" },
      ]),
    ).toBe(false);
    expect(
      canGroupSelection(doc, [
        { kind: "resource", id: "client" },
        { kind: "group", id: "queues" },
      ]),
    ).toBe(false);
  });

  it("ungroups a parsed curated aws cloud while preserving descendants, edges, and geometry", () => {
    const doc = parseDgm(`diagram simple-serverless-web-application {
  grammar aws
  flow lr
  title "Simple serverless web application"

  cloud-agnostic.client web_client "Web client"

  aws.cloud aws_cloud "AWS Cloud" {
    cloud-agnostic.boundary frontend "Frontend services" {
      aws.cloudfront cdn "Web delivery"
      aws.simple-storage-service static_assets "Static web assets"
    }

    aws.api-gateway gateway
    aws.aws-lambda handler "Request handler"
    aws.dynamodb app_data "Application data"
  }

  web_client -> cdn { id client_to_cdn step 1 }
  cdn -> static_assets { id cdn_to_assets label "static content" }
  cdn -> gateway { id cdn_to_api step 2 }
  gateway -> handler { id api_to_handler step 3 }
  handler -> app_data { id handler_to_data step 4 }
}
`);
    const beforeLayout = layoutDocument(doc);
    const beforePositions = new Map(beforeLayout.nodes.map((node) => [node.id, node.obstacle]));
    for (const group of beforeLayout.groups) beforePositions.set(group.id, group.bounds);
    const edgeCount = doc.edges.length;

    const { doc: next, selection } = ungroup(doc, "aws_cloud", beforeLayout);

    const cloudGroup = next.groups.find((group) => group.id === "aws_cloud");
    expect(cloudGroup).toBeTruthy();
    expect(cloudGroup?.children).toEqual([]);
    expect(next.groups.some((group) => group.id === "frontend")).toBe(true);
    expect(next.resources.some((resource) => resource.id === "gateway")).toBe(true);
    expect(next.resources.some((resource) => resource.id === "handler")).toBe(true);
    expect(next.resources.some((resource) => resource.id === "app_data")).toBe(true);
    expect(next.resources.some((resource) => resource.id === "web_client")).toBe(true);
    expect(next.edges).toHaveLength(edgeCount);
    expect(selection.map((item) => item.id).sort()).toEqual(["app_data", "frontend", "gateway", "handler"].sort());

    const afterLayout = layoutDocument(next);
    const view = getDefaultView(next);
    for (const id of ["frontend", "gateway", "handler", "app_data", "cdn", "static_assets"]) {
      const before = beforePositions.get(id);
      expect(before, id).toBeTruthy();
      const place = view.places[id];
      expect(place?.pin).toBe(true);
      expect(Math.abs((place?.x ?? 0) - before!.x)).toBeLessThan(4);
      expect(Math.abs((place?.y ?? 0) - before!.y)).toBeLessThan(4);
    }
    expect(afterLayout.nodes.some((node) => node.id === "gateway")).toBe(true);
  });

  it("round-trips aws cloud ungroup through print and studio compile with visible nodes", () => {
    const doc = parseDgm(`diagram simple-serverless-web-application {
  grammar aws
  flow lr
  cloud-agnostic.client web_client "Web client"
  aws.cloud aws_cloud "AWS Cloud" {
    cloud-agnostic.boundary frontend "Frontend services" {
      aws.cloudfront cdn "Web delivery"
      aws.simple-storage-service static_assets "Static web assets"
    }
    aws.api-gateway gateway
    aws.aws-lambda handler "Request handler"
    aws.dynamodb app_data "Application data"
  }
  web_client -> cdn { id client_to_cdn step 1 }
  cdn -> static_assets { id cdn_to_assets label "static content" }
  cdn -> gateway { id cdn_to_api step 2 }
  gateway -> handler { id api_to_handler step 3 }
  handler -> app_data { id handler_to_data step 4 }
}
`);
    const beforeLayout = layoutDocument(doc);
    const { doc: next } = ungroup(doc, "aws_cloud", beforeLayout);
    expect(next.resources.find((resource) => resource.id === "gateway")?.parent).toBeUndefined();
    expect(next.groups.find((group) => group.id === "frontend")?.parent).toBeUndefined();
    expect("parent" in (next.resources.find((resource) => resource.id === "gateway") ?? {})).toBe(false);
    expect("parent" in (next.groups.find((group) => group.id === "frontend") ?? {})).toBe(false);
    const view = getDefaultView(next);
    expect(Object.keys(view.places).sort()).toEqual(
      ["app_data", "aws_cloud", "cdn", "frontend", "gateway", "handler", "static_assets"].sort(),
    );
    const source = printDgm(next);
    expect(source).toContain("aws.cloud aws_cloud");
    expect(source).toContain("aws.api-gateway gateway");
    expect(source).toContain("place gateway {");

    const compiled = compileDiagramSource(source, true);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;
    for (const id of ["frontend", "gateway", "handler", "app_data", "cdn", "static_assets", "web_client"]) {
      expect(
        compiled.layout.nodes.some((node) => node.id === id) || compiled.layout.groups.some((group) => group.id === id),
        id,
      ).toBe(true);
    }
    expect(compiled.svg).toContain('id="res-gateway"');
    expect(compiled.svg).toContain('id="group-frontend"');
  });

  it("ungroups image thumbnail pipeline aws cloud with all nested content visible", () => {
    const initialSource = `diagram image-thumbnail-pipeline {
  grammar aws
  flow lr
  title "Image thumbnail pipeline"
  cloud-agnostic.client image_uploader "Image uploader"
  aws.cloud aws_cloud "AWS Cloud" {
    cloud-agnostic.boundary upload_experience "Upload experience" {
      aws.cloudfront cdn "Web delivery"
      aws.simple-storage-service upload_ui "Upload UI"
    }
    cloud-agnostic.boundary upload_storage "Upload storage" {
      aws.simple-storage-service original_images "Original images"
    }
    cloud-agnostic.boundary processing "Processing" {
      aws.aws-lambda thumbnail_processor "Thumbnail processor"
    }
    cloud-agnostic.boundary processed_assets "Processed assets" {
      aws.simple-storage-service thumbnail_images "Thumbnail images"
      aws.dynamodb image_metadata "Image metadata"
    }
  }
  image_uploader -> cdn { id uploader_to_cdn step 1 }
  cdn -> upload_ui { id cdn_to_upload_ui label "static content" }
  image_uploader -> original_images { id uploader_to_originals label "direct multipart upload" }
  original_images -> thumbnail_processor { id originals_to_processor step 2 style dashed label "object-created event" }
  thumbnail_processor -> thumbnail_images { id processor_to_thumbnails step 3 }
  thumbnail_processor -> image_metadata { id processor_to_metadata step 4 }
}
`;
    const doc = parseDgm(initialSource);
    const compiledBefore = compileDiagramSource(initialSource, true);
    expect(compiledBefore.ok).toBe(true);
    if (!compiledBefore.ok) return;
    const { doc: next, selection } = ungroup(doc, "aws_cloud", compiledBefore.layout);
    expect(next.groups.find((group) => group.id === "aws_cloud")?.children).toEqual([]);
    expect(selection.map((item) => item.id).sort()).toEqual(
      ["processed_assets", "processing", "upload_experience", "upload_storage"].sort(),
    );
    for (const id of ["upload_experience", "upload_storage", "processing", "processed_assets"]) {
      expect(next.groups.find((group) => group.id === id)?.parent).toBeUndefined();
    }
    const source = printDgm(next);
    expect(source).toContain("aws.cloud aws_cloud");
    expect(source).toContain('boundary upload_experience "Upload experience"');
    expect(source).toContain("aws.aws-lambda thumbnail_processor");
    const reparsed = parseDgm(source);
    expect(reparsed.groups.some((group) => group.id === "upload_experience")).toBe(true);
    expect(reparsed.resources.some((resource) => resource.id === "thumbnail_processor")).toBe(true);
    const compiled = compileDiagramSource(source, true);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;
    for (const id of [
      "image_uploader",
      "cdn",
      "upload_ui",
      "original_images",
      "thumbnail_processor",
      "thumbnail_images",
      "image_metadata",
      "upload_experience",
      "upload_storage",
      "processing",
      "processed_assets",
    ]) {
      expect(
        compiled.layout.nodes.some((node) => node.id === id) || compiled.layout.groups.some((group) => group.id === id),
        id,
      ).toBe(true);
    }
    expect(compiled.svg).toContain('id="res-cdn"');
    expect(compiled.svg).toContain('id="group-upload_experience"');
  });

  it("ungroups a provider cloud in one pass without requiring a second action", () => {
    const initialSource = `diagram image-thumbnail-pipeline {
  grammar aws
  flow lr
  cloud-agnostic.client image_uploader "Image uploader"
  aws.cloud aws_cloud "AWS Cloud" {
    cloud-agnostic.boundary upload_experience "Upload experience" {
      aws.cloudfront cdn "Web delivery"
      aws.simple-storage-service upload_ui "Upload UI"
    }
    cloud-agnostic.boundary upload_storage "Upload storage" {
      aws.simple-storage-service original_images "Original images"
    }
    cloud-agnostic.boundary processing "Processing" {
      aws.aws-lambda thumbnail_processor "Thumbnail processor"
    }
    cloud-agnostic.boundary processed_assets "Processed assets" {
      aws.simple-storage-service thumbnail_images "Thumbnail images"
      aws.dynamodb image_metadata "Image metadata"
    }
  }
  image_uploader -> cdn { id uploader_to_cdn step 1 }
  cdn -> upload_ui { id cdn_to_upload_ui label "static content" }
  image_uploader -> original_images { id uploader_to_originals label "direct multipart upload" }
  original_images -> thumbnail_processor { id originals_to_processor step 2 style dashed label "object-created event" }
  thumbnail_processor -> thumbnail_images { id processor_to_thumbnails step 3 }
  thumbnail_processor -> image_metadata { id processor_to_metadata step 4 }
}
`;
    const before = compileDiagramSource(initialSource, true);
    expect(before.ok).toBe(true);
    if (!before.ok) return;

    const once = ungroup(before.doc, "aws_cloud", before.layout);
    const afterOnce = compileDiagramSource(printDgm(once.doc), true);
    expect(afterOnce.ok).toBe(true);
    if (!afterOnce.ok) return;

    expect(once.doc.groups.find((group) => group.id === "aws_cloud")?.children).toEqual([]);
    expect(once.doc.groups.find((group) => group.id === "upload_experience")?.parent).toBeUndefined();
    expect(afterOnce.doc.groups.find((group) => group.id === "upload_experience")?.parent).toBeUndefined();
    expect(printDgm(once.doc)).toContain('cloud-agnostic.boundary upload_experience "Upload experience"');
    expect(printDgm(once.doc)).toContain('  aws.cloud aws_cloud "AWS Cloud"\n');

    const twice = ungroup(afterOnce.doc, "aws_cloud", afterOnce.layout);
    expect(twice.doc.groups.find((group) => group.id === "aws_cloud")?.children).toEqual([]);
    expect(twice.doc.groups.find((group) => group.id === "upload_experience")?.parent).toBeUndefined();
  });

  it("removeSelectionPreservingGroupContents deletes a retained empty boundary shell", () => {
    const doc = parseDgm(`diagram simple-serverless-web-application {
  grammar aws
  flow lr
  cloud-agnostic.client web_client "Web client"
  aws.cloud aws_cloud "AWS Cloud" {
    cloud-agnostic.boundary frontend "Frontend services" {
      aws.cloudfront cdn "Web delivery"
    }
    aws.api-gateway gateway
  }
  web_client -> cdn { id client_to_cdn step 1 }
  cdn -> gateway { id cdn_to_api step 2 }
}
`);
    const { doc: ungrouped } = ungroup(doc, "aws_cloud", layoutDocument(doc));
    expect(ungrouped.groups.find((group) => group.id === "aws_cloud")?.children).toEqual([]);

    const next = removeSelectionPreservingGroupContents(ungrouped, [{ kind: "group", id: "aws_cloud" }]);
    expect(next.groups.some((group) => group.id === "aws_cloud")).toBe(false);
    expect(next.groups.some((group) => group.id === "frontend")).toBe(true);
    expect(next.resources.some((resource) => resource.id === "gateway")).toBe(true);
  });

  it("clearView after ungroup preserves detached empty boundary geometry", () => {
    const doc = parseDgm(`diagram simple-serverless-web-application {
  grammar aws
  flow lr
  cloud-agnostic.client web_client "Web client"
  aws.cloud aws_cloud "AWS Cloud" {
    aws.api-gateway gateway
  }
  web_client -> gateway { id client_to_api step 1 }
}
`);
    const layout = layoutDocument(doc);
    const { doc: ungrouped } = ungroup(doc, "aws_cloud", layout);
    const cloudPlace = getDefaultView(ungrouped).places.aws_cloud;
    expect(cloudPlace?.x).toBeDefined();

    const fixed = clearView(ungrouped);
    expect(getDefaultView(fixed).places.aws_cloud).toMatchObject({
      x: cloudPlace!.x,
      y: cloudPlace!.y,
      w: cloudPlace!.w,
      h: cloudPlace!.h,
    });

    const afterLayout = layoutDocument(fixed);
    const cloudBounds = afterLayout.groups.find((group) => group.id === "aws_cloud")!.bounds;
    expect(Math.abs(cloudBounds.x - cloudPlace!.x!)).toBeLessThan(4);
    expect(Math.abs(cloudBounds.y - cloudPlace!.y!)).toBeLessThan(4);
  });

  it("clearView after grouping mixed siblings preserves left-to-right architecture order", () => {
    const doc = createAsyncDocsFixture();
    doc.groups.unshift({
      id: "cloud",
      kind: "cloud",
      type: "aws.cloud",
      label: "AWS Cloud",
      children: [],
    });
    const layout = layoutDocument(doc);
    const cloud = layout.groups.find((group) => group.id === "cloud")!;
    const region = layout.groups.find((group) => group.id === "use1")!.bounds;
    const client = layout.nodes.find((node) => node.id === "client")!.obstacle;
    cloud.bounds = {
      x: Math.min(region.x, client.x) - 64,
      y: Math.min(region.y, client.y) - 64,
      w: Math.max(region.x + region.w, client.x + client.w) - Math.min(region.x, client.x) + 128,
      h: Math.max(region.y + region.h, client.y + client.h) - Math.min(region.y, client.y) + 128,
    };

    const grouped = groupSelection(
      doc,
      [
        { kind: "group", id: "cloud" },
        { kind: "group", id: "use1" },
        { kind: "resource", id: "client" },
      ],
      layout,
    );
    expect(grouped?.doc.groups.find((group) => group.id === "cloud")?.children).toEqual(["client", "use1"]);

    const fixed = clearView(grouped!.doc);
    const after = layoutDocument(fixed);
    const clientNode = after.nodes.find((node) => node.id === "client")!;
    const regionGroup = after.groups.find((group) => group.id === "use1")!;
    expect(clientNode.obstacle.x).toBeLessThan(regionGroup.bounds.x);
  });

  it("clearView after ungroup keeps promoted architecture in causal flow order", () => {
    const doc = parseDgm(`diagram simple-serverless-web-application {
  grammar aws
  flow lr
  cloud-agnostic.client web_client "Web client"
  aws.cloud aws_cloud "AWS Cloud" {
    cloud-agnostic.boundary frontend "Frontend services" {
      aws.cloudfront cdn "Web delivery"
    }
    aws.api-gateway gateway
    aws.aws-lambda handler "Request handler"
    aws.dynamodb app_data "Application data"
  }
  web_client -> cdn { id client_to_cdn step 1 }
  cdn -> gateway { id cdn_to_api step 2 }
  gateway -> handler { id api_to_handler step 3 }
  handler -> app_data { id handler_to_data step 4 }
}
`);
    const { doc: ungrouped } = ungroup(doc, "aws_cloud", layoutDocument(doc));
    const fixed = clearView(ungrouped);
    const layout = layoutDocument(fixed);
    const positions = new Map<string, number>();
    for (const node of layout.nodes) positions.set(node.id, node.obstacle.x);
    for (const group of layout.groups) {
      if (group.id !== "aws_cloud") positions.set(group.id, group.bounds.x);
    }
    expect(positions.get("web_client")!).toBeLessThan(positions.get("gateway")!);
    expect(positions.get("gateway")!).toBeLessThan(positions.get("handler")!);
    expect(positions.get("handler")!).toBeLessThan(positions.get("app_data")!);
  });

  it("infers parent-pointer-only direct children when ungrouping", () => {
    const doc = createAsyncDocsFixture();
    const group = doc.groups.find((candidate) => candidate.id === "queues");
    expect(group).toBeTruthy();
    group!.children = [];
    group!.borderChildren = [];
    const layout = layoutDocument(doc);
    const { doc: next, selection } = ungroup(doc, "queues", layout);

    expect(next.groups.some((candidate) => candidate.id === "queues")).toBe(true);
    expect(next.groups.find((candidate) => candidate.id === "queues")?.children).toEqual([]);
    expect(next.resources.some((resource) => resource.id === "jobs")).toBe(true);
    expect(next.resources.some((resource) => resource.id === "jobs_dlq")).toBe(true);
    expect(selection.map((item) => item.id).sort()).toEqual(["jobs", "jobs_dlq"]);
  });

  it("round-trips group and ungroup without losing document members", () => {
    const doc = createAsyncDocsFixture();
    const layout = layoutDocument(doc);
    const grouped = groupSelection(
      doc,
      [
        { kind: "resource", id: "jobs" },
        { kind: "resource", id: "jobs_dlq" },
      ],
      layout,
    );
    expect(grouped).toBeTruthy();

    const regroupedLayout = layoutDocument(grouped!.doc);
    const ungrouped = ungroup(grouped!.doc, grouped!.id, regroupedLayout);
    expect(ungrouped.doc.resources.some((resource) => resource.id === "jobs")).toBe(true);
    expect(ungrouped.doc.resources.some((resource) => resource.id === "jobs_dlq")).toBe(true);
    expect(ungrouped.doc.edges).toHaveLength(doc.edges.length);
    expect(ungrouped.selection).toEqual([
      { kind: "resource", id: "jobs" },
      { kind: "resource", id: "jobs_dlq" },
    ]);
  });

  it("reorders z-index for send to front and back", () => {
    const doc = createAsyncDocsFixture();
    const front = sendToFront(doc, "client");
    const back = sendToBack(front, "api_alb");
    const view = getDefaultView(back);
    expect(view.places.client?.zIndex).toBeGreaterThan(view.places.api_alb?.zIndex ?? 0);
  });

  it("swaps edge source and target with ports", () => {
    const doc = createAsyncDocsFixture();
    const edge = doc.edges.find((candidate) => candidate.id === "e1");
    expect(edge).toBeTruthy();
    edge!.sourcePort = "e";
    edge!.targetPort = "w";
    edge!.sourcePortOffset = 0.25;
    edge!.targetPortOffset = 0.75;
    const next = swapEdgeDirection(doc, "e1");
    const swapped = next.edges.find((candidate) => candidate.id === "e1");
    expect(swapped?.source).toBe(edge!.target);
    expect(swapped?.target).toBe(edge!.source);
    expect(swapped?.sourcePort).toBe("w");
    expect(swapped?.targetPort).toBe("e");
    expect(swapped?.sourcePortOffset).toBe(0.75);
    expect(swapped?.targetPortOffset).toBe(0.25);
    expect(getDefaultView(next).routes.e1).toBeUndefined();
  });

  it("persists a reconnected endpoint on an explicit port anchor", () => {
    const doc = createAsyncDocsFixture();
    const next = reconnectEdge(doc, "e3", {
      target: "jobs",
      targetPort: "w",
      targetPortOffset: 0.26,
    });
    const edge = next.edges.find((candidate) => candidate.id === "e3");

    expect(edge).toMatchObject({
      target: "jobs",
      targetPort: "w",
      targetPortOffset: 0.25,
    });
    expect(getDefaultView(next).routes.e3).toBeUndefined();
  });

  it("persists numbered badge placement without pinning the route", () => {
    const doc = createAsyncDocsFixture();
    const next = setEdgeBadgePosition(doc, "e1", 0.75, "bottom");
    expect(getDefaultView(next).routes.e1).toMatchObject({
      badgeT: 0.75,
      badgeSide: "bottom",
    });
    expect(getDefaultView(next).routes.e1?.pin).toBeUndefined();
  });

  it("persists connector label placement without pinning the route", () => {
    const doc = createAsyncDocsFixture();
    const next = setEdgeLabelPosition(doc, "e1", 0.35, "bottom");
    expect(getDefaultView(next).routes.e1).toMatchObject({
      labelT: 0.35,
      labelSide: "bottom",
    });
    expect(getDefaultView(next).routes.e1?.pin).toBeUndefined();
  });

  it("persists moved connector turn points as a pinned route", () => {
    const doc = createAsyncDocsFixture();
    const points = [
      { x: 96, y: 144 },
      { x: 240, y: 144 },
      { x: 240, y: 288 },
      { x: 432, y: 288 },
    ];
    const moved = points.map((point, index) => (index === 1 ? { x: point.x + 32, y: point.y + 16 } : point));
    const next = setRoute(doc, "e3", moved);
    const normalized = normalizeOrthogonalRoute(moved);
    expect(getDefaultView(next).routes.e3).toMatchObject({
      pin: true,
      mode: "manual",
      points: normalized,
      waypoints: normalized.slice(1, -1),
    });
  });

  it("toggles resource icon size via role and clears manual dimensions", () => {
    const doc = createAsyncDocsFixture();
    const view = getDefaultView(doc);
    view.places.client = { x: 10, y: 10, w: 96, h: 96, pin: true };
    const small = setResourceIconSize(doc, "client", "small");
    const resource = small.resources.find((candidate) => candidate.id === "client");
    expect(resource?.role).toBe("secondary");
    expect(getDefaultView(small).places.client?.w).toBeUndefined();
    const normal = setResourceIconSize(small, "client", "normal");
    expect(normal.resources.find((candidate) => candidate.id === "client")?.role).toBe("primary");
    expect(resourceIconSize(normal.resources.find((c) => c.id === "client")!)).toBe("normal");
  });
});

describe("annotation resize keeps notes fitted", () => {
  const long = "Reliability: request and result DLQs handle exhausted consumer retries, not business outcomes.";

  it("drops the stored height when the note is no taller than its text, and keeps a taller one", () => {
    const added = addAnnotation(createAsyncDocsFixture(), long, { x: 0, y: 0 }, undefined, "callout");
    const fitted = setSize(added.doc, added.id, 200, 40);
    expect(getDefaultView(fitted).annotations?.[added.id]).toMatchObject({ w: 200, pin: true });
    expect(getDefaultView(fitted).annotations?.[added.id]).not.toHaveProperty("h");

    const tall = setSize(added.doc, added.id, 200, 400);
    expect(getDefaultView(tall).annotations?.[added.id]).toMatchObject({ w: 200, h: 400 });

    const widened = getDefaultView(setSize(fitted, added.id, 500, 40)).annotations?.[added.id];
    expect(widened).toMatchObject({ w: 500 });
    expect(widened).not.toHaveProperty("h");
  });
});

describe("studio bug regressions", () => {
  const parse = (source: string) => parseDgmResult(source)._unsafeUnwrap();

  it("keeps the icon where it is when the display label moves above or below it", () => {
    const doc = createAsyncDocsFixture();
    const before = layoutDocument(doc).nodes.find((node) => node.id === "client")!;

    const above = setResourceLabelPosition(doc, "client", "top", layoutDocument(doc));
    const aboveNode = layoutDocument(above).nodes.find((node) => node.id === "client")!;
    expect(Math.abs(aboveNode.icon.x - before.icon.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(aboveNode.icon.y - before.icon.y)).toBeLessThanOrEqual(1);
    expect(aboveNode.label.y).toBeLessThan(aboveNode.icon.y);

    const below = setResourceLabelPosition(above, "client", "bottom", layoutDocument(above));
    const belowNode = layoutDocument(below).nodes.find((node) => node.id === "client")!;
    expect(Math.abs(belowNode.icon.x - before.icon.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(belowNode.icon.y - before.icon.y)).toBeLessThanOrEqual(1);
  });

  it("keeps attached connectors exactly where they were when the label flips", () => {
    const doc = createAsyncDocsFixture();
    const layout = compileDiagram(doc).layout!;
    const edge = layout.edges.find((candidate) => candidate.source === "client" || candidate.target === "client")!;
    const flipped = setResourceLabelPosition(doc, "client", "top", layout);
    const after = compileDiagram(flipped).layout!.edges.find((candidate) => candidate.id === edge.id)!;
    expect(after.points.map((p) => [Math.round(p.x), Math.round(p.y)])).toEqual(
      edge.points.map((p) => [Math.round(p.x), Math.round(p.y)]),
    );
  });

  it("adopts the selected icons into an existing boundary instead of adding an empty group", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  flow lr
  aws.cloud outer "Outer" {
  }
  aws.aws-lambda a "A"
  aws.aws-lambda b "B"
}
view default {
  place outer { x 0 y 0 w 520 h 300 pin manual }
  place a { x 100 y 120 pin manual }
  place b { x 300 y 120 pin manual }
}`);
    const layout = layoutDocument(doc);
    const result = groupSelection(
      doc,
      [
        { kind: "resource", id: "a" },
        { kind: "resource", id: "b" },
      ],
      layout,
    );

    expect(result?.id).toBe("outer");
    expect(result?.doc.groups).toHaveLength(1);
    expect(result?.doc.resources.map((resource) => resource.parent)).toEqual(["outer", "outer"]);
  });

  it("nests inside the innermost enclosing boundary and keeps the outer one as its ancestor", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  flow lr
  aws.cloud outer "Outer" {
    aws.region inner "Inner" {
    }
  }
  aws.aws-lambda a "A"
  aws.aws-lambda b "B"
}
view default {
  place outer { x 0 y 0 w 700 h 400 pin manual }
  place inner { x 40 y 60 w 560 h 300 pin manual }
  place a { x 100 y 160 pin manual }
  place b { x 300 y 160 pin manual }
}`);
    const result = groupSelection(
      doc,
      [
        { kind: "resource", id: "a" },
        { kind: "resource", id: "b" },
      ],
      layoutDocument(doc),
    );
    // Both resources are roots, so only root-level boundaries qualify; the nested boundary is not a sibling.
    expect(result).not.toBeNull();
    expect(result!.doc.groups.find((group) => group.id === "inner")?.parent).toBe("outer");
  });

  it("moves items into a selected boundary even when one sticks out, growing it instead of wrapping", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  flow lr
  aws.cloud box "Box" {
  }
  aws.aws-lambda a "A"
  aws.aws-lambda b "A long label that sticks out"
}
view default {
  place box { x 0 y 0 w 420 h 300 pin manual }
  place a { x 60 y 120 pin manual }
  place b { x 340 y 120 pin manual }
}`);
    const layout = layoutDocument(doc);
    const box = layout.groups[0]!.bounds;
    const b = layout.nodes.find((node) => node.id === "b")!.obstacle;
    expect(b.x + b.w).toBeGreaterThan(box.x + box.w);

    const result = groupSelection(
      doc,
      [
        { kind: "group", id: "box" },
        { kind: "resource", id: "a" },
        { kind: "resource", id: "b" },
      ],
      layout,
    )!;

    expect(result.id).toBe("box");
    expect(result.doc.groups).toHaveLength(1);
    expect(result.doc.resources.map((resource) => resource.parent)).toEqual(["box", "box"]);
    const after = layoutDocument(result.doc);
    const grown = after.groups[0]!.bounds;
    expect(grown.x).toBe(box.x);
    expect(grown.y).toBe(box.y);
    expect(grown.x + grown.w).toBeGreaterThanOrEqual(b.x + b.w);
    expect(after.nodes.find((node) => node.id === "b")!.obstacle).toEqual(b);
    expect(compileDiagram(result.doc).issues.filter((issue) => issue.level === "error")).toEqual([]);
  });

  it("nests items the way the selected boundaries are drawn, growing each level that needs it", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  flow lr
  aws.cloud outer "Outer" {
  }
  aws.region inner "Inner" {
  }
  aws.aws-lambda a "A"
  aws.aws-lambda b "A long label that sticks out"
  aws.aws-lambda c "C"
}
view default {
  place outer { x 0 y 0 w 700 h 420 pin manual }
  place inner { x 32 y 64 w 420 h 300 pin manual }
  place a { x 80 y 180 pin manual }
  place b { x 320 y 180 pin manual }
  place c { x 560 y 180 pin manual }
}`);
    const everything = [
      ...doc.groups.map(({ id }) => ({ kind: "group" as const, id })),
      ...doc.resources.map(({ id }) => ({ kind: "resource" as const, id })),
    ];
    const layout = layoutDocument(doc);
    const b = layout.nodes.find((node) => node.id === "b")!.obstacle;
    const parents = (next: typeof doc) =>
      Object.fromEntries([...next.groups, ...next.resources].map((item) => [item.id, item.parent]));
    const nested = { outer: undefined, inner: "outer", a: "inner", b: "inner", c: "outer" };

    const innerBounds = layout.groups.find((group) => group.id === "inner")!.bounds;
    expect(b.x + b.w).toBeGreaterThan(innerBounds.x + innerBounds.w);

    const result = groupSelection(doc, everything, layout)!;
    expect(result.id).toBe("outer");
    expect(result.doc.groups).toHaveLength(2);
    expect(parents(result.doc)).toEqual(nested);
    const grown = layoutDocument(result.doc).groups.find((group) => group.id === "inner")!.bounds;
    expect(grown.x + grown.w).toBeGreaterThanOrEqual(b.x + b.w);
    expect(compileDiagram(result.doc).issues.filter((issue) => issue.level === "error")).toEqual([]);

    // The inner boundary may already belong to the outer one while the items are still loose.
    const partly = groupSelection(
      doc,
      [
        { kind: "group", id: "outer" },
        { kind: "group", id: "inner" },
      ],
      layout,
    )!;
    expect(parents(partly.doc)).toMatchObject({ inner: "outer", a: undefined });
    expect(parents(groupSelection(partly.doc, everything, layoutDocument(partly.doc))!.doc)).toEqual(nested);

    // Ungrouping everything and grouping it again restores the same hierarchy.
    const once = ungroupSelection(result.doc, everything, layoutDocument(result.doc))!;
    expect(parents(once.doc)).toMatchObject({ inner: undefined, a: "inner", c: undefined });
    expect(parents(groupSelection(once.doc, everything, layoutDocument(once.doc))!.doc)).toEqual(nested);
  });

  it("refuses to wrap separate boundaries in another one", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  aws.cloud left "Left" {
  }
  aws.cloud right "Right" {
  }
  aws.aws-lambda a "A"
}
view default {
  place left { x 0 y 0 w 300 h 200 pin manual }
  place right { x 400 y 0 w 300 h 200 pin manual }
  place a { x 800 y 80 pin manual }
}`);
    const layout = layoutDocument(doc);
    const selection = [
      { kind: "group" as const, id: "left" },
      { kind: "group" as const, id: "right" },
      { kind: "resource" as const, id: "a" },
    ];

    expect(canGroupSelection(doc, selection, layout)).toBe(false);
    expect(groupSelection(doc, selection, layout)).toBeNull();
    expect(groupingBlocker(doc, selection, layout)).toBe("Select only one boundary to group into");
  });

  it("drags nested boundaries as one unless Option/Alt or a lock separates them", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  aws.cloud outer "Outer" {
    aws.region inner "Inner" {
      aws.aws-lambda a "A"
    }
  }
}
view default {
  place outer { x 0 y 0 w 700 h 400 pin manual }
  place inner { x 40 y 60 w 560 h 300 pin manual }
  place a { x 100 y 160 pin manual }
}`);
    const inner = { kind: "group" as const, id: "inner" };
    const outer = { kind: "group" as const, id: "outer" };
    const a = { kind: "resource" as const, id: "a" };

    expect(dragSelection(doc, [], inner)).toEqual([outer]);
    expect(dragSelection(doc, [outer, inner], inner)).toEqual([outer]);
    expect(dragSelection(doc, [outer, inner], inner, true)).toEqual([inner]);
    expect(dragSelection(doc, [], a)).toEqual([a]);

    const moved = moveSelection(doc, dragSelection(doc, [], inner), 100, 40, layoutDocument(doc));
    const places = getDefaultView(moved).places;
    expect(places.outer).toMatchObject({ x: 100, y: 40 });
    expect(places.inner).toMatchObject({ x: 140, y: 100 });
    expect(places.a).toMatchObject({ x: 200, y: 200 });

    getDefaultView(doc).places.outer!.locked = true;
    expect(dragSelection(doc, [], inner)).toEqual([inner]);
  });

  it("ungroups a whole selection one level at a time", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  aws.cloud outer "Outer" {
    aws.region inner "Inner" {
      aws.aws-lambda a "A"
    }
  }
  aws.cloud other "Other" {
    aws.aws-lambda b "B"
  }
  aws.cloud empty "Empty" {
  }
}`);
    const everything = [
      ...doc.resources.map(({ id }) => ({ kind: "resource" as const, id })),
      ...doc.groups.map(({ id }) => ({ kind: "group" as const, id })),
    ];
    const ids = (selection: { id: string }[]) => selection.map((item) => item.id).sort();

    expect(ungroupTargets(doc, everything).sort()).toEqual(["other", "outer"]);

    const first = ungroupSelection(doc, everything, layoutDocument(doc))!;
    expect(first.boundaries).toBe(2);
    expect(first.doc.groups).toHaveLength(doc.groups.length);
    expect(first.doc.resources.find((resource) => resource.id === "a")?.parent).toBe("inner");
    expect(first.doc.resources.find((resource) => resource.id === "b")?.parent).toBeUndefined();
    expect(ids(first.selection)).toEqual(["a", "b", "empty", "inner"]);

    const second = ungroupSelection(first.doc, first.selection, layoutDocument(first.doc))!;
    expect(second.doc.resources.find((resource) => resource.id === "a")?.parent).toBeUndefined();
    expect(ids(second.selection)).toEqual(["a", "b", "empty"]);
    expect(ungroupSelection(second.doc, second.selection)).toBeNull();
  });

  it("explains why a selection cannot be grouped, and still groups members on their own", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  aws.cloud box "Box" {
    aws.aws-lambda a "A"
    aws.aws-lambda b "B"
  }
  aws.aws-lambda c "C"
}`);
    const a = { kind: "resource" as const, id: "a" };
    const b = { kind: "resource" as const, id: "b" };
    const c = { kind: "resource" as const, id: "c" };
    const box = { kind: "group" as const, id: "box" };

    expect(groupingBlocker(doc, [box, a, b])).toBe("Already grouped in Box");
    expect(groupingBlocker(doc, [a, c])).toBe("Can't group across different groups");
    expect(groupingBlocker(doc, [a, b])).toBeNull();
    expect(groupingBlocker(doc, [a])).toBeNull();
    const nested = groupSelection(doc, [a, b], layoutDocument(doc));
    expect(nested?.doc.groups.find((group) => group.id === nested.id)?.parent).toBe("box");
  });

  it("keeps an empty group label authored as empty", () => {
    const doc = parse(`dgm 1
diagram t {
  grammar aws
  aws.cloud c "Named" {
  }
}`);
    const emptied = renameGroup(doc, "c", "");
    expect(emptied.groups[0]?.label).toBe("");
    const reparsed = parse(printDgm(emptied));
    expect(reparsed.groups[0]?.label).toBe("");
  });
});

describe("resource main label", () => {
  const doc = parseDgmResult(
    'dgm 1\ndiagram t {\n  grammar aws\n  flow lr\n  aws.cloud c "C" {\n    aws.aws-lambda fn "Sub"\n  }\n}\n',
  )._unsafeUnwrap();

  it("renames and hides the main label while keeping the display label", () => {
    const renamed = setResourceMainLabel(doc, "fn", "  FN  ");
    expect(renamed.resources[0]?.label).toEqual({ role: "Sub", service: "FN" });
    const hidden = setResourceMainLabelHidden(renamed, "fn", true);
    const node = compileDiagram(hidden).layout!.nodes.find((candidate) => candidate.id === "fn")!;
    expect(node.serviceHidden).toBe(true);
    expect(node.serviceLines).toEqual([]);
    expect(node.roleLabel).toBe("Sub");
    expect(setResourceMainLabelHidden(hidden, "fn", false).resources[0]?.label.hideService).toBeUndefined();
    expect(setResourceMainLabel(renamed, "fn", "").resources[0]?.label.service).toBeUndefined();
  });

  it("drops the label block entirely when both labels are empty", () => {
    const bare = parseDgmResult(
      'dgm 1\ndiagram t {\n  grammar aws\n  flow lr\n  aws.cloud c "C" {\n    aws.aws-lambda fn\n  }\n}\n',
    )._unsafeUnwrap();
    const node = compileDiagram(setResourceMainLabelHidden(bare, "fn", true)).layout!.nodes[0]!;
    expect(node.label.h).toBe(0);
  });
});

describe("arrangeByFlow", () => {
  it("clears unlocked manual places and routes, switches flow when requested, and preserves locked positions", () => {
    const doc = parseDgmResult(`dgm 1
diagram messy {
  grammar cloud-agnostic
  flow lr
  cloud-agnostic.client a "A"
  cloud-agnostic.server b "B"
  a -> b { id e1 }
}
view default {
  place a { x 600 y 400 pin manual locked }
  place b { x 80 y 90 pin manual }
}
`)._unsafeUnwrap();
    doc.views[0]!.routes.e1 = {
      points: [
        { x: 600, y: 400 },
        { x: 80, y: 90 },
      ],
      pin: true,
      mode: "manual",
    };

    const arranged = arrangeByFlow(doc, "tb");
    expect(arranged.flow).toBe("tb");
    expect(arranged.views[0]?.places.a).toMatchObject({ x: 600, y: 400, pin: true, manual: true, locked: true });
    expect(arranged.views[0]?.places.b?.x).toBeUndefined();
    expect(arranged.views[0]?.places.b?.pin).toBeUndefined();
    expect(arranged.views[0]?.routes).toEqual({});
  });
});

describe("swapResourceType", () => {
  it("swaps a resource catalog type while preserving id, label, position, and edges", () => {
    const doc = parseDgmResult(`dgm 1
diagram swap_test {
  grammar aws
  flow lr
  aws.cloud c "Cloud" {
    aws.amazon-ec2 web "Web"
    aws.amazon-rds db "DB"
  }
  web -> db { id e1 }
}
view default {
  place web { x 120 y 160 pin manual }
  place db { x 320 y 160 pin manual }
}
`)._unsafeUnwrap();

    const swapped = swapResourceType(doc, "web", "aws.aws-lambda");
    const web = swapped.resources.find((r) => r.id === "web")!;
    expect(web.type).toBe("aws.aws-lambda");
    expect(web.label).toEqual({ role: "Web" });
    expect(swapped.views[0]?.places.web).toMatchObject({ x: 120, y: 160, pin: true, manual: true });
    expect(swapped.edges).toHaveLength(1);
    expect(swapped.edges[0]).toMatchObject({ id: "e1", source: "web", target: "db" });
    // Ignores invalid or non-resource types.
    expect(swapResourceType(swapped, "web", "aws.cloud")).toBe(swapped);
    expect(swapResourceType(swapped, "web", "not.a.real.type")).toBe(swapped);
  });
});
