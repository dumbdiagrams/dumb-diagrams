import type { CatalogEntry } from "@dumb-diagrams/runtime/catalog";

export const CATALOG_DRAG_MIME = "application/x-dumb-diagrams-catalog";

export type CatalogDragPayload = {
  type: string;
  assetKind?: CatalogEntry["assetKind"];
};

export function serializeCatalogDragPayload(entry: Pick<CatalogEntry, "type" | "assetKind">): string {
  return JSON.stringify({
    type: entry.type,
    assetKind: entry.assetKind,
  } satisfies CatalogDragPayload);
}

export function parseCatalogDragPayload(value: string): CatalogDragPayload | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const payload = parsed as Partial<CatalogDragPayload>;
    if (typeof payload.type !== "string" || !payload.type) return null;
    if (payload.assetKind !== undefined && payload.assetKind !== "resource" && payload.assetKind !== "group")
      return null;
    return {
      type: payload.type,
      assetKind: payload.assetKind,
    };
  } catch {
    return null;
  }
}

export const CUSTOM_ICON_DRAG_MIME = "application/x-dumb-diagrams-custom-icon";

/** A custom icon being dragged: either a library icon (its SVG) or one already embedded in the diagram. */
export type CustomIconDragPayload = { id?: string; name: string } & ({ svg: string } | { assetId: string });

export function parseCustomIconDragPayload(value: string): CustomIconDragPayload | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const { id, name, svg, assetId } = parsed as Record<string, unknown>;
    if (typeof name !== "string") return null;
    const base = typeof id === "string" ? { id, name } : { name };
    if (typeof svg === "string") return { ...base, svg };
    return typeof assetId === "string" ? { ...base, assetId } : null;
  } catch {
    return null;
  }
}

export const NOTE_DRAG_MIME = "application/x-dumb-diagrams-note";

const STUDIO_DRAG_MIMES = [CATALOG_DRAG_MIME, CUSTOM_ICON_DRAG_MIME, NOTE_DRAG_MIME];

/** True for the studio's own cards, even when the browser also attached their picture as a file. */
export function isStudioDrag(types: readonly string[]): boolean {
  return STUDIO_DRAG_MIMES.some((mime) => types.includes(mime));
}

export function parseNoteDragStyle(value: string): string | null {
  return value && /^[a-z-]+$/.test(value) ? value : null;
}
