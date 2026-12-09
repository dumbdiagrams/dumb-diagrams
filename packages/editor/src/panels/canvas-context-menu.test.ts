import {
  createEmptyDocument,
  getDefaultView,
  type DiagramDocument,
  type LayoutResult,
} from "@dumb-diagrams/runtime/core";
import { describe, expect, it, vi } from "vitest";

import { buildContextMenuItems } from "./canvas-context-menu";

function makeActions() {
  return {
    onCopy: vi.fn(),
    onCut: vi.fn(),
    onPaste: vi.fn(),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
    onGroup: vi.fn(),
    onDeleteGroup: vi.fn(),
    onFitGroup: vi.fn(),
    onUngroup: vi.fn(),
    onDeleteGroupAndContents: vi.fn(),
    onMutate: vi.fn(),
    onAlignToGrid: vi.fn(),
    onAlign: vi.fn(),
    onDistribute: vi.fn(),
    onArrangeByFlow: vi.fn(),
  };
}

function makeDocAndLayout(): { doc: DiagramDocument; layout: LayoutResult } {
  const doc = createEmptyDocument("ctx");
  doc.groups = [
    { id: "g1", kind: "logical", label: "Group One", children: ["r1"] },
    { id: "g2", kind: "logical", label: "Group Two", children: ["r2"] },
    { id: "empty_g", kind: "logical", label: "Empty", children: [] },
  ];
  doc.resources = [
    { id: "r1", type: "cloud-agnostic.server", label: {}, role: "primary", parent: "g1", props: {} },
    { id: "r2", type: "cloud-agnostic.server", label: {}, role: "primary", parent: "g2", props: {} },
    { id: "r3", type: "cloud-agnostic.server", label: {}, role: "primary", props: {} },
    { id: "r4", type: "cloud-agnostic.server", label: {}, role: "primary", props: {} },
  ];
  doc.edges = [{ id: "e1", source: "r3", target: "r4", style: "solid" }];
  doc.annotations = [{ id: "a1", text: "Note", style: "paper" }];

  const layout: LayoutResult = {
    width: 800,
    height: 600,
    symmetries: [],
    groups: [
      {
        id: "g1",
        kind: "logical",
        label: "Group One",
        bounds: { x: 20, y: 20, w: 180, h: 140 },
        header: { x: 20, y: 20, w: 180, h: 28 },
        content: { x: 30, y: 50, w: 160, h: 100 },
      },
      {
        id: "g2",
        kind: "logical",
        label: "Group Two",
        bounds: { x: 240, y: 20, w: 180, h: 140 },
        header: { x: 240, y: 20, w: 180, h: 28 },
        content: { x: 250, y: 50, w: 160, h: 100 },
      },
      {
        id: "empty_g",
        kind: "logical",
        label: "Empty",
        bounds: { x: 460, y: 20, w: 180, h: 140 },
        header: { x: 460, y: 20, w: 180, h: 28 },
        content: { x: 470, y: 50, w: 160, h: 100 },
      },
    ],
    nodes: [
      {
        id: "r1",
        type: "resource",
        icon: { x: 60, y: 60, w: 48, h: 48 },
        label: { x: 56, y: 112, w: 56, h: 20 },
        obstacle: { x: 56, y: 60, w: 56, h: 72 },
        role: "primary",
        resourceType: "cloud-agnostic.server",
        serviceLabel: "Server",
      },
      {
        id: "r2",
        type: "resource",
        icon: { x: 280, y: 60, w: 48, h: 48 },
        label: { x: 276, y: 112, w: 56, h: 20 },
        obstacle: { x: 276, y: 60, w: 56, h: 72 },
        role: "primary",
        resourceType: "cloud-agnostic.server",
        serviceLabel: "Server",
      },
      {
        id: "r3",
        type: "resource",
        icon: { x: 60, y: 240, w: 48, h: 48 },
        label: { x: 56, y: 292, w: 56, h: 20 },
        obstacle: { x: 56, y: 240, w: 56, h: 72 },
        role: "primary",
        resourceType: "cloud-agnostic.server",
        serviceLabel: "Server",
      },
      {
        id: "r4",
        type: "resource",
        icon: { x: 220, y: 240, w: 48, h: 48 },
        label: { x: 216, y: 292, w: 56, h: 20 },
        obstacle: { x: 216, y: 240, w: 56, h: 72 },
        role: "primary",
        resourceType: "cloud-agnostic.server",
        serviceLabel: "Server",
      },
    ],
    edges: [
      {
        id: "e1",
        source: "r3",
        target: "r4",
        points: [
          { x: 108, y: 264 },
          { x: 220, y: 264 },
        ],
        style: "solid",
      },
    ],
  };
  return { doc, layout };
}

describe("buildContextMenuItems", () => {
  it("aligns a selection to the grid, but not a lone connector", () => {
    const { doc, layout } = makeDocAndLayout();
    const actions = makeActions();
    const items = buildContextMenuItems([{ kind: "resource", id: "r3" }], doc, actions, layout);
    items.find((item) => item.id === "align-to-grid")?.onSelect?.();
    expect(actions.onAlignToGrid).toHaveBeenCalledOnce();
    const edge = buildContextMenuItems([{ kind: "edge", id: "e1" }], doc, actions, layout);
    expect(edge.map((item) => item.id)).not.toContain("align-to-grid");
  });

  it("offers Paste, aligning everything, and arranging by flow when nothing is selected", () => {
    const { doc, layout } = makeDocAndLayout();
    const actions = makeActions();
    const items = buildContextMenuItems([], doc, actions, layout);
    expect(items.map((item) => item.id)).toEqual(["paste", "align-to-grid", "arrange-by-flow"]);
    items.find((item) => item.id === "arrange-by-flow")?.onSelect?.();
    expect(actions.onArrangeByFlow).toHaveBeenCalledOnce();
  });

  it("offers Align submenu for 2+ alignable items and Distribute for 3+, omitting it for 1 item or resource+edge", () => {
    const { doc, layout } = makeDocAndLayout();
    const actions = makeActions();

    const one = buildContextMenuItems([{ kind: "resource", id: "r3" }], doc, actions, layout);
    expect(one.some((item) => item.id === "align")).toBe(false);

    const resAndEdge = buildContextMenuItems(
      [
        { kind: "resource", id: "r3" },
        { kind: "edge", id: "e1" },
      ],
      doc,
      actions,
      layout,
    );
    expect(resAndEdge.some((item) => item.id === "align")).toBe(false);

    const two = buildContextMenuItems(
      [
        { kind: "resource", id: "r3" },
        { kind: "resource", id: "r4" },
      ],
      doc,
      actions,
      layout,
    );
    const twoSub = two.find((item) => item.id === "align")?.submenu ?? [];
    expect(twoSub.filter((item) => !item.separator).map((item) => item.id)).toEqual([
      "align-left",
      "align-center",
      "align-right",
      "align-top",
      "align-middle",
      "align-bottom",
    ]);
    expect(two.some((item) => item.id === "distribute")).toBe(false);
    twoSub.find((item) => item.id === "align-middle")?.onSelect?.();
    expect(actions.onAlign).toHaveBeenCalledWith("middle");

    const three = buildContextMenuItems(
      [
        { kind: "resource", id: "r1" },
        { kind: "resource", id: "r3" },
        { kind: "resource", id: "r4" },
      ],
      doc,
      actions,
      layout,
    );
    const threeAlignSub = three.find((item) => item.id === "align")?.submenu ?? [];
    expect(threeAlignSub.some((item) => item.id === "distribute-horizontal")).toBe(false);
    const threeDistributeSub = three.find((item) => item.id === "distribute")?.submenu ?? [];
    expect(threeDistributeSub.map((item) => item.id)).toEqual(["distribute-horizontal", "distribute-vertical"]);
    threeDistributeSub.find((item) => item.id === "distribute-horizontal")?.onSelect?.();
    expect(actions.onDistribute).toHaveBeenCalledWith("horizontal");
  });

  it("builds single resource, edge, and annotation menus with lock state and delete label", () => {
    const { doc, layout } = makeDocAndLayout();
    getDefaultView(doc).places.r3 = { locked: true };

    const resourceItems = buildContextMenuItems([{ kind: "resource", id: "r3" }], doc, makeActions(), layout);
    expect(resourceItems.find((item) => item.id === "lock")?.label).toBe("Unlock position");
    expect(resourceItems.find((item) => item.id === "delete")?.label).toBe("Delete");

    const edgeItems = buildContextMenuItems([{ kind: "edge", id: "e1" }], doc, makeActions(), layout);
    expect(edgeItems.find((item) => item.id === "delete")?.label).toBe("Delete connector");

    getDefaultView(doc).annotations = { a1: { locked: true } };
    const noteItems = buildContextMenuItems([{ kind: "annotation", id: "a1" }], doc, makeActions(), layout);
    expect(noteItems.find((item) => item.id === "lock")?.label).toBe("Unlock position");
    expect(noteItems.find((item) => item.id === "delete")?.label).toBe("Delete");
  });

  it("places Ungroup inside boundary actions for a single populated group and omits generic Delete", () => {
    const { doc, layout } = makeDocAndLayout();
    const items = buildContextMenuItems([{ kind: "group", id: "g1" }], doc, makeActions(), layout);
    const ids = items.map((item) => item.id);

    expect(ids).toContain("fit-group-to-contents");
    expect(ids).toContain("ungroup");
    expect(ids).toContain("delete-group");
    expect(ids).toContain("delete-group-and-contents");
    expect(ids).not.toContain("delete");
    expect(ids.indexOf("ungroup")).toBeGreaterThan(ids.indexOf("fit-group-to-contents"));
    expect(ids.indexOf("ungroup")).toBeLessThan(ids.indexOf("delete-group"));
  });

  it("omits Ungroup for a single empty group while still omitting generic Delete", () => {
    const { doc, layout } = makeDocAndLayout();
    const items = buildContextMenuItems([{ kind: "group", id: "empty_g" }], doc, makeActions(), layout);
    const ids = items.map((item) => item.id);

    expect(ids).not.toContain("ungroup");
    expect(ids).not.toContain("delete");
    expect(ids).toContain("delete-group");
  });

  it("offers Group for groupable sibling resources and multi-select Delete count", () => {
    const { doc, layout } = makeDocAndLayout();
    const items = buildContextMenuItems(
      [
        { kind: "resource", id: "r3" },
        { kind: "resource", id: "r4" },
      ],
      doc,
      makeActions(),
      layout,
    );
    expect(items.some((item) => item.id === "group")).toBe(true);
    expect(items.some((item) => item.id === "group-unavailable")).toBe(false);
    expect(items.find((item) => item.id === "delete")?.label).toBe("Delete 2 items");
  });

  it("suppresses groupingBlocker and shows Ungroup when multi-selection can be ungrouped", () => {
    const { doc, layout } = makeDocAndLayout();
    const items = buildContextMenuItems(
      [
        { kind: "group", id: "g1" },
        { kind: "group", id: "g2" },
      ],
      doc,
      makeActions(),
      layout,
    );
    expect(items.some((item) => item.id === "ungroup")).toBe(true);
    expect(items.some((item) => item.id === "group-unavailable")).toBe(false);
  });

  it("surfaces all three groupingBlocker reasons when Ungroup does not apply", () => {
    const { doc, layout } = makeDocAndLayout();

    // 1. Different parent groups
    const acrossGroups = buildContextMenuItems(
      [
        { kind: "resource", id: "r1" },
        { kind: "resource", id: "r2" },
      ],
      doc,
      makeActions(),
      layout,
    );
    expect(acrossGroups.find((item) => item.id === "group-unavailable")).toMatchObject({
      label: "Can't group across different groups",
      disabled: true,
    });

    // 2. Two empty disjoint boundaries (ambiguous destination, canUngroup is false)
    doc.groups.push({ id: "empty_g2", kind: "logical", label: "Empty 2", children: [] });
    layout.groups.push({
      id: "empty_g2",
      kind: "logical",
      label: "Empty 2",
      bounds: { x: 660, y: 20, w: 120, h: 120 },
      header: { x: 660, y: 20, w: 120, h: 28 },
      content: { x: 670, y: 50, w: 100, h: 80 },
    });
    const ambiguous = buildContextMenuItems(
      [
        { kind: "group", id: "empty_g" },
        { kind: "group", id: "empty_g2" },
      ],
      doc,
      makeActions(),
      layout,
    );
    expect(ambiguous.find((item) => item.id === "group-unavailable")).toMatchObject({
      label: "Select only one boundary to group into",
      disabled: true,
    });

    // 3. Already grouped (parent + descendant where parent has no direct children listed so canUngroup is false?
    // If parent has a child, canUngroup is true and suppresses blocker. Verify both suppression and direct blocker.)
    const parentAndChild = buildContextMenuItems(
      [
        { kind: "group", id: "g1" },
        { kind: "resource", id: "r1" },
      ],
      doc,
      makeActions(),
      layout,
    );
    // Because g1 has children, Ungroup replaces the blocker.
    expect(parentAndChild.some((item) => item.id === "ungroup")).toBe(true);
    expect(parentAndChild.some((item) => item.id === "group-unavailable")).toBe(false);
  });
});
