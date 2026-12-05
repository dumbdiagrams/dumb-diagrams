import type { DiagramDocument, ID, Point } from "@dumb-diagrams/runtime/core";
import { ok } from "neverthrow";
import { importSvgAssetResult } from "./asset-import";
import { addCustomResourceResult } from "./document-operations";

export type PlaceableIcon = { name: string } & ({ svg: string } | { assetId: string });
export type PlacedIcons = { doc: DiagramDocument; ids: ID[]; failures: Array<{ name: string; message: string }> };

const SPACING = 120;
const PER_ROW = 5;

/** Embed each icon (or reuse the diagram's copy) and place them in rows starting at `at`. */
export function placeCustomIcons(
  doc: DiagramDocument,
  icons: readonly PlaceableIcon[],
  parent: ID | undefined,
  at: Point,
): PlacedIcons {
  const result: PlacedIcons = { doc, ids: [], failures: [] };
  for (const icon of icons) {
    const index = result.ids.length;
    const position = { x: at.x + (index % PER_ROW) * SPACING, y: at.y + Math.floor(index / PER_ROW) * SPACING };
    const embedded =
      "assetId" in icon
        ? ok({ doc: result.doc, assetId: icon.assetId })
        : importSvgAssetResult(result.doc, icon.svg, icon.name);
    const placed = embedded.andThen(({ doc: withAsset, assetId }) =>
      addCustomResourceResult(withAsset, assetId, parent, position),
    );
    if (placed.isErr()) {
      result.failures.push({ name: icon.name, message: placed.error.message });
      continue;
    }
    result.doc = placed.value.doc;
    result.ids.push(placed.value.id);
  }
  return result;
}

/** The icons already embedded in a diagram, with the label of the first labelled resource that uses each. */
export function documentIcons(
  doc: DiagramDocument,
): Array<{ assetId: string; name: string; label?: string; svg: string }> {
  return (doc.assets ?? []).map((asset) => {
    const label = doc.resources
      .filter((resource) => resource.props.iconAsset === asset.id)
      .map((resource) => resource.label.service ?? resource.label.role)
      .find((value) => value !== undefined);
    return { assetId: asset.id, name: label ?? asset.id, label, svg: asset.content };
  });
}
