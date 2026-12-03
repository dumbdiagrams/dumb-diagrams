import { describe, expect, it } from "vitest";
import { createEmptyDocument, getDefaultView, type DiagramDocument, type Rect } from "@dumb-diagrams/runtime/core";
import { getCatalogEntry } from "@dumb-diagrams/runtime/catalog";
import { parseDgmResult, printDgm } from "@dumb-diagrams/runtime/dsl";

import { compileDiagramSource } from "../diagram-compiler";
import { duplicateSelectionResult } from "../model/clipboard";
import { preserveUnplacedManualLayout } from "../model/layout-preservation";
import { boundaryDestination } from "../model/placement";
import type { Selection } from "../model/types";
import { createCatalogActions } from "./catalog-actions";

const layoutOf = (doc: DiagramDocument, snap: boolean) => {
  const compiled = compileDiagramSource(printDgm(doc), snap);
  if (!compiled.ok) throw new Error(`Diagram must compile: ${JSON.stringify(compiled)}`);
  return compiled.layout;
};

/** What publishing does in the Studio: everything not yet placed is kept where it is drawn. */
const publish = (before: DiagramDocument, after: DiagramDocument, snap: boolean) =>
  preserveUnplacedManualLayout(after, layoutOf(before, snap), before);

/** A Studio session reduced to its document and selection, adding from the catalog by click. */
function studio(snap: boolean, initial = createEmptyDocument("placement")) {
  const state = { doc: initial, selection: [] as Selection };
  const actions = () =>
    createCatalogActions({
      context: { doc: state.doc, layout: layoutOf(state.doc, snap), selection: state.selection, snapToGrid: snap },
      commit: (doc) => {
        state.doc = publish(state.doc, doc, snap);
        return true;
      },
      selectInserted: (item) => {
        state.selection = [item];
      },
      notify: (message) => {
        throw new Error(message);
      },
    });
  return {
    state,
    group(type: string) {
      const entry = getCatalogEntry(type)!;
      actions().addCatalogGroup(entry, entry.groupKind as never);
      return state.selection[0]!.id;
    },
    resource(type: string) {
      actions().addCatalogResource(getCatalogEntry(type)!);
      return state.selection[0]!.id;
    },
    drop(type: string, x: number, y: number) {
      actions().drop(JSON.stringify({ type, assetKind: getCatalogEntry(type)!.assetKind }), { x, y });
      return state.selection[0]!.id;
    },
    select(id: string, kind: "group" | "resource" = "group") {
      state.selection = [{ kind, id }];
    },
    parentOf(id: string) {
      return [...state.doc.groups, ...state.doc.resources].find((item) => item.id === id)?.parent;
    },
  };
}

/** Every item lies within its boundary, and nothing else covers anything else. */
function expectTidy(doc: DiagramDocument, snap: boolean) {
  const layout = layoutOf(doc, snap);
  const rects = new Map<string, Rect>([
    ...layout.groups.map((group) => [group.id, group.bounds] as const),
    ...layout.nodes.map((node) => [node.id, node.obstacle] as const),
  ]);
  const parents = new Map([...doc.groups, ...doc.resources].map((item) => [item.id, item.parent]));
  const ancestors = (id: string) => {
    const chain: string[] = [];
    for (let parent = parents.get(id); parent; parent = parents.get(parent)) chain.push(parent);
    return chain;
  };
  const problems: string[] = [];
  for (const [id, rect] of rects) {
    const parent = parents.get(id);
    const outer = parent ? rects.get(parent) : undefined;
    if (
      outer &&
      (rect.x < outer.x - 1 ||
        rect.y < outer.y - 1 ||
        rect.x + rect.w > outer.x + outer.w + 1 ||
        rect.y + rect.h > outer.y + outer.h + 1)
    )
      problems.push(`${id} sticks out of ${parent}`);
    for (const [other, box] of rects) {
      if (id >= other || ancestors(id).includes(other) || ancestors(other).includes(id)) continue;
      if (rect.x < box.x + box.w && rect.x + rect.w > box.x && rect.y < box.y + box.h && rect.y + rect.h > box.y)
        problems.push(`${id} covers ${other}`);
    }
  }
  expect(problems).toEqual([]);
}

describe.each([true, false])("adding by click (snap to grid %s)", (snap) => {
  it("puts a boundary of the same kind beside the selected one", () => {
    const session = studio(snap);
    const clouds = [session.group("aws.cloud"), session.group("aws.cloud"), session.group("aws.cloud")];
    expect(clouds.map(session.parentOf)).toEqual([undefined, undefined, undefined]);
    expectTidy(session.state.doc, snap);
  });

  it("nests smaller kinds, grows what holds them, and keeps equal kinds side by side", () => {
    const session = studio(snap);
    const cloud = session.group("aws.cloud");
    const vpc = session.group("aws.vpc");
    expect(session.parentOf(vpc)).toBe(cloud);
    const first = session.group("aws.subnet.public");
    const second = session.group("aws.subnet.private");
    const third = session.group("aws.subnet.public");
    expect([first, second, third].map(session.parentOf)).toEqual([vpc, vpc, vpc]);
    expectTidy(session.state.doc, snap);

    // A VPC cannot go in a subnet or a VPC, so it climbs out to the cloud.
    const sibling = session.group("aws.vpc");
    expect(session.parentOf(sibling)).toBe(cloud);
    expectTidy(session.state.doc, snap);
  });

  it("makes room in a boundary for every resource added to it", () => {
    const session = studio(snap);
    const vpc = session.group("aws.vpc");
    const added = ["aws.aws-lambda", "aws.aws-lambda", "aws.elastic-load-balancing", "aws.aws-activate"]
      .concat("aws.aws-lambda", "aws.aws-lambda")
      .map((type) => {
        session.select(vpc);
        return session.resource(type);
      });
    expect(added.map(session.parentOf)).toEqual(added.map(() => vpc));
    expectTidy(session.state.doc, snap);
  });

  it("does not grow a boundary over its neighbour", () => {
    const session = studio(snap);
    const left = session.group("aws.vpc");
    const right = session.group("aws.vpc");
    for (let count = 0; count < 8; count += 1) {
      session.select(left);
      session.resource("aws.aws-lambda");
    }
    expect(session.parentOf(right)).toBeUndefined();
    expectTidy(session.state.doc, snap);
  });

  it("leaves a dropped boundary under the pointer and grows the one it was dropped into", () => {
    const session = studio(snap);
    const cloud = session.group("aws.cloud");
    const content = layoutOf(session.state.doc, snap).groups[0]!.content;
    const at = snap
      ? { x: Math.ceil(content.x / 24) * 24, y: Math.ceil(content.y / 24) * 24 }
      : { x: content.x + 4, y: content.y + 4 };
    const vpc = session.drop("aws.vpc", at.x, at.y);
    expect(session.parentOf(vpc)).toBe(cloud);
    expect(getDefaultView(session.state.doc).places[vpc]).toMatchObject(at);
    expectTidy(session.state.doc, snap);
  });
});

describe("duplicating", () => {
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

  it.each<[string, Selection]>([
    ["a root resource", [{ kind: "resource", id: "sensors" }]],
    ["a resource in a boundary", [{ kind: "resource", id: "iot" }]],
    [
      "two resources in a boundary",
      [
        { kind: "resource", id: "iot" },
        { kind: "resource", id: "normalize" },
      ],
    ],
    ["a boundary with its contents", [{ kind: "group", id: "cloud" }]],
    [
      "a boundary and an outside resource",
      [
        { kind: "group", id: "cloud" },
        { kind: "resource", id: "sensors" },
      ],
    ],
  ])("puts copies of %s on free canvas, again and again", (_name, selection) => {
    let doc = automatic();
    let chosen = selection;
    for (let round = 0; round < 3; round += 1) {
      const layout = layoutOf(doc, true);
      const copy = duplicateSelectionResult(doc, chosen, layout)._unsafeUnwrap();
      const published = publish(doc, copy.doc, true);
      const after = layoutOf(published, true);
      for (const node of layout.nodes) expect(after.nodes.find((n) => n.id === node.id)!.icon).toEqual(node.icon);
      expectTidy(published, true);
      doc = published;
      chosen = copy.selection;
    }
  });

  it("copies items added by click without covering them", () => {
    const session = studio(true);
    const ids = [session.resource("aws.aws-lambda"), session.resource("aws.aws-activate")];
    const selection = ids.map((id) => ({ kind: "resource" as const, id }));
    const copy = duplicateSelectionResult(session.state.doc, selection, layoutOf(session.state.doc, true));
    expectTidy(publish(session.state.doc, copy._unsafeUnwrap().doc, true), true);
  });
});

describe("which boundary a click-added boundary belongs to", () => {
  const doc = parseDgmResult(`dgm 1
diagram nesting {
  grammar azure
  azure.subscription sub "Subscription" {
    azure.resource-group rg "Resource Group" {
      azure.vnet net "Virtual Network" {}
    }
  }
}
`)._unsafeUnwrap();

  it("orders Azure resource groups between subscriptions and networks", () => {
    expect(boundaryDestination(doc, "sub", "logical", "azure.resource-group")).toEqual({ parent: "sub" });
    expect(boundaryDestination(doc, "rg", "logical", "azure.resource-group")).toEqual({ parent: "sub", beside: "rg" });
    expect(boundaryDestination(doc, "net", "account", "azure.subscription")).toEqual({
      parent: undefined,
      beside: "sub",
    });
  });

  it("never guesses that a free-form boundary belongs inside another", () => {
    expect(boundaryDestination(doc, "net", "logical", "cloud-agnostic.boundary")).toEqual({
      parent: "rg",
      beside: "net",
    });
  });
});

describe("adding while a resource inside a boundary is selected", () => {
  it.each([true, false])("keeps adding into that boundary (snap %s)", (snap) => {
    const session = studio(snap);
    const region = session.group("aws.region");
    const added = [
      session.resource("aws.aws-lambda"),
      session.resource("aws.dynamodb"),
      session.resource("aws.aws-lambda"),
    ];
    expect(added.map((id) => session.parentOf(id))).toEqual([region, region, region]);
    expectTidy(session.state.doc, snap);
  });

  it("adds beside a resource that is in no boundary", () => {
    const session = studio(true);
    session.resource("aws.aws-lambda");
    expect(session.parentOf(session.resource("aws.dynamodb"))).toBeUndefined();
  });
});
