import type { DiagramDocument, ID } from "@dumb-diagrams/runtime/core";
import { getCatalogEntry } from "@dumb-diagrams/runtime/catalog";

import { resourceName } from "./resource-display";

/**
 * What lists call each item. Items that would share a name are numbered in the order they were added,
 * and a connector without a label is named by what it joins.
 */
export function displayNames(doc: DiagramDocument): Map<ID, string> {
  const names = numbered([
    ...doc.groups.map((group) => [group.id, group.label || "Unlabeled boundary"] as const),
    ...doc.resources.map(
      (resource) => [resource.id, resourceName(resource, getCatalogEntry(resource.type)?.name ?? "Resource")] as const,
    ),
    ...doc.annotations.map((annotation) => [annotation.id, annotation.text || "Untitled note"] as const),
  ]);
  const connectors = numbered(
    doc.edges.map(
      (edge) =>
        [
          edge.id,
          edge.label || `${names.get(edge.source) ?? edge.source} → ${names.get(edge.target) ?? edge.target}`,
        ] as const,
    ),
  );
  return new Map([...names, ...connectors]);
}

function numbered(entries: ReadonlyArray<readonly [ID, string]>): Map<ID, string> {
  const total = new Map<string, number>();
  for (const [, name] of entries) total.set(name, (total.get(name) ?? 0) + 1);
  const seen = new Map<string, number>();
  return new Map(
    entries.map(([id, name]) => {
      if (total.get(name) === 1) return [id, name] as const;
      const index = (seen.get(name) ?? 0) + 1;
      seen.set(name, index);
      return [id, `${name} (${index})`] as const;
    }),
  );
}
