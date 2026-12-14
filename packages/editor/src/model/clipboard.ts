import type {
  DiagramAsset,
  DiagramDocument,
  LayoutResult,
  PlaceOverride,
  Point,
  Side,
  ValidationOptions,
} from "@dumb-diagrams/runtime/core";
import {
  DIAGRAM_LIMITS,
  EDGE_COLOR_VALUES,
  getDefaultView,
  hasErrors,
  utf8ByteLength,
  validateDocument,
} from "@dumb-diagrams/runtime/core";
import { getCatalogMap } from "@dumb-diagrams/runtime/catalog";
import { ANNOTATION_SIZE_RANGE } from "@dumb-diagrams/runtime/dsl";
import { resolveAnnotationBounds, sanitizeSvgResult } from "@dumb-diagrams/runtime/render";
import { err, ok, type Result } from "neverthrow";

import { collectChildren, cloneDocument, shiftedPlace, uniqueId } from "./document-structure";
import { growToHold } from "./grouping";
import { findFreeOffset, type Piece } from "./placement";
import { isSelectionItem, type Selection } from "./types";

export type ClipboardErrorCode =
  | "clipboard-too-large"
  | "clipboard-invalid-json"
  | "clipboard-unsupported"
  | "clipboard-object-limit"
  | "clipboard-invalid-group"
  | "clipboard-invalid-resource"
  | "clipboard-invalid-edge"
  | "clipboard-invalid-annotation"
  | "clipboard-invalid-asset"
  | "clipboard-invalid-ancestor"
  | "clipboard-invalid-legacy-item"
  | "clipboard-document-invalid";

export type ClipboardError = {
  readonly code: ClipboardErrorCode;
  readonly message: string;
};

export type ClipboardPasteResult = {
  doc: DiagramDocument;
  selection: Selection;
};

type ClipboardResult<T> = Result<T, ClipboardError>;

const clipboardError = (code: ClipboardErrorCode, message: string): ClipboardError => ({ code, message });

/**
 * `layout` records where every copied item is currently drawn. Without it, items that have no saved position
 * carry none, and all of their copies land on the same spot.
 */
export function serializeClipboardResult(
  doc: DiagramDocument,
  selection: Selection,
  layout?: LayoutResult,
): ClipboardResult<string> {
  const included = new Set<string>();
  const selectedEdges = new Set<string>();
  const selectedAnnotations = new Set<string>();
  for (const item of selection) {
    if (item.kind === "edge") selectedEdges.add(item.id);
    else if (item.kind === "annotation") selectedAnnotations.add(item.id);
    else {
      included.add(item.id);
      if (item.kind === "group") collectChildren(doc, item.id, included);
    }
  }
  const groupById = new Map(doc.groups.map((group) => [group.id, group]));
  const copiedGroupIds = new Set(doc.groups.filter((group) => included.has(group.id)).map((group) => group.id));
  const parentIds = [
    ...doc.resources.filter((resource) => included.has(resource.id)).map((resource) => resource.parent),
    ...doc.groups.filter((group) => included.has(group.id)).map((group) => group.parent),
  ];
  for (const parentId of parentIds) {
    let currentId = parentId;
    while (currentId) {
      const parent = groupById.get(currentId);
      if (!parent) break;
      copiedGroupIds.add(parent.id);
      currentId = parent.parent;
    }
  }
  const copiedResources = doc.resources.filter((resource) => included.has(resource.id));
  const copiedGroups = doc.groups
    .filter((group) => copiedGroupIds.has(group.id))
    .map((group) => ({
      ...group,
      children: group.children.filter((childId) => included.has(childId) || copiedGroupIds.has(childId)),
      borderChildren: group.borderChildren?.filter((child) => included.has(child.id) || copiedGroupIds.has(child.id)),
      overlayTargets: group.overlayTargets?.filter(
        (targetId) => included.has(targetId) || copiedGroupIds.has(targetId),
      ),
    }));
  const copiedEdges = doc.edges.filter(
    (edge) => selectedEdges.has(edge.id) || (included.has(edge.source) && included.has(edge.target)),
  );
  const copiedAnnotations = doc.annotations.filter((annotation) => selectedAnnotations.has(annotation.id));
  const itemCount = copiedGroups.length + copiedResources.length + copiedEdges.length + copiedAnnotations.length;
  if (itemCount > DIAGRAM_LIMITS.clipboardItems) {
    return err(
      clipboardError(
        "clipboard-object-limit",
        `Selection exceeds the ${DIAGRAM_LIMITS.clipboardItems}-object clipboard limit`,
      ),
    );
  }
  const assetIds = new Set(
    copiedResources
      .map((resource) => resource.props.iconAsset)
      .filter((value): value is string => typeof value === "string"),
  );
  const placeOf = renderedPlaces(doc, layout);
  const payload = {
    type: "dumb-diagrams/clipboard",
    groups: copiedGroups.map((group) => ({ group, place: placeOf.entity(group.id) })),
    ancestorGroups: [...copiedGroupIds].filter((id) => !included.has(id)),
    resources: copiedResources.map((resource) => ({ resource, place: placeOf.entity(resource.id) })),
    edges: copiedEdges,
    annotations: copiedAnnotations.map((annotation) => ({ annotation, place: placeOf.annotation(annotation.id) })),
    assets: (doc.assets ?? []).filter((asset) => assetIds.has(asset.id)),
    items: selection,
  };
  const serialized = JSON.stringify(payload);
  if (utf8ByteLength(serialized) > DIAGRAM_LIMITS.clipboardBytes) {
    return err(clipboardError("clipboard-too-large", "Selection exceeds the 512 KiB clipboard limit"));
  }
  return ok(serialized);
}

/** Saved places, completed with the geometry on screen. Other settings of a saved place are kept. */
function renderedPlaces(doc: DiagramDocument, layout: LayoutResult | undefined) {
  const view = getDefaultView(doc);
  const nodes = new Map(layout?.nodes.map((node) => [node.id, node.obstacle]));
  const groups = new Map(layout?.groups.map((group) => [group.id, group.bounds]));
  const notes = layout ? resolveAnnotationBounds(doc, layout) : {};
  const at = (place: PlaceOverride | undefined, rect: Point | undefined) =>
    rect ? { ...place, x: rect.x, y: rect.y } : place;
  return {
    entity: (id: string) => {
      const bounds = groups.get(id);
      return bounds ? { ...view.places[id], ...bounds } : at(view.places[id], nodes.get(id));
    },
    annotation: (id: string) => at(view.annotations?.[id], notes[id]),
  };
}

/** Copies go to the nearest free spot, inside the same boundaries as their originals, which grow if need be. */
export function duplicateSelectionResult(
  doc: DiagramDocument,
  selection: Selection,
  layout: LayoutResult,
  explicitOffset?: Point,
  validation: ValidationOptions = { enforceCatalogRules: false },
) {
  return serializeClipboardResult(doc, selection, layout).andThen((payload) => {
    const pieces = duplicatedPieces(doc, selection, layout);
    const offset = explicitOffset ?? findFreeOffset(doc, layout, pieces);
    return insertClipboard(doc, payload, { offset }, validation).map((copy) => {
      const held = pieces.map(({ parent, rect }) => ({
        parent,
        rect: { ...rect, x: rect.x + offset.x, y: rect.y + offset.y },
      }));
      return { ...copy, doc: growToHold(copy.doc, held, layout) };
    });
  });
}

/** Where the outermost selected items are drawn; whatever is inside them moves with them. */
function duplicatedPieces(doc: DiagramDocument, selection: Selection, layout: LayoutResult): Piece[] {
  const selected = new Set(selection.map((item) => item.id));
  const items = new Map([...doc.groups, ...doc.resources].map((item) => [item.id, item]));
  const carried = (id: string) => {
    const seen = new Set<string>();
    for (let parent = items.get(id)?.parent; parent && !seen.has(parent); parent = items.get(parent)?.parent) {
      if (selected.has(parent)) return true;
      seen.add(parent);
    }
    return false;
  };
  const notes = resolveAnnotationBounds(doc, layout);
  return [...selected].flatMap((id) => {
    const boundary = layout.groups.find((group) => group.id === id);
    const rect = boundary?.bounds ?? layout.nodes.find((node) => node.id === id)?.obstacle ?? notes[id];
    if (!rect || carried(id)) return [];
    const onEdge = doc.groups.some((group) => group.borderChildren?.some((child) => child.id === id));
    const centre = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
    const inside = new Set<string>([id]);
    collectChildren(doc, id, inside);
    const over = layout.groups.filter(
      ({ id: other, bounds }) =>
        !inside.has(other) &&
        centre.x >= bounds.x &&
        centre.x <= bounds.x + bounds.w &&
        centre.y >= bounds.y &&
        centre.y <= bounds.y + bounds.h,
    );
    return [{ rect, parent: onEdge ? undefined : items.get(id)?.parent, over: new Set(over.map((group) => group.id)) }];
  });
}

/** Pastes with the top-left corner of the copied items at `at`. */
export function pasteClipboardResult(
  doc: DiagramDocument,
  payload: string,
  at: Point,
  validation: ValidationOptions = { enforceCatalogRules: false },
): ClipboardResult<ClipboardPasteResult> {
  return insertClipboard(doc, payload, { at }, validation);
}

function insertClipboard(
  doc: DiagramDocument,
  payload: string,
  target: { at: Point } | { offset: Point },
  validation: ValidationOptions,
): ClipboardResult<ClipboardPasteResult> {
  if (utf8ByteLength(payload) > DIAGRAM_LIMITS.clipboardBytes) {
    return err(clipboardError("clipboard-too-large", "Clipboard payload exceeds the 512 KiB limit"));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return err(clipboardError("clipboard-invalid-json", "Clipboard payload is not valid JSON"));
  }
  const decoded = decodeClipboardPayload(parsed);
  if (decoded.isErr()) return err(decoded.error);
  const data = decoded.value;
  let next = cloneDocument(doc);
  const view = getDefaultView(next);
  const copiedGroups = data.groups ?? legacyClipboardGroups(data.items ?? []);
  const ancestorGroups = new Set(data.ancestorGroups ?? []);
  // A duplicate stays in the boundaries it came from; a paste brings copies of them along.
  const reusedGroups = "offset" in target ? ancestorGroups : new Set<string>();
  const groups = copiedGroups.filter((item) => !reusedGroups.has(item.group.id));
  const resources = data.resources ?? legacyClipboardResources(data.items ?? []);
  const edges = data.edges ?? legacyClipboardEdges(data.items ?? []);
  const annotations = data.annotations ?? legacyClipboardAnnotations(data.items ?? []);
  const assets = data.assets ?? [];
  const itemCount = groups.length + resources.length + edges.length + annotations.length;
  if (itemCount > DIAGRAM_LIMITS.clipboardItems) {
    return err(
      clipboardError(
        "clipboard-object-limit",
        `Clipboard payload exceeds the ${DIAGRAM_LIMITS.clipboardItems}-object limit`,
      ),
    );
  }
  const idMap = new Map<string, string>();
  const assetMap = new Map<string, string>();
  const created: Selection = [];
  const { dx, dy } =
    "offset" in target
      ? { dx: target.offset.x, dy: target.offset.y }
      : offsetTo(
          target.at,
          [...groups, ...resources, ...annotations].map((item) => item.place),
        );

  for (const asset of assets) {
    const sanitized = sanitizeSvgResult(asset.content);
    if (sanitized.isErr()) {
      return err(clipboardError("clipboard-invalid-asset", `Clipboard asset ${asset.id}: ${sanitized.error.message}`));
    }
    // Copying within a diagram (or pasting twice) reuses the icon that is already embedded.
    const existing = next.assets?.find((candidate) => candidate.content === sanitized.value.content);
    if (existing) {
      assetMap.set(asset.id, existing.id);
      continue;
    }
    const id = uniqueId(next, asset.id);
    assetMap.set(asset.id, id);
    next.assets = [
      ...(next.assets ?? []),
      {
        id,
        kind: "svg",
        content: sanitized.value.content,
        intrinsicW: sanitized.value.intrinsicW,
        intrinsicH: sanitized.value.intrinsicH,
        hash: sanitized.value.hash,
      },
    ];
  }
  for (const id of reusedGroups) idMap.set(id, id);
  for (const item of groups) idMap.set(item.group.id, uniqueId(next, item.group.id));
  for (const item of resources) idMap.set(item.resource.id, uniqueId(next, item.resource.id));
  for (const item of annotations) idMap.set(item.annotation.id, uniqueId(next, item.annotation.id));

  for (const item of groups) {
    const group = structuredClone(item.group);
    const id = idMap.get(group.id)!;
    group.id = id;
    group.parent = group.parent ? idMap.get(group.parent) : undefined;
    group.children = group.children.map((child) => idMap.get(child)).filter((child): child is string => Boolean(child));
    group.borderChildren = group.borderChildren
      ?.map((child) => ({ ...child, id: idMap.get(child.id) }))
      .filter((child): child is { id: string; side: Side } => Boolean(child.id));
    group.overlayTargets = group.overlayTargets
      ?.map((target) => idMap.get(target))
      .filter((target): target is string => Boolean(target));
    next.groups.push(group);
    if (group.parent && reusedGroups.has(group.parent)) joinBoundary(next, group.parent, item.group.id, id);
    view.places[id] = shiftedPlace(item.place, dx, dy);
    if (!ancestorGroups.has(item.group.id)) created.push({ kind: "group", id });
  }
  for (const item of resources) {
    const resource = structuredClone(item.resource);
    const id = idMap.get(resource.id)!;
    resource.id = id;
    resource.parent = resource.parent ? idMap.get(resource.parent) : undefined;
    if (typeof resource.props.iconAsset === "string") {
      resource.props.iconAsset = assetMap.get(resource.props.iconAsset) ?? resource.props.iconAsset;
    }
    next.resources.push(resource);
    if (resource.parent) joinBoundary(next, resource.parent, item.resource.id, id);
    view.places[id] = shiftedPlace(item.place, dx, dy);
    created.push({ kind: "resource", id });
  }
  for (const edge of edges) {
    const cloned = structuredClone(edge);
    cloned.id = uniqueId(next, cloned.id);
    cloned.source = idMap.get(cloned.source) ?? cloned.source;
    cloned.target = idMap.get(cloned.target) ?? cloned.target;
    next.edges.push(cloned);
    created.push({ kind: "edge", id: cloned.id });
  }
  for (const item of annotations) {
    const annotation = structuredClone(item.annotation);
    const id = idMap.get(annotation.id)!;
    annotation.id = id;
    annotation.anchor = annotation.anchor ? idMap.get(annotation.anchor) : undefined;
    next.annotations.push(annotation);
    if (!view.annotations) view.annotations = {};
    view.annotations[id] = shiftedPlace(item.place, dx, dy);
    created.push({ kind: "annotation", id });
  }
  const issues = validateDocument(next, getCatalogMap(), validation);
  if (hasErrors(issues)) {
    return err(clipboardError("clipboard-document-invalid", issues[0]?.message ?? "Clipboard payload is invalid"));
  }
  return ok({ doc: next, selection: created });
}

/** The copies' shared top-left corner, whatever order they were selected in, moves to `at`. */
function offsetTo(at: Point, places: Array<PlaceOverride | undefined>) {
  const xs = places.flatMap((place) => (place?.x === undefined ? [] : [place.x]));
  const ys = places.flatMap((place) => (place?.y === undefined ? [] : [place.y]));
  return { dx: at.x - (xs.length ? Math.min(...xs) : 0), dy: at.y - (ys.length ? Math.min(...ys) : 0) };
}

/** Lists a copy in its boundary the way the original is listed: on the edge or inside. */
function joinBoundary(doc: DiagramDocument, groupId: string, originalId: string, copyId: string): void {
  const group = doc.groups.find((candidate) => candidate.id === groupId);
  if (!group || group.children.includes(copyId)) return;
  const onEdge = group.borderChildren?.find((child) => child.id === originalId);
  if (onEdge) group.borderChildren?.push({ id: copyId, side: onEdge.side });
  if (!onEdge || group.children.includes(originalId)) group.children.push(copyId);
}

type ClipboardData = {
  type: string;
  items?: Array<Record<string, unknown>>;
  groups?: Array<{ group: DiagramDocument["groups"][number]; place?: PlaceOverride }>;
  ancestorGroups?: string[];
  resources?: Array<{ resource: DiagramDocument["resources"][number]; place?: PlaceOverride }>;
  edges?: DiagramDocument["edges"];
  annotations?: Array<{ annotation: DiagramDocument["annotations"][number]; place?: PlaceOverride }>;
  assets?: DiagramAsset[];
};

function decodeClipboardPayload(input: unknown): Result<ClipboardData, ClipboardError> {
  if (!isRecord(input) || input.type !== "dumb-diagrams/clipboard") {
    return err(clipboardError("clipboard-unsupported", "Unsupported clipboard payload"));
  }
  for (const key of ["groups", "resources", "edges", "annotations", "assets", "items", "ancestorGroups"] as const) {
    if (input[key] !== undefined && !Array.isArray(input[key])) {
      return err(clipboardError("clipboard-invalid-json", `Clipboard ${key} must be an array`));
    }
  }
  const groups = input.groups as unknown[] | undefined;
  const resources = input.resources as unknown[] | undefined;
  const edges = input.edges as unknown[] | undefined;
  const annotations = input.annotations as unknown[] | undefined;
  const assets = input.assets as unknown[] | undefined;
  const modernItemCount =
    (groups?.length ?? 0) + (resources?.length ?? 0) + (edges?.length ?? 0) + (annotations?.length ?? 0);
  const legacyItemCount = (input.items as unknown[] | undefined)?.length ?? 0;
  if (modernItemCount > DIAGRAM_LIMITS.clipboardItems || legacyItemCount > DIAGRAM_LIMITS.clipboardItems) {
    return err(
      clipboardError(
        "clipboard-object-limit",
        `Clipboard payload exceeds the ${DIAGRAM_LIMITS.clipboardItems}-object limit`,
      ),
    );
  }
  if (groups?.some((item) => !isRecord(item) || !validGroup(item.group) || !validPlace(item.place))) {
    return err(clipboardError("clipboard-invalid-group", "Clipboard contains an invalid group"));
  }
  if (resources?.some((item) => !isRecord(item) || !validResource(item.resource) || !validPlace(item.place))) {
    return err(clipboardError("clipboard-invalid-resource", "Clipboard contains an invalid resource"));
  }
  if (edges?.some((item) => !validEdge(item))) {
    return err(clipboardError("clipboard-invalid-edge", "Clipboard contains an invalid edge"));
  }
  if (annotations?.some((item) => !isRecord(item) || !validAnnotation(item.annotation) || !validPlace(item.place))) {
    return err(clipboardError("clipboard-invalid-annotation", "Clipboard contains an invalid annotation"));
  }
  if (assets?.some((item) => !validAsset(item))) {
    return err(clipboardError("clipboard-invalid-asset", "Clipboard contains an invalid asset"));
  }
  if ((input.ancestorGroups as unknown[] | undefined)?.some((id) => typeof id !== "string")) {
    return err(clipboardError("clipboard-invalid-ancestor", "Clipboard ancestor group ids must be strings"));
  }
  if ((input.items as unknown[] | undefined)?.some((item) => !validLegacyClipboardItem(item))) {
    return err(clipboardError("clipboard-invalid-legacy-item", "Clipboard legacy items are invalid"));
  }
  return ok(input as ClipboardData);
}

function validLegacyClipboardItem(value: unknown): boolean {
  if (!isRecord(value) || !validPlace(value.place)) return false;
  if (typeof value.id === "string" && isSelectionItem(value)) return true;
  if (value.kind === "group") return validGroup(value.group);
  if (value.kind === "resource") return validResource(value.resource);
  if (value.kind === "edge") return validEdge(value.edge);
  if (value.kind === "annotation") return validAnnotation(value.annotation);
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validGroup(value: unknown): boolean {
  const groupKinds = new Set([
    "cloud",
    "account",
    "region",
    "vpc",
    "az",
    "subnet",
    "subnet-public",
    "subnet-private",
    "logical",
    "overlay",
    "auto-scaling",
    "ec2-instance",
    "elastic-beanstalk",
    "spot-fleet",
    "step-functions",
  ]);
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.kind === "string" &&
    groupKinds.has(value.kind) &&
    typeof value.label === "string" &&
    Array.isArray(value.children) &&
    value.children.every((id) => typeof id === "string") &&
    (value.parent === undefined || typeof value.parent === "string") &&
    (value.labelPosition === undefined || value.labelPosition === "top-left" || value.labelPosition === "top-right") &&
    (value.hideIcon === undefined || typeof value.hideIcon === "boolean") &&
    (value.style === undefined || value.style === "solid" || value.style === "dashed" || value.style === "none") &&
    (value.color === undefined || (typeof value.color === "string" && Object.hasOwn(EDGE_COLOR_VALUES, value.color))) &&
    (value.fill === undefined || value.fill === "subtle" || value.fill === "none") &&
    (value.step === undefined ||
      (typeof value.step === "number" && Number.isInteger(value.step) && value.step >= 0 && value.step <= 99))
  );
}

function validResource(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.type === "string" &&
    isRecord(value.label) &&
    (value.label.service === undefined || typeof value.label.service === "string") &&
    (value.label.hideService === undefined || typeof value.label.hideService === "boolean") &&
    (value.label.role === undefined || typeof value.label.role === "string") &&
    (value.label.position === undefined ||
      value.label.position === "top" ||
      value.label.position === "bottom" ||
      value.label.position === "left" ||
      value.label.position === "right") &&
    (value.role === "primary" || value.role === "secondary" || value.role === "border") &&
    isRecord(value.props) &&
    (value.parent === undefined || typeof value.parent === "string")
  );
}

function validEdge(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.source === "string" &&
    typeof value.target === "string" &&
    (value.style === "solid" || value.style === "dashed") &&
    (value.kind === undefined ||
      value.kind === "flow" ||
      value.kind === "bidirectional" ||
      value.kind === "peer" ||
      value.kind === "fail") &&
    (value.color === undefined || (typeof value.color === "string" && Object.hasOwn(EDGE_COLOR_VALUES, value.color)))
  );
}

function validAnnotation(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.text === "string" &&
    (value.anchor === undefined || typeof value.anchor === "string") &&
    (value.style === undefined ||
      value.style === "text" ||
      value.style === "paper" ||
      value.style === "code" ||
      value.style === "callout" ||
      value.style === "checklist") &&
    (value.font === undefined || value.font === "sans" || value.font === "serif" || value.font === "mono") &&
    (value.fontSize === undefined ||
      (typeof value.fontSize === "number" &&
        value.fontSize >= ANNOTATION_SIZE_RANGE.min &&
        value.fontSize <= ANNOTATION_SIZE_RANGE.max)) &&
    (value.align === undefined || value.align === "left" || value.align === "center" || value.align === "right") &&
    [value.background, value.color].every(
      (color) => color === undefined || (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)),
    )
  );
}

function validAsset(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.kind === "svg" &&
    typeof value.content === "string" &&
    typeof value.intrinsicW === "number" &&
    typeof value.intrinsicH === "number"
  );
}

function validPlace(value: unknown): boolean {
  if (value === undefined) return true;
  if (!isRecord(value)) return false;
  return ["x", "y", "w", "h", "zIndex"].every(
    (key) => value[key] === undefined || (typeof value[key] === "number" && Number.isFinite(value[key])),
  );
}

function legacyClipboardGroups(items: Array<Record<string, unknown>>) {
  return items
    .filter((item) => item.kind === "group" && item.group)
    .map((item) => ({ group: item.group as DiagramDocument["groups"][number], place: item.place as PlaceOverride }));
}

function legacyClipboardResources(items: Array<Record<string, unknown>>) {
  return items
    .filter((item) => item.kind === "resource" && item.resource)
    .map((item) => ({
      resource: item.resource as DiagramDocument["resources"][number],
      place: item.place as PlaceOverride,
    }));
}

function legacyClipboardEdges(items: Array<Record<string, unknown>>) {
  return items
    .filter((item) => item.kind === "edge" && item.edge)
    .map((item) => item.edge as DiagramDocument["edges"][number]);
}

function legacyClipboardAnnotations(items: Array<Record<string, unknown>>) {
  return items
    .filter((item) => item.kind === "annotation" && item.annotation)
    .map((item) => ({
      annotation: item.annotation as DiagramDocument["annotations"][number],
      place: item.place as PlaceOverride,
    }));
}
