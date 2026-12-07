import type { Annotation, DiagramDocument, Edge, Group, Resource } from "@dumb-diagrams/runtime/core";

import { collectChildren } from "./document-structure";
import type { Selection, SelectionKind } from "./types";

export interface SelectedItems {
  resources: Resource[];
  groups: Group[];
  edges: Edge[];
  annotations: Annotation[];
}

/** The selected documents' items by kind; ids that no longer exist are left out. */
export function selectedItems(doc: DiagramDocument, selection: Selection): SelectedItems {
  const ids = (kind: SelectionKind) => new Set(selection.filter((item) => item.kind === kind).map((item) => item.id));
  const pick = <T extends { id: string }>(items: T[], kind: SelectionKind) => {
    const wanted = ids(kind);
    return items.filter((item) => wanted.has(item.id));
  };
  return {
    resources: pick(doc.resources, "resource"),
    groups: pick(doc.groups, "group"),
    edges: pick(doc.edges, "edge"),
    annotations: pick(doc.annotations, "annotation"),
  };
}

const KIND_NAMES: Array<[keyof SelectedItems, string, string]> = [
  ["resources", "service", "services"],
  ["groups", "boundary", "boundaries"],
  ["edges", "connector", "connectors"],
  ["annotations", "note", "notes"],
];

export function describeSelection(items: SelectedItems): string {
  return KIND_NAMES.filter(([key]) => items[key].length)
    .map(([key, one, many]) => `${items[key].length} ${items[key].length === 1 ? one : many}`)
    .join(" · ");
}

/**
 * Services and boundaries that sit inside a selected boundary without being selected themselves. A drag
 * selection takes only the outer boundary, so settings for several items would otherwise miss them silently.
 */
export function unselectedContents(doc: DiagramDocument, selection: Selection): Selection {
  const inside = new Set<string>();
  for (const item of selection) if (item.kind === "group") collectChildren(doc, item.id, inside);
  for (const item of selection) inside.delete(item.id);
  return [
    ...doc.groups.filter((group) => inside.has(group.id)).map((group) => ({ kind: "group" as const, id: group.id })),
    ...doc.resources
      .filter((resource) => inside.has(resource.id))
      .map((resource) => ({ kind: "resource" as const, id: resource.id })),
  ];
}

/** The value every item has, or null when they differ and no single choice is true. */
export function sharedValue<Item, Value>(items: readonly Item[], read: (item: Item) => Value): Value | null {
  if (!items.length) return null;
  const first = read(items[0]!);
  return items.every((item) => read(item) === first) ? first : null;
}
