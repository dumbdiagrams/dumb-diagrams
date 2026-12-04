import type { DiagramAsset, DiagramDocument } from "@dumb-diagrams/runtime/core";
import { DIAGRAM_LIMITS, utf8ByteLength } from "@dumb-diagrams/runtime/core";
import { sanitizeSvgResult } from "@dumb-diagrams/runtime/render";
import { err, ok, type Result } from "neverthrow";

import { cloneDocument, uniqueId } from "./document-structure";

export const MAX_SVG_BYTES = DIAGRAM_LIMITS.svgBytes;
export const MAX_TOTAL_ASSET_BYTES = DIAGRAM_LIMITS.totalAssetBytes;

export type SvgAssetImportErrorCode = "svg-too-large" | "invalid-svg" | "total-assets-too-large" | "too-many-assets";

export type SvgAssetImportError = {
  readonly code: SvgAssetImportErrorCode;
  readonly message: string;
};

export type SvgAssetImport = { doc: DiagramDocument; assetId: string };

/**
 * A readable asset id from a file or icon name, so the panels can still tell unlabelled icons apart.
 * DGM ids start with a letter, and downloaded file names can be very long.
 */
function assetIdBase(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+/, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return slug || "icon";
}

export function importSvgAssetResult(
  doc: DiagramDocument,
  rawSvg: string,
  name = "",
): Result<SvgAssetImport, SvgAssetImportError> {
  if (utf8ByteLength(rawSvg) > MAX_SVG_BYTES) {
    return err({
      code: "svg-too-large",
      message: `SVG exceeds ${Math.round(MAX_SVG_BYTES / 1024)}KB limit`,
    });
  }
  const sanitized = sanitizeSvgResult(rawSvg);
  if (sanitized.isErr()) {
    return err({ code: "invalid-svg", message: sanitized.error.message });
  }
  const next = cloneDocument(doc);
  if (!next.assets) next.assets = [];
  // Assets parsed from source carry no hash, so compare the sanitized markup as well.
  const existing = next.assets.find(
    (asset) => asset.hash === sanitized.value.hash || asset.content === sanitized.value.content,
  );
  if (existing) return ok({ doc: next, assetId: existing.id });
  if (next.assets.length >= DIAGRAM_LIMITS.assets) {
    return err({ code: "too-many-assets", message: `A diagram holds up to ${DIAGRAM_LIMITS.assets} custom icons` });
  }
  const totalBytes = next.assets.reduce((sum, asset) => sum + utf8ByteLength(asset.content), 0);
  if (totalBytes + utf8ByteLength(sanitized.value.content) > MAX_TOTAL_ASSET_BYTES) {
    return err({
      code: "total-assets-too-large",
      message: "Total embedded asset size limit reached",
    });
  }
  const id = uniqueId(next, assetIdBase(name));
  const asset: DiagramAsset = {
    id,
    kind: "svg",
    content: sanitized.value.content,
    intrinsicW: sanitized.value.intrinsicW,
    intrinsicH: sanitized.value.intrinsicH,
    hash: sanitized.value.hash,
  };
  next.assets.push(asset);
  return ok({ doc: next, assetId: id });
}

/** Drop embedded icons that `removed` resources used and nothing in `doc` uses any more. */
export function releaseAssets(doc: DiagramDocument, removed: DiagramDocument["resources"]): void {
  const released = new Set(removed.map((resource) => resource.props.iconAsset).filter(Boolean));
  if (!released.size) return;
  for (const resource of doc.resources) released.delete(resource.props.iconAsset);
  if (!released.size) return;
  doc.assets = doc.assets?.filter((asset) => !released.has(asset.id));
}
