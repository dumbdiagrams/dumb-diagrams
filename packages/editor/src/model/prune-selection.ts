import type { DiagramDocument } from "@dumb-diagrams/runtime/core";

import type { Selection } from "./types";

/** Drops selected items the diagram no longer has, as after an undo. Returns the input when all remain. */
export function pruneSelection(doc: DiagramDocument, selection: Selection): Selection {
  const present = {
    resource: new Set(doc.resources.map((item) => item.id)),
    group: new Set(doc.groups.map((item) => item.id)),
    edge: new Set(doc.edges.map((item) => item.id)),
    annotation: new Set(doc.annotations.map((item) => item.id)),
  };
  const kept = selection.filter((item) => present[item.kind].has(item.id));
  return kept.length === selection.length ? selection : kept;
}
