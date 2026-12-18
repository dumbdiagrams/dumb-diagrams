import type { DiagramDocument, GroupKind, LayoutResult, Point, Rect } from "@dumb-diagrams/runtime/core";
import { getDefaultView } from "@dumb-diagrams/runtime/core";
import { getCatalogEntry, isPortableProvider, type CatalogEntry } from "@dumb-diagrams/runtime/catalog";
import { addGroupResult, addResourceResult } from "../model/catalog-placement";
import type { Selection, SelectionItem } from "../model/types";
import { snapPoint } from "../grid";
import { besideStart, insideStart, rootInsertionPoint, settleItems } from "./insertion-point";
import { growToHold } from "../model/grouping";
import { boundaryDestination, drawnSize } from "../model/placement";
import { parseCatalogDragPayload } from "../catalog-dnd";
import { getAllowMixedClouds, MIXED_CLOUDS_SETTINGS_HINT } from "./mixed-clouds";

export type CatalogPlacement = { parent: string | undefined; at: Point };
type CatalogContext = { doc: DiagramDocument; layout: LayoutResult; selection: Selection; snapToGrid: boolean };
type CatalogActionsOptions = {
  context: CatalogContext | null;
  commit: (doc: DiagramDocument) => boolean;
  selectInserted: (item: SelectionItem) => void;
  /** The uncovered part of the canvas, so click-added items do not land out of sight. */
  visibleArea?: () => Rect | undefined;
  notify: (message: string) => void;
};

export function insertionPoint(layout: LayoutResult, parent?: string): Point {
  const group = parent ? layout.groups.find((candidate) => candidate.id === parent) : undefined;
  return group
    ? {
        x: group.content.x + Math.max(24, group.content.w / 2 - 40),
        y: group.content.y + Math.max(24, group.content.h / 2 - 40),
      }
    : { x: Math.max(48, layout.width / 2 - 40), y: Math.max(48, layout.height / 2 - 40) };
}

/** The innermost boundary whose content area holds the point. */
export function groupAt(layout: LayoutResult, point: Point): string | undefined {
  return layout.groups
    .filter(
      ({ content }) =>
        point.x >= content.x &&
        point.x <= content.x + content.w &&
        point.y >= content.y &&
        point.y <= content.y + content.h,
    )
    .sort((a, b) => a.content.w * a.content.h - b.content.w * b.content.h)[0]?.id;
}

const CLOUD_NAMES: Record<string, string> = { aws: "AWS", azure: "Azure", gcp: "GCP", sap: "SAP" };

/** The first cloud provider the diagram draws from, whether or not mixing clouds is allowed. */
export function documentProvider(doc: DiagramDocument): CatalogEntry["provider"] | undefined {
  for (const type of [...doc.resources.map((resource) => resource.type), ...doc.groups.map((group) => group.type)]) {
    const provider = type ? getCatalogEntry(type)?.provider : undefined;
    if (provider && !isPortableProvider(provider)) return provider;
  }
  return undefined;
}

/** The cloud a diagram is committed to once it holds one of that provider's items; none when mixing is allowed. */
export function lockedProvider(doc: DiagramDocument): CatalogEntry["provider"] | undefined {
  return getAllowMixedClouds() ? undefined : documentProvider(doc);
}

export function providerConflict(
  locked: CatalogEntry["provider"] | undefined,
  provider: CatalogEntry["provider"],
): string | undefined {
  if (!locked || isPortableProvider(provider) || provider === locked) return undefined;
  const current = CLOUD_NAMES[locked] ?? locked;
  return `This diagram uses ${current}. Remove its ${current} items to add ${CLOUD_NAMES[provider] ?? provider} ones. ${MIXED_CLOUDS_SETTINGS_HINT}`;
}

/** Shown above a catalog that has dimmed cards, which otherwise only explain themselves on hover. */
export function lockedCatalogNote(locked: CatalogEntry["provider"] | undefined): string | undefined {
  if (!locked || isPortableProvider(locked)) return undefined;
  const current = CLOUD_NAMES[locked] ?? locked;
  return `Dimmed items belong to other clouds. This diagram uses ${current}; remove its ${current} items to use them. ${MIXED_CLOUDS_SETTINGS_HINT}`;
}

/** The boundary a resource added without dropping goes into: the selected one, or the one holding the selected resource. */
export const SOURCE_BLOCKED = "Fix the source error before editing the diagram";

export function selectedBoundary(doc: DiagramDocument, selection: Selection): string | undefined {
  const primary = selection[0];
  if (primary?.kind === "group") return primary.id;
  return primary?.kind === "resource"
    ? doc.resources.find((resource) => resource.id === primary.id)?.parent
    : undefined;
}

function documentForCatalogEntry(doc: DiagramDocument, entry: CatalogEntry): DiagramDocument {
  if (isPortableProvider(entry.provider)) return doc;

  // An empty canvas adopts the first provider added.
  return documentProvider(doc) || doc.grammar === entry.provider ? doc : { ...doc, grammar: entry.provider };
}

/** Resolve catalog placement and publish before selecting the inserted entity. */
export function createCatalogActions({ context, commit, selectInserted, visibleArea, notify }: CatalogActionsOptions) {
  /** Give a just-added item its position: where it was dropped, or a free spot when it was added by click. */
  const positioned = (
    added: DiagramDocument,
    id: string,
    kind: GroupKind | undefined,
    { parent, beside }: { parent: string | undefined; beside?: string },
    requested: CatalogPlacement | undefined,
  ): DiagramDocument => {
    const { doc, layout, snapToGrid } = context!;
    const size = drawnSize(added, id);
    // A dropped item stays under the pointer; only its boundary adjusts to it.
    if (requested) return growToHold(added, [{ parent, rect: { ...requested.at, ...size } }], layout);
    const alone = !parent && !beside;
    const start = beside
      ? besideStart(layout, beside, snapToGrid)
      : parent
        ? insideStart(layout, parent, size, !kind, snapToGrid)
        : snapPoint(rootInsertionPoint(doc, layout, kind ? 360 : 240, size, visibleArea?.()), snapToGrid);
    const view = getDefaultView(added);
    view.places[id] = { ...view.places[id], x: Math.round(start.x), y: Math.round(start.y) };
    return alone ? added : settleItems(doc, layout, added, [id], parent, beside ? visibleArea?.() : undefined);
  };
  const insert = (entry: CatalogEntry, kind?: GroupKind, requested?: CatalogPlacement) => {
    if (!context) {
      notify(SOURCE_BLOCKED);
      return;
    }
    try {
      const conflict = providerConflict(lockedProvider(context.doc), entry.provider);
      if (conflict) {
        notify(conflict);
        return;
      }
      const primary = context.selection[0];
      const selected = !requested && primary?.kind === "group" ? primary.id : undefined;
      const destination: { parent: string | undefined; beside?: string } = requested
        ? { parent: requested.parent }
        : kind
          ? selected
            ? boundaryDestination(context.doc, selected, kind, entry.type)
            : { parent: undefined }
          : { parent: selectedBoundary(context.doc, context.selection) };
      const { parent } = destination;
      const doc = documentForCatalogEntry(context.doc, entry);
      const at = requested?.at ?? { x: 0, y: 0 };
      const result = kind
        ? addGroupResult(doc, kind, entry.name, parent, at, entry.type)
        : addResourceResult(doc, entry, parent, at);
      if (result.isErr()) {
        notify(result.error.message);
        return;
      }
      if (!commit(positioned(result.value.doc, result.value.id, kind, destination, requested))) return;
      selectInserted({ kind: kind ? "group" : "resource", id: result.value.id });
    } catch (cause) {
      console.error("Catalog insertion failed", cause);
      notify("Catalog insertion failed unexpectedly. Your diagram was not changed.");
    }
  };
  const addBoundary = () => {
    const entry = getCatalogEntry("cloud-agnostic.boundary");
    if (!entry) {
      notify("That catalog item is no longer available.");
      return;
    }
    insert({ ...entry, name: "Boundary" }, "logical");
  };
  const drop = (payloadText: string, point: Point) => {
    if (!context) {
      notify(SOURCE_BLOCKED);
      return;
    }
    const payload = parseCatalogDragPayload(payloadText);
    if (!payload) return;
    const entry = getCatalogEntry(payload.type);
    if (!entry || (payload.assetKind && payload.assetKind !== entry.assetKind)) {
      notify("That catalog item is no longer available.");
      return;
    }
    const parent = groupAt(context.layout, point);
    insert(entry, entry.assetKind === "group" ? ((entry.groupKind as GroupKind) ?? "logical") : undefined, {
      parent,
      at: snapPoint(point, context.snapToGrid),
    });
  };
  return {
    addCatalogResource: (entry: CatalogEntry, placement?: CatalogPlacement) => insert(entry, undefined, placement),
    addCatalogGroup: (entry: CatalogEntry, kind: GroupKind, placement?: CatalogPlacement) =>
      insert(entry, kind, placement),
    addBoundary,
    drop,
  };
}
