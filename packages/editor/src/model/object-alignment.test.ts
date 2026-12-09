import { describe, expect, it } from "vitest";

import { compileDiagramSource } from "../diagram-compiler";
import { prepareDocumentMutation } from "../state/document-actions";
import {
  alignObjects,
  alignableTargets,
  distributeObjects,
  objectAlignmentMoves,
  type AlignAxis,
  type DistributeAxis,
} from "./object-alignment";
import type { Selection } from "./types";

const SOURCE = `dgm 1
diagram align_test {
  grammar aws
  flow lr

  cloud-agnostic.server short_lbl "A"
  cloud-agnostic.server long_lbl "Very long multi-word service description" { label-position top }
  cloud-agnostic.server third_srv "Third"

  aws.cloud vpc "VPC" {
    cloud-agnostic.server inside "Inside"
  }

  annotation note1 "Note"
  short_lbl -> long_lbl { id e1 }
}
view default {
  place short_lbl { x 80 y 100 pin manual }
  place long_lbl { x 260 y 220 pin manual }
  place third_srv { x 540 y 150 pin manual }
  place vpc { x 120 y 360 w 260 h 160 pin manual }
  place inside { x 190 y 410 pin manual }
  annotation note1 { x 460 y 390 pin manual }
}
`;

function compile(source: string) {
  const compiled = compileDiagramSource(source, false);
  if (!compiled.ok) throw new Error(JSON.stringify([compiled.issues, compiled.compilationError?.message]));
  return compiled;
}

function edit(source: string, change: Parameters<typeof prepareDocumentMutation>[1]) {
  const result = prepareDocumentMutation(source, change, false);
  if (result.isErr()) throw new Error(result.error.message);
  return result.value.source;
}

const icon = (source: string, id: string) => compile(source).layout.nodes.find((node) => node.id === id)!.icon;
const groupBounds = (source: string, id: string) =>
  compile(source).layout.groups.find((group) => group.id === id)!.bounds;

function runAlign(source: string, selection: Selection, axis: AlignAxis) {
  const { layout } = compile(source);
  return edit(source, (doc) => alignObjects(doc, layout, selection, axis));
}

function runDistribute(source: string, selection: Selection, axis: DistributeAxis) {
  const { layout } = compile(source);
  return edit(source, (doc) => distributeObjects(doc, layout, selection, axis));
}

describe("object alignment", () => {
  const pair: Selection = [
    { kind: "resource", id: "short_lbl" },
    { kind: "resource", id: "long_lbl" },
  ];

  it("aligns resources by their icon box across all 6 axes despite differing label widths and positions", () => {
    const beforeA = icon(SOURCE, "short_lbl");
    const beforeB = icon(SOURCE, "long_lbl");
    expect(beforeA.x).not.toBe(beforeB.x);
    expect(beforeA.y).not.toBe(beforeB.y);

    const left = runAlign(SOURCE, pair, "left");
    expect(icon(left, "short_lbl").x).toBe(icon(left, "long_lbl").x);
    expect(icon(left, "short_lbl").x).toBe(Math.min(beforeA.x, beforeB.x));

    const right = runAlign(SOURCE, pair, "right");
    expect(icon(right, "short_lbl").x + icon(right, "short_lbl").w).toBe(
      icon(right, "long_lbl").x + icon(right, "long_lbl").w,
    );

    const center = runAlign(SOURCE, pair, "center");
    const cA = icon(center, "short_lbl");
    const cB = icon(center, "long_lbl");
    expect(cA.x + cA.w / 2).toBe(cB.x + cB.w / 2);

    const top = runAlign(SOURCE, pair, "top");
    expect(icon(top, "short_lbl").y).toBe(icon(top, "long_lbl").y);
    expect(icon(top, "short_lbl").y).toBe(Math.min(beforeA.y, beforeB.y));

    const middle = runAlign(SOURCE, pair, "middle");
    const mA = icon(middle, "short_lbl");
    const mB = icon(middle, "long_lbl");
    expect(mA.y + mA.h / 2).toBe(mB.y + mB.h / 2);

    const bottom = runAlign(SOURCE, pair, "bottom");
    expect(icon(bottom, "short_lbl").y + icon(bottom, "short_lbl").h).toBe(
      icon(bottom, "long_lbl").y + icon(bottom, "long_lbl").h,
    );
  });

  it("unwraps a lone enclosing boundary so icons inside it align, while keeping boundary+child intact when outer peers are also selected", () => {
    const nestedSource = `dgm 1
diagram nested_align {
  grammar aws
  flow lr
  cloud-agnostic.client client "Client"
  aws.cloud cloud "AWS Cloud" {
    aws.vpc vpc "VPC" {
      cloud-agnostic.server r53 "Route 53"
      cloud-agnostic.server cf "CloudFront"
      cloud-agnostic.server s3 "S3 Bucket"
    }
  }
}
view default {
  place client { x 40 y 120 pin manual }
  place cloud { x 200 y 60 w 520 h 260 pin manual }
  place vpc { x 220 y 100 w 480 h 200 pin manual }
  place r53 { x 260 y 130 pin manual }
  place cf { x 410 y 240 pin manual }
  place s3 { x 580 y 130 pin manual }
}
`;
    const { doc, layout } = compile(nestedSource);

    // Selecting nested boundaries + all 3 icons unwraps down to the 3 icons.
    const innerSelection: Selection = [
      { kind: "group", id: "cloud" },
      { kind: "group", id: "vpc" },
      { kind: "resource", id: "r53" },
      { kind: "resource", id: "cf" },
      { kind: "resource", id: "s3" },
    ];
    expect(alignableTargets(doc, innerSelection, layout).map((target) => target.item.id)).toEqual(["r53", "cf", "s3"]);

    const alignedInner = runAlign(nestedSource, innerSelection, "middle");
    // All 3 icons share the same vertical center while the enclosing boundaries stay put.
    const r53 = icon(alignedInner, "r53");
    const cf = icon(alignedInner, "cf");
    const s3 = icon(alignedInner, "s3");
    expect(r53.y + r53.h / 2).toBe(cf.y + cf.h / 2);
    expect(cf.y + cf.h / 2).toBe(s3.y + s3.h / 2);
    expect(groupBounds(alignedInner, "cloud")).toEqual(groupBounds(nestedSource, "cloud"));
    expect(groupBounds(alignedInner, "vpc")).toEqual(groupBounds(nestedSource, "vpc"));

    // Selecting a single boundary + 1 child aligns the child inside the boundary's content without moving the boundary.
    const singleInBoundary: Selection = [
      { kind: "group", id: "vpc" },
      { kind: "resource", id: "cf" },
    ];
    const centeredInVpc = runAlign(nestedSource, singleInBoundary, "center");
    const vpcContent = compile(nestedSource).layout.groups.find((group) => group.id === "vpc")!.content;
    const cfCentered = icon(centeredInVpc, "cf");
    expect(groupBounds(centeredInVpc, "vpc")).toEqual(groupBounds(nestedSource, "vpc"));
    expect(Math.abs(cfCentered.x + cfCentered.w / 2 - (vpcContent.x + vpcContent.w / 2))).toBeLessThanOrEqual(1);

    // When an outside peer is selected with a boundary AND its descendants, enclosing boundaries are unwrapped so all 4 icons align & distribute evenly.
    const outerAndInner: Selection = [{ kind: "resource", id: "client" }, ...innerSelection];
    expect(alignableTargets(doc, outerAndInner, layout).map((target) => target.item.id)).toEqual([
      "client",
      "r53",
      "cf",
      "s3",
    ]);
    const alignedWithOuter = runAlign(nestedSource, outerAndInner, "top");
    const topIcons = ["client", "r53", "cf", "s3"].map((id) => icon(alignedWithOuter, id));
    expect(topIcons[1]!.y).toBe(topIcons[0]!.y);
    expect(topIcons[2]!.y).toBe(topIcons[0]!.y);
    expect(topIcons[3]!.y).toBe(topIcons[0]!.y);

    // When an outside peer is selected with a boundary WITHOUT its children, the boundary aligns as a unit carrying its children.
    const beforeCloud = groupBounds(nestedSource, "cloud");
    const beforeR53 = icon(nestedSource, "r53");
    const withBoundaryOnly = runAlign(
      nestedSource,
      [
        { kind: "resource", id: "client" },
        { kind: "group", id: "cloud" },
      ],
      "top",
    );
    const afterCloud = groupBounds(withBoundaryOnly, "cloud");
    const afterR53 = icon(withBoundaryOnly, "r53");
    expect(afterR53.x - afterCloud.x).toBe(beforeR53.x - beforeCloud.x);
    expect(afterR53.y - afterCloud.y).toBe(beforeR53.y - beforeCloud.y);

    const distributedWithOuter = runDistribute(nestedSource, outerAndInner, "horizontal");
    const distCloud = groupBounds(distributedWithOuter, "cloud");
    const distIcons = ["client", "r53", "cf", "s3"].map((id) => icon(distributedWithOuter, id));
    for (const childIcon of distIcons.slice(1)) {
      expect(childIcon.x).toBeGreaterThanOrEqual(distCloud.x);
      expect(childIcon.x + childIcon.w).toBeLessThanOrEqual(distCloud.x + distCloud.w);
    }
    const g1 = distIcons[1]!.x - (distIcons[0]!.x + distIcons[0]!.w);
    const g2 = distIcons[2]!.x - (distIcons[1]!.x + distIcons[1]!.w);
    const g3 = distIcons[3]!.x - (distIcons[2]!.x + distIcons[2]!.w);
    expect(Math.abs(g1 - g2)).toBeLessThanOrEqual(1);
    expect(Math.abs(g2 - g3)).toBeLessThanOrEqual(1);
  });

  it("treats a locked item as a fixed anchor when aligned with an unlocked peer", () => {
    const lockedSource = SOURCE.replace(
      "place short_lbl { x 80 y 100 pin manual }",
      "place short_lbl { x 80 y 100 pin manual locked }",
    );
    const beforeLocked = icon(lockedSource, "short_lbl");
    const aligned = runAlign(lockedSource, pair, "middle");
    const afterLocked = icon(aligned, "short_lbl");
    const afterUnlocked = icon(aligned, "long_lbl");
    expect(afterLocked).toEqual(beforeLocked);
    expect(afterUnlocked.y + afterUnlocked.h / 2).toBe(afterLocked.y + afterLocked.h / 2);

    // All locked -> no moves.
    const bothLocked = lockedSource.replace(
      "place long_lbl { x 260 y 220 pin manual }",
      "place long_lbl { x 260 y 220 pin manual locked }",
    );
    const compiled = compile(bothLocked);
    expect(objectAlignmentMoves(compiled.doc, compiled.layout, pair, "middle").size).toBe(0);
  });

  it("returns no moves when items are already aligned", () => {
    const aligned = runAlign(SOURCE, pair, "middle");
    const compiled = compile(aligned);
    expect(objectAlignmentMoves(compiled.doc, compiled.layout, pair, "middle").size).toBe(0);
  });

  it("distributes 3+ items evenly horizontally and vertically by icon geometry", () => {
    const triple: Selection = [
      { kind: "resource", id: "short_lbl" },
      { kind: "resource", id: "long_lbl" },
      { kind: "resource", id: "third_srv" },
    ];

    const horiz = runDistribute(SOURCE, triple, "horizontal");
    const hIcons = ["short_lbl", "long_lbl", "third_srv"].map((id) => icon(horiz, id)).sort((a, b) => a.x - b.x);
    const hGap1 = hIcons[1]!.x - (hIcons[0]!.x + hIcons[0]!.w);
    const hGap2 = hIcons[2]!.x - (hIcons[1]!.x + hIcons[1]!.w);
    expect(Math.abs(hGap1 - hGap2)).toBeLessThanOrEqual(1);

    const vert = runDistribute(SOURCE, triple, "vertical");
    const vIcons = ["short_lbl", "long_lbl", "third_srv"].map((id) => icon(vert, id)).sort((a, b) => a.y - b.y);
    const vGap1 = vIcons[1]!.y - (vIcons[0]!.y + vIcons[0]!.h);
    const vGap2 = vIcons[2]!.y - (vIcons[1]!.y + vIcons[1]!.h);
    expect(Math.abs(vGap1 - vGap2)).toBeLessThanOrEqual(1);
  });

  it("de-squashes overlapping items cleanly when converting horizontal <-> vertical via Align + Distribute", () => {
    const rowSource = `dgm 1
diagram row_to_col {
  grammar aws
  flow lr
  aws.route-53 r53 "DNS"
  aws.cloudfront cf "Content delivery"
  aws.simple-storage-service-bucket s3 "Website files"
}
view default {
  place r53 { x 120 y 120 pin manual }
  place cf { x 260 y 120 pin manual }
  place s3 { x 400 y 120 pin manual }
}
`;
    const triple: Selection = [
      { kind: "resource", id: "r53" },
      { kind: "resource", id: "cf" },
      { kind: "resource", id: "s3" },
    ];

    // Horizontal row -> Align center (squashes onto same x,y) -> Distribute vertically turns into clean column.
    const squashed = runAlign(rowSource, triple, "center");
    const column = runDistribute(squashed, triple, "vertical");
    const colNodes = ["r53", "cf", "s3"].map((id) => compile(column).layout.nodes.find((n) => n.id === id)!);
    // Natural document order preserved, same X, zero obstacle overlap, equal icon gaps.
    expect(colNodes[0]!.icon.x).toBe(colNodes[1]!.icon.x);
    expect(colNodes[1]!.icon.x).toBe(colNodes[2]!.icon.x);
    expect(colNodes[0]!.obstacle.y + colNodes[0]!.obstacle.h).toBeLessThan(colNodes[1]!.obstacle.y);
    expect(colNodes[1]!.obstacle.y + colNodes[1]!.obstacle.h).toBeLessThan(colNodes[2]!.obstacle.y);
    const colGap1 = colNodes[1]!.icon.y - (colNodes[0]!.icon.y + colNodes[0]!.icon.h);
    const colGap2 = colNodes[2]!.icon.y - (colNodes[1]!.icon.y + colNodes[1]!.icon.h);
    expect(Math.abs(colGap1 - colGap2)).toBeLessThanOrEqual(1);

    // Vertical column -> Align middle (squashes onto same y) -> Distribute horizontally turns back into clean row.
    const squashedRow = runAlign(column, triple, "middle");
    const row = runDistribute(squashedRow, triple, "horizontal");
    const rowNodes = ["r53", "cf", "s3"].map((id) => compile(row).layout.nodes.find((n) => n.id === id)!);
    expect(rowNodes[0]!.icon.y).toBe(rowNodes[1]!.icon.y);
    expect(rowNodes[1]!.icon.y).toBe(rowNodes[2]!.icon.y);
    expect(rowNodes[0]!.obstacle.x + rowNodes[0]!.obstacle.w).toBeLessThan(rowNodes[1]!.obstacle.x);
    expect(rowNodes[1]!.obstacle.x + rowNodes[1]!.obstacle.w).toBeLessThan(rowNodes[2]!.obstacle.x);
    const rowGap1 = rowNodes[1]!.icon.x - (rowNodes[0]!.icon.x + rowNodes[0]!.icon.w);
    const rowGap2 = rowNodes[2]!.icon.x - (rowNodes[1]!.icon.x + rowNodes[1]!.icon.w);
    expect(Math.abs(rowGap1 - rowGap2)).toBeLessThanOrEqual(1);
  });
});
