import type { Resource, ResourceLabel } from "./types.js";

/** What panels and screen readers call a custom icon without a main label. It is not drawn. */
export const CUSTOM_RESOURCE_NAME = "Custom";

/**
 * A custom icon has no catalog name, so one written with only the quoted label
 * (`... "Billing" { icon logo }`) is named by it, unless its main label is hidden.
 */
export function effectiveResourceLabel(resource: Resource): ResourceLabel {
  const { label } = resource;
  if (!resource.props.iconAsset || label.service !== undefined || label.hideService || label.role === undefined)
    return label;
  const { role, ...rest } = label;
  return { ...rest, service: role };
}
