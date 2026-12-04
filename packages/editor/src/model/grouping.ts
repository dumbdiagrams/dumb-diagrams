import type { DiagramDocument, LayoutResult, Rect, Side } from "@dumb-diagrams/runtime/core";
import { getDefaultView } from "@dumb-diagrams/runtime/core";
import { GROUP_STYLES } from "@dumb-diagrams/runtime/grammar-aws";

import { cloneDocument, collectChildren, uniqueId } from "./document-structure";
import { grownBoundary } from "./placement";
import type { Selection, SelectionItem } from "./types";

/** Move an item between semantic groups while leaving all authored geometry absolute. */
export function reparentPreservingAbsolutePosition(
  doc: DiagramDocument,
  item: SelectionItem | string,
  newParentId?: string,
): DiagramDocument {
  const id = typeof item === "string" ? item : item.id;
  const kind =
    typeof item === "string" ? (doc.groups.some((group) => group.id === id) ? "group" : "resource") : item.kind;
  if (kind !== "group" && kind !== "resource") return doc;

  const movedGroup = kind === "group" ? doc.groups.find((group) => group.id === id) : undefined;
  const movedResource = kind === "resource" ? doc.resources.find((resource) => resource.id === id) : undefined;
  if (!movedGroup && !movedResource) return doc;

  const newParent = newParentId ? doc.groups.find((group) => group.id === newParentId) : undefined;
  if (newParentId && !newParent) return doc;
  if (newParentId === id) return doc;
  if (movedGroup && newParent && isDescendant(doc, movedGroup.id, newParent.id)) return doc;

  const next = cloneDocument(doc);
  for (const group of next.groups) {
    group.children = group.children.filter((childId) => childId !== id);
    group.borderChildren = group.borderChildren?.filter((child) => child.id !== id);
  }
  if (movedGroup) next.groups.find((group) => group.id === id)!.parent = newParentId;
  if (movedResource) next.resources.find((resource) => resource.id === id)!.parent = newParentId;
  if (newParent) {
    const destination = next.groups.find((group) => group.id === newParent.id)!;
    destination.children = [...destination.children.filter((childId) => childId !== id), id];
  }
  return next;
}

/**
 * Group a set of direct siblings using their rendered geometry.
 *
 * A new logical group is created only when the selection includes no boundary
 * and none already encloses it. Otherwise the items move into an existing
 * boundary, following how the selected boundaries are drawn inside each other,
 * and a boundary grows if one of its new members sticks out. Selected items and
 * their laid-out descendants are pinned to their current absolute geometry
 * before their parent changes.
 */
export function groupSelection(
  doc: DiagramDocument,
  selection: Selection,
  layout: LayoutResult,
  label = "",
): { doc: DiagramDocument; id: string } | null {
  if (!canGroupSelection(doc, selection, layout)) return null;
  const normalized = normalizeGroupingSelection(doc, selection);
  if (!normalized) return null;

  const ids = normalized.map((item) => item.id);
  const records = normalized.map((item) => {
    const resource = item.kind === "resource" ? doc.resources.find((candidate) => candidate.id === item.id) : undefined;
    const group = item.kind === "group" ? doc.groups.find((candidate) => candidate.id === item.id) : undefined;
    return { item, resource, group, parent: resource?.parent ?? group?.parent };
  });

  const parentId = records[0]!.parent;
  const parent = parentId ? doc.groups.find((group) => group.id === parentId) : undefined;
  const siblingOrder = parent
    ? [...parent.children, ...(parent.borderChildren?.map((child) => child.id) ?? [])]
    : [
        ...doc.groups.filter((group) => !group.parent).map((group) => group.id),
        ...doc.resources.filter((resource) => !resource.parent).map((resource) => resource.id),
      ];
  const order = new Map(siblingOrder.map((id, index) => [id, index]));
  const selectionIndex = new Map(normalized.map((item, index) => [item.id, index]));
  const layoutById = rectsById(layout);
  const selectedIds = [...ids].sort((a, b) => {
    const aRect = layoutById.get(a);
    const bRect = layoutById.get(b);
    if (aRect && bRect) {
      const horizontal = doc.flow === "lr";
      const primary = horizontal ? aRect.x - bRect.x : aRect.y - bRect.y;
      if (primary !== 0) return primary;
      const secondary = horizontal ? aRect.y - bRect.y : aRect.x - bRect.x;
      if (secondary !== 0) return secondary;
    }
    return (
      (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER) ||
      selectionIndex.get(a)! - selectionIndex.get(b)!
    );
  });

  const descendantIds = new Set<string>();
  for (const record of records) {
    descendantIds.add(record.item.id);
    if (record.group) collectChildren(doc, record.group.id, descendantIds);
  }

  const geometry = [...descendantIds].map((id) => layoutById.get(id)).filter((rect): rect is Rect => Boolean(rect));
  if (geometry.length !== descendantIds.size || geometry.length === 0) return null;

  const next = cloneDocument(doc);
  const view = getDefaultView(next);
  const sourceView = getDefaultView(doc);
  for (const id of descendantIds) {
    const rect = layoutById.get(id)!;
    const existing = sourceView.places[id] ?? {};
    const isGroup = doc.groups.some((group) => group.id === id);
    view.places[id] = isGroup
      ? {
          ...existing,
          x: rect.x,
          y: rect.y,
          w: rect.w,
          h: rect.h,
          pin: true,
          manual: true,
        }
      : {
          ...existing,
          x: rect.x,
          y: rect.y,
          pin: true,
          manual: true,
        };
  }

  const plan = planGrouping(doc, normalized, layoutById);
  if (plan.kind === "adopt") {
    const { destinationId } = plan;
    const adoptedIds = selectedIds.filter((id) => id !== destinationId);
    for (const candidate of next.groups) {
      candidate.children = candidate.children.filter((id) => !adoptedIds.includes(id));
      candidate.borderChildren = candidate.borderChildren?.filter((child) => !adoptedIds.includes(child.id));
    }
    const nestable = selection
      .filter((item) => item.kind === "group" && item.id !== destinationId && descendantIds.has(item.id))
      .map((item) => item.id);
    const members = new Map<string, string[]>();
    for (const id of adoptedIds) {
      const parentOfId = innermostBoundaryAround(doc, id, nestable, layoutById) ?? destinationId;
      members.set(parentOfId, [...(members.get(parentOfId) ?? []), id]);
    }
    for (const [boundaryId, memberIds] of members) {
      const boundary = next.groups.find((group) => group.id === boundaryId)!;
      boundary.children = [...boundary.children.filter((id) => !memberIds.includes(id)), ...memberIds];
      for (const id of memberIds) {
        const member = next.groups.find((group) => group.id === id) ?? next.resources.find((item) => item.id === id)!;
        member.parent = boundaryId;
      }
    }
    // Innermost first, so that each outer boundary measures its members at their grown size.
    const rects = new Map(layoutById);
    const innerFirst = [...members.keys()].sort(
      (a, b) => Number(a === destinationId) - Number(b === destinationId) || area(rects.get(a)) - area(rects.get(b)),
    );
    for (const boundaryId of innerFirst) {
      const held = members.get(boundaryId)!.map((id) => rects.get(id)!);
      growBoundariesAround(next, boundaryId, held, rects);
    }
    return { doc: next, id: destinationId };
  }

  const groupId = uniqueId(next, label.trim() || "Group");
  const minX = Math.min(...geometry.map((rect) => rect.x));
  const minY = Math.min(...geometry.map((rect) => rect.y));
  const maxX = Math.max(...geometry.map((rect) => rect.x + rect.w));
  const maxY = Math.max(...geometry.map((rect) => rect.y + rect.h));
  const groupRect = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  const style = GROUP_STYLES.logical;
  const boundary: Rect = {
    x: groupRect.x - style.padding,
    y: groupRect.y - style.headerHeight - style.padding,
    w: groupRect.w + style.padding * 2,
    h: groupRect.h + style.headerHeight + style.padding * 2,
  };

  for (const candidate of next.groups) {
    candidate.children = candidate.children.filter((id) => !selectedIds.includes(id));
    candidate.borderChildren = candidate.borderChildren?.filter((child) => !selectedIds.includes(child.id));
  }
  const destination = parentId ? next.groups.find((group) => group.id === parentId) : undefined;
  if (destination) {
    const ordinaryIndices = parent!.children
      .map((id, index) => (selectedIds.includes(id) ? index : -1))
      .filter((index) => index >= 0);
    const insertionIndex = ordinaryIndices.length ? Math.min(...ordinaryIndices) : destination.children.length;
    destination.children.splice(Math.min(insertionIndex, destination.children.length), 0, groupId);
  }

  for (const record of records) {
    if (record.group) next.groups.find((group) => group.id === record.group!.id)!.parent = groupId;
    else next.resources.find((resource) => resource.id === record.resource!.id)!.parent = groupId;
  }
  const newGroup = {
    id: groupId,
    kind: "logical" as const,
    label: label.trim(),
    parent: parentId,
    children: selectedIds,
  };
  const groupInsertIndex = parentId
    ? next.groups.length
    : Math.min(
        ...selectedIds.map((id) => doc.groups.findIndex((group) => group.id === id)).filter((index) => index >= 0),
        next.groups.length,
      );
  next.groups.splice(groupInsertIndex, 0, newGroup);
  view.places[groupId] = {
    x: boundary.x,
    y: boundary.y,
    w: boundary.w,
    h: boundary.h,
    pin: true,
    manual: true,
  };
  return { doc: next, id: groupId };
}

/**
 * Return whether a selection can be grouped or moved into a boundary. Pass the layout to also reject
 * selections holding several boundaries where none of them is the obvious destination.
 */
export function canGroupSelection(doc: DiagramDocument, selection: Selection, layout?: LayoutResult): boolean {
  const normalized = normalizeGroupingSelection(doc, selection);
  if (!normalized) return false;
  return !layout || planGrouping(doc, normalized, rectsById(layout)).kind !== "ambiguous";
}

type GroupingPlan = { kind: "create" } | { kind: "adopt"; destinationId: string } | { kind: "ambiguous" };

/** Decide where normalized sibling roots should go. */
function planGrouping(
  doc: DiagramDocument,
  roots: readonly SelectionItem[],
  layoutById: ReadonlyMap<string, Rect>,
): GroupingPlan {
  const rootIds = new Set(roots.map((item) => item.id));
  const selectedBoundaries = roots.filter((item) => item.kind === "group");
  const size = (id: string) => area(layoutById.get(id));
  const holdsRoots = (id: string, contains: (outer: Rect, inner: Rect) => boolean) => {
    const outer = layoutById.get(id);
    return (
      outer !== undefined &&
      roots.every((item) => {
        const inner = layoutById.get(item.id);
        return item.id === id || (inner !== undefined && contains(outer, inner));
      })
    );
  };

  // A selected boundary holding the others is the destination. Centers are compared, so a label
  // poking over the edge does not disqualify it; the outermost match wins.
  const holder = selectedBoundaries
    .filter((boundary) => holdsRoots(boundary.id, rectContainsCenter))
    .sort((a, b) => size(b.id) - size(a.id))[0];
  if (holder) return { kind: "adopt", destinationId: holder.id };

  // An unselected sibling boundary that already encloses every selected item is the intended parent.
  // Only same-level siblings qualify, so existing nesting is kept; the innermost one wins.
  const first = roots[0]!.id;
  const parentId = [...doc.resources, ...doc.groups].find((candidate) => candidate.id === first)?.parent;
  const encloser = doc.groups
    .filter((candidate) => candidate.parent === parentId && !rootIds.has(candidate.id))
    .filter((candidate) => holdsRoots(candidate.id, rectContainsRect))
    .sort((a, b) => size(a.id) - size(b.id))[0];
  if (encloser) return { kind: "adopt", destinationId: encloser.id };

  // A selection that includes a boundary never gets another one wrapped around it. Boundaries drawn
  // inside another selected one do not compete with it for the other items.
  const boundaryIds = selectedBoundaries.map((boundary) => boundary.id);
  const outermost = boundaryIds.filter((id) => !innermostBoundaryAround(doc, id, boundaryIds, layoutById));
  if (outermost.length === 1) return { kind: "adopt", destinationId: outermost[0]! };
  return outermost.length ? { kind: "ambiguous" } : { kind: "create" };
}

/** The smallest candidate boundary drawn around an item's center. A boundary only fits in a larger one. */
function innermostBoundaryAround(
  doc: DiagramDocument,
  id: string,
  candidateIds: readonly string[],
  layoutById: ReadonlyMap<string, Rect>,
): string | undefined {
  const rect = layoutById.get(id);
  if (!rect) return undefined;
  const isBoundary = doc.groups.some((group) => group.id === id);
  const own = new Set<string>([id]);
  collectChildren(doc, id, own);
  return candidateIds
    .filter((candidateId) => {
      const outer = layoutById.get(candidateId);
      if (!outer || own.has(candidateId)) return false;
      return rectContainsCenter(outer, rect) && (!isBoundary || area(outer) > area(rect));
    })
    .sort((a, b) => area(layoutById.get(a)) - area(layoutById.get(b)))[0];
}

function area(rect: Rect | undefined): number {
  return rect ? rect.w * rect.h : 0;
}

/** Grow boundaries, and those around them, until the items just placed in them are held. */
export function growToHold(
  doc: DiagramDocument,
  placed: ReadonlyArray<{ parent: string | undefined; rect: Rect }>,
  layout: LayoutResult,
): DiagramDocument {
  const next = cloneDocument(doc);
  const rects = rectsById(layout);
  const depth = (id: string | undefined): number => {
    const seen = new Set<string>();
    for (let current = id; current && !seen.has(current); current = next.groups.find((g) => g.id === current)?.parent)
      seen.add(current);
    return seen.size;
  };
  const parents = [...new Set(placed.flatMap((item) => (item.parent ? [item.parent] : [])))];
  // Innermost first, so that each outer boundary measures its members at their grown size.
  for (const parent of parents.sort((a, b) => depth(b) - depth(a))) {
    const contents = placed.filter((item) => item.parent === parent).map((item) => item.rect);
    growBoundariesAround(next, parent, contents, rects);
  }
  return next;
}

/** Widen the destination, then its ancestors, on any side an adopted item sticks out of. */
function growBoundariesAround(
  doc: DiagramDocument,
  destinationId: string,
  held: readonly Rect[],
  layoutById: Map<string, Rect>,
): void {
  const view = getDefaultView(doc);
  let contents = held;
  let group = doc.groups.find((candidate) => candidate.id === destinationId);
  const visited = new Set<string>();
  while (group && !visited.has(group.id)) {
    visited.add(group.id);
    const current = layoutById.get(group.id);
    if (!current || contents.every((rect) => rectContainsRect(current, rect))) return;
    const grown = grownBoundary(group.kind, current, contents);
    // Pin existing contents so that moving the boundary's origin leaves them where they are.
    for (const id of collectDescendantIds(doc, group.id)) {
      const rect = layoutById.get(id);
      if (!rect || view.places[id]?.pin) continue;
      const size = doc.groups.some((candidate) => candidate.id === id) ? { w: rect.w, h: rect.h } : {};
      view.places[id] = { ...view.places[id], x: rect.x, y: rect.y, ...size, pin: true, manual: true };
    }
    view.places[group.id] = { ...view.places[group.id], ...grown, pin: true, manual: true };
    layoutById.set(group.id, grown);
    contents = [grown];
    const parentId: string | undefined = group.parent;
    group = doc.groups.find((candidate) => candidate.id === parentId);
  }
}

function rectsById(layout: LayoutResult): Map<string, Rect> {
  const rects = new Map<string, Rect>();
  for (const group of layout.groups) rects.set(group.id, group.bounds);
  for (const node of layout.nodes) rects.set(node.id, node.obstacle);
  return rects;
}

function projectGroupingCandidates(doc: DiagramDocument, selection: Selection): SelectionItem[] {
  const candidates: SelectionItem[] = [];
  const seen = new Set<string>();
  for (const item of selection) {
    if (item.kind !== "resource" && item.kind !== "group") continue;
    if (!item.id) continue;
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) continue;
    const resource = item.kind === "resource" ? doc.resources.find((candidate) => candidate.id === item.id) : undefined;
    const group = item.kind === "group" ? doc.groups.find((candidate) => candidate.id === item.id) : undefined;
    if (!resource && !group) continue;
    seen.add(key);
    candidates.push(item);
  }
  if (candidates.length < 2) return [];
  const selectedGroups = new Set(candidates.filter((item) => item.kind === "group").map((item) => item.id));
  return candidates.filter((item) => !hasSelectedGroupAncestor(doc, item.id, selectedGroups));
}

function hasSelectedGroupAncestor(doc: DiagramDocument, id: string, selectedGroups: ReadonlySet<string>): boolean {
  const parentById = new Map<string, string | undefined>();
  for (const resource of doc.resources) parentById.set(resource.id, resource.parent);
  for (const group of doc.groups) parentById.set(group.id, group.parent);
  const visited = new Set<string>();
  let parent = parentById.get(id);
  while (parent) {
    if (selectedGroups.has(parent)) return true;
    if (visited.has(parent)) return false;
    visited.add(parent);
    parent = parentById.get(parent);
  }
  return false;
}

function normalizeGroupingSelection(doc: DiagramDocument, selection: Selection): SelectionItem[] | null {
  const normalized = projectGroupingCandidates(doc, selection);
  if (normalized.length < 2) return null;
  const ids = normalized.map((item) => item.id);
  if (new Set(ids).size !== ids.length) return null;
  const records = normalized.map((item) => {
    const resource = item.kind === "resource" ? doc.resources.find((candidate) => candidate.id === item.id) : undefined;
    const group = item.kind === "group" ? doc.groups.find((candidate) => candidate.id === item.id) : undefined;
    return { item, resource, group, parent: resource?.parent ?? group?.parent };
  });
  if (records.some((record) => !record.resource && !record.group)) return null;
  const parentId = records[0]!.parent;
  if (records.some((record) => record.parent !== parentId)) return null;
  if (parentId && !doc.groups.some((group) => group.id === parentId)) return null;
  return normalized;
}

/** Explain why several selected resources or groups cannot be grouped, or null when there is nothing to explain. */
export function groupingBlocker(doc: DiagramDocument, selection: Selection, layout?: LayoutResult): string | null {
  if (canGroupSelection(doc, selection, layout)) return null;
  const items = selection.filter((item) =>
    item.kind === "group"
      ? doc.groups.some((group) => group.id === item.id)
      : item.kind === "resource" && doc.resources.some((resource) => resource.id === item.id),
  );
  if (new Set(items.map((item) => item.id)).size < 2) return null;
  const selectedGroups = new Set(items.filter((item) => item.kind === "group").map((item) => item.id));
  const roots = items.filter((item) => !hasSelectedGroupAncestor(doc, item.id, selectedGroups));
  if (roots.length === 1) {
    const label = doc.groups.find((group) => group.id === roots[0]!.id)?.label.trim();
    return `Already grouped in ${label || "this group"}`;
  }
  if (canGroupSelection(doc, selection)) return "Select only one boundary to group into";
  return "Can't group across different groups";
}

/**
 * Resolve what a canvas drag moves. Dragging a boundary that sits inside others moves the outermost
 * one, so grouped boundaries stay together. Option/Alt moves only the grabbed boundary. A locked
 * boundary stays put, so its contents can still be rearranged inside it.
 */
export function dragSelection(
  doc: DiagramDocument,
  selection: Selection,
  target: SelectionItem,
  independently = false,
): Selection {
  const grabbed = selection.some((item) => item.kind === target.kind && item.id === target.id) ? selection : [target];
  if (independently) return target.kind === "group" ? [target] : grabbed;
  const moving = new Map<string, SelectionItem>();
  for (const item of grabbed) {
    const moved: SelectionItem =
      item.kind === "group" ? { kind: "group", id: outermostMovableBoundary(doc, item.id) } : item;
    moving.set(`${moved.kind}:${moved.id}`, moved);
  }
  return [...moving.values()];
}

/** Climb from a boundary to its highest ancestor, stopping below anything locked. */
export function outermostMovableBoundary(doc: DiagramDocument, groupId: string): string {
  const { places } = getDefaultView(doc);
  const visited = new Set<string>();
  let current = doc.groups.find((group) => group.id === groupId);
  while (current && !places[current.id]?.locked && !visited.has(current.id)) {
    visited.add(current.id);
    const parentId: string | undefined = current.parent;
    const parent = doc.groups.find((group) => group.id === parentId);
    if (!parent || places[parent.id]?.locked) break;
    current = parent;
  }
  return current?.id ?? groupId;
}

/**
 * The boundaries one Ungroup acts on: every selected boundary with contents, outermost first level
 * only, so nested ones stay intact until the command runs again.
 */
export function ungroupTargets(doc: DiagramDocument, selection: Selection): string[] {
  const candidates = new Set(
    selection
      .filter((item) => item.kind === "group")
      .map((item) => item.id)
      .filter(
        (id) =>
          doc.groups.some((group) => group.parent === id) ||
          doc.resources.some((resource) => resource.parent === id) ||
          doc.groups.some(
            (group) => group.id === id && (group.children.length > 0 || Boolean(group.borderChildren?.length)),
          ),
      ),
  );
  return [...candidates].filter((id) => !hasSelectedGroupAncestor(doc, id, candidates));
}

/**
 * Release one level of every targeted boundary. Released members become selected and the rest of the
 * selection is kept, so repeating the command peels the next level.
 */
export function ungroupSelection(
  doc: DiagramDocument,
  selection: Selection,
  layout?: LayoutResult,
): { doc: DiagramDocument; selection: Selection; boundaries: number; released: number } | null {
  const targets = ungroupTargets(doc, selection);
  if (targets.length === 0) return null;
  let next = doc;
  const released: Selection = [];
  for (const id of targets) {
    const result = ungroup(next, id, layout);
    next = result.doc;
    released.push(...result.selection);
  }
  const kept = selection.filter((item) => item.kind !== "group" || !targets.includes(item.id));
  const merged = new Map([...kept, ...released].map((item) => [`${item.kind}:${item.id}`, item]));
  return { doc: next, selection: [...merged.values()], boundaries: targets.length, released: released.length };
}

/** Remove a group's boundary while promoting its direct members. */
export function ungroup(
  doc: DiagramDocument,
  groupId: string,
  layout?: LayoutResult,
): { doc: DiagramDocument; selection: Selection } {
  const group = doc.groups.find((candidate) => candidate.id === groupId);
  if (!group) return { doc, selection: [] };

  const parentId =
    group.parent && doc.groups.some((candidate) => candidate.id === group.parent) ? group.parent : undefined;
  const originalParent = parentId ? doc.groups.find((candidate) => candidate.id === parentId) : undefined;
  const parentChildIndex = originalParent?.children.indexOf(groupId) ?? -1;
  const parentBorderIndex = originalParent?.borderChildren?.findIndex((child) => child.id === groupId) ?? -1;
  const borderChildren = new Map<string, Side>();
  for (const child of group.borderChildren ?? []) borderChildren.set(child.id, child.side);
  const ordinaryChildren = [...new Set(group.children)].filter((id) => !borderChildren.has(id));

  const listedIds = new Set([...ordinaryChildren, ...borderChildren.keys()]);
  const inferredChildren = [
    ...doc.groups
      .filter((candidate) => candidate.parent === groupId && !listedIds.has(candidate.id))
      .map((candidate) => candidate.id),
    ...doc.resources
      .filter((candidate) => candidate.parent === groupId && !listedIds.has(candidate.id))
      .map((candidate) => candidate.id),
  ];
  const promotedIds = [...ordinaryChildren, ...borderChildren.keys(), ...inferredChildren];
  const next = cloneDocument(doc);

  if (layout) {
    const view = getDefaultView(next);
    const sourceView = getDefaultView(doc);
    const pinnedIds = collectDescendantIds(doc, groupId);
    const layoutById = new Map<string, Rect>();
    for (const candidate of layout.groups) layoutById.set(candidate.id, candidate.bounds);
    for (const node of layout.nodes) layoutById.set(node.id, node.obstacle);
    for (const id of pinnedIds) {
      const rect = layoutById.get(id);
      if (!rect) continue;
      const existing = sourceView.places[id] ?? {};
      const isGroup = doc.groups.some((candidate) => candidate.id === id);
      view.places[id] = isGroup
        ? { ...existing, x: rect.x, y: rect.y, w: rect.w, h: rect.h, pin: true, manual: true }
        : { ...existing, x: rect.x, y: rect.y, pin: true, manual: true };
    }
  }

  for (const candidate of next.groups) {
    candidate.children = candidate.children.filter((childId) => childId !== groupId && !promotedIds.includes(childId));
    candidate.borderChildren = candidate.borderChildren?.filter(
      (child) => child.id !== groupId && !promotedIds.includes(child.id),
    );
    candidate.overlayTargets = candidate.overlayTargets?.filter((id) => id !== groupId);
  }

  const destination = parentId ? next.groups.find((candidate) => candidate.id === parentId) : undefined;
  const validPromotedIds: string[] = [];
  for (const childId of promotedIds) {
    const childGroup = next.groups.find((candidate) => candidate.id === childId);
    const childResource = next.resources.find((candidate) => candidate.id === childId);
    if (!childGroup && !childResource) continue;
    if (childGroup) {
      if (parentId) childGroup.parent = parentId;
      else delete childGroup.parent;
    }
    if (childResource) {
      if (parentId) childResource.parent = parentId;
      else delete childResource.parent;
    }
    validPromotedIds.push(childId);
  }
  if (destination) {
    const promotedOrdinary = validPromotedIds.filter(
      (id) => ordinaryChildren.includes(id) || inferredChildren.includes(id),
    );
    const childIndex =
      parentChildIndex >= 0 ? Math.min(parentChildIndex, destination.children.length) : destination.children.length;
    destination.children.splice(childIndex, 0, ...promotedOrdinary);
    const promotedBorders = validPromotedIds
      .filter((id) => borderChildren.has(id))
      .map((id) => ({ id, side: borderChildren.get(id)! }));
    if (promotedBorders.length > 0) {
      const borderIndex =
        parentBorderIndex >= 0
          ? Math.min(parentBorderIndex, destination.borderChildren?.length ?? 0)
          : (destination.borderChildren?.length ?? 0);
      const currentBorders = destination.borderChildren ?? [];
      currentBorders.splice(borderIndex, 0, ...promotedBorders);
      destination.borderChildren = currentBorders;
    }
  }

  const retainedGroup = next.groups.find((candidate) => candidate.id === groupId);
  if (retainedGroup) {
    retainedGroup.children = [];
    retainedGroup.borderChildren = [];
    retainedGroup.overlayTargets = retainedGroup.overlayTargets?.filter((id) => !promotedIds.includes(id));
    if (destination) {
      if (parentBorderIndex >= 0) {
        const borders = destination.borderChildren ?? [];
        if (!borders.some((child) => child.id === groupId)) {
          borders.splice(Math.min(parentBorderIndex, borders.length), 0, {
            id: groupId,
            side: borderChildren.get(groupId) ?? "n",
          });
          destination.borderChildren = borders;
        }
      } else if (!destination.children.includes(groupId)) {
        destination.children.splice(
          parentChildIndex >= 0 ? Math.min(parentChildIndex, destination.children.length) : destination.children.length,
          0,
          groupId,
        );
      }
    }
  }
  for (const resource of next.resources) {
    if (resource.parent === groupId) delete resource.parent;
  }
  for (const candidate of next.groups) {
    if (candidate.parent === groupId) delete candidate.parent;
  }

  const selection: Selection = validPromotedIds.map((id) =>
    next.groups.some((candidate) => candidate.id === id)
      ? { kind: "group" as const, id }
      : { kind: "resource" as const, id },
  );
  return { doc: next, selection };
}

function collectDescendantIds(doc: DiagramDocument, groupId: string): Set<string> {
  const ids = new Set<string>([groupId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const group of doc.groups) {
      if (group.parent && ids.has(group.parent) && !ids.has(group.id)) {
        ids.add(group.id);
        changed = true;
      }
    }
    for (const resource of doc.resources) {
      if (resource.parent && ids.has(resource.parent) && !ids.has(resource.id)) {
        ids.add(resource.id);
        changed = true;
      }
    }
    for (const id of [...ids]) {
      const group = doc.groups.find((candidate) => candidate.id === id);
      if (!group) continue;
      for (const childId of group.children) {
        if (!ids.has(childId)) {
          ids.add(childId);
          changed = true;
        }
      }
      for (const child of group.borderChildren ?? []) {
        if (!ids.has(child.id)) {
          ids.add(child.id);
          changed = true;
        }
      }
    }
  }
  return ids;
}

function isDescendant(doc: DiagramDocument, ancestorId: string, candidateId: string): boolean {
  let current = doc.groups.find((group) => group.id === candidateId);
  const seen = new Set<string>();
  while (current?.parent && !seen.has(current.id)) {
    if (current.parent === ancestorId) return true;
    seen.add(current.id);
    current = doc.groups.find((group) => group.id === current!.parent);
  }
  const descendants = new Set<string>();
  collectChildren(doc, ancestorId, descendants);
  return descendants.has(candidateId);
}

function rectContainsCenter(outer: Rect, inner: Rect): boolean {
  return rectContainsRect(outer, { x: inner.x + inner.w / 2, y: inner.y + inner.h / 2, w: 0, h: 0 });
}

function rectContainsRect(outer: Rect, inner: Rect, tolerance = 0.001): boolean {
  return (
    outer.x <= inner.x + tolerance &&
    outer.y <= inner.y + tolerance &&
    outer.x + outer.w >= inner.x + inner.w - tolerance &&
    outer.y + outer.h >= inner.y + inner.h - tolerance
  );
}
