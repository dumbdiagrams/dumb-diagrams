import type { BoundaryStyle, Group, GroupLabelPosition } from "@dumb-diagrams/runtime/core";
import { getCatalogEntry } from "@dumb-diagrams/runtime/catalog";

/** The line a boundary draws, whether authored or inherited from its kind. */
export function boundaryLineStyle(group: Group): BoundaryStyle {
  return group.style ?? (["region", "az", "logical", "overlay"].includes(group.kind) ? "dashed" : "solid");
}

export function boundaryLabelPosition(group: Group): GroupLabelPosition {
  return group.labelPosition?.endsWith("right") ? "top-right" : "top-left";
}

/** Only typed cloud-agnostic boundaries carry an icon that can be turned off on its own. */
export function canHideBoundaryIcon(group: Group): boolean {
  return Boolean(
    group.type &&
      group.type !== "cloud-agnostic.boundary" &&
      getCatalogEntry(group.type)?.provider === "cloud-agnostic",
  );
}
