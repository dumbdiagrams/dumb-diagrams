import type { DiagramDocument, Resource } from "@dumb-diagrams/runtime/core";
import { CUSTOM_RESOURCE_NAME, effectiveResourceLabel } from "@dumb-diagrams/runtime/core";

import { svgDataUrl } from "./custom-library";

/** What lists call a resource: its secondary label, else its main one, else the file an unlabelled icon came from. */
export function resourceName(resource: Resource, fallback: string): string {
  const label = resource.label.role ?? resource.label.service;
  if (label !== undefined) return label;
  const asset = resource.props.iconAsset;
  if (!asset) return fallback;
  // The asset id keeps the file name; the generic ids ("icon", "icon-2") say nothing.
  return /^icon(-\d+)?$/.test(String(asset)) ? CUSTOM_RESOURCE_NAME : String(asset);
}

/** Whether a resource has a main label to show or hide. Catalog resources always have their catalog name. */
export function hasMainLabel(resource: Resource): boolean {
  return !resource.props.iconAsset || effectiveResourceLabel(resource).service !== undefined;
}

/** The picture of a custom icon; undefined for catalog resources, which are drawn from the catalog. */
export function customIconUrl(doc: DiagramDocument, resource: Resource): string | undefined {
  const asset = doc.assets?.find((candidate) => candidate.id === resource.props.iconAsset);
  return asset ? svgDataUrl(asset.content) : undefined;
}
