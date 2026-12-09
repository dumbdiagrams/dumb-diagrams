import type { DiagramDocument, ID, LayoutResult, Rect } from "@dumb-diagrams/runtime/core";
import { getDefaultView } from "@dumb-diagrams/runtime/core";
import { GROUP_STYLES } from "@dumb-diagrams/runtime/grammar-aws";
import { resolveAnnotationBounds } from "@dumb-diagrams/runtime/render";

import { cloneDocument, collectChildren } from "./document-structure";
import type { Selection, SelectionItem } from "./types";

export type AlignAxis = "left" | "center" | "right" | "top" | "middle" | "bottom";
export type DistributeAxis = "horizontal" | "vertical";

type Delta = { dx: number; dy: number };

export interface AlignableTarget {
  item: SelectionItem;
  rect: Rect;
  locked: boolean;
}

/** Saved positions are whole pixels, so smaller corrections cannot be stored. */
const TOLERANCE_PX = 0.5;
/** Breathing room between footprints when de-squashing overlapping items via Distribute. */
const MIN_DESQUASH_GAP = 24;
const MIN_DESQUASH_CONNECTED_GAP = 36;
const MIN_DESQUASH_DECORATED_GAP = 56;

function isLocked(doc: DiagramDocument, item: SelectionItem): boolean {
  const view = getDefaultView(doc);
  return Boolean((item.kind === "annotation" ? view.annotations?.[item.id] : view.places[item.id])?.locked);
}

/** Perceived visual box: resource icons rather than variable-width label obstacles, and boundary/note bounds. */
function visualRect(item: SelectionItem, layout: LayoutResult, annotationBounds: Record<ID, Rect>): Rect | undefined {
  if (item.kind === "resource") return layout.nodes.find((node) => node.id === item.id)?.icon;
  if (item.kind === "group") return layout.groups.find((group) => group.id === item.id)?.bounds;
  if (item.kind === "annotation") return annotationBounds[item.id];
  return undefined;
}

/** Full visual footprint (including resource labels) used to clear overlaps when de-squashing. */
function footprintRect(
  item: SelectionItem,
  layout: LayoutResult,
  annotationBounds: Record<ID, Rect>,
): Rect | undefined {
  if (item.kind === "resource") return layout.nodes.find((node) => node.id === item.id)?.obstacle;
  if (item.kind === "group") return layout.groups.find((group) => group.id === item.id)?.bounds;
  if (item.kind === "annotation") return annotationBounds[item.id];
  return undefined;
}

/**
 * Alignable/distributable targets in a selection.
 *
 * - Edges and boundary-border resources follow their endpoints/boundaries rather
 *   than aligning independently.
 * - Any selected boundary that also has selected descendants is unwrapped so
 *   alignment and distribution act on the selected icons/items instead of
 *   shifting the boundary box around unaligned children.
 *   - Exception: 1 selected item inside a selected enclosing boundary aligns
 *     that item within the boundary's content area while keeping the boundary
 *     fixed.
 * - Boundaries selected without their children (e.g. aligning two boundaries or
 *   an icon with a boundary) align and distribute as top-level units.
 */
export function alignableTargets(doc: DiagramDocument, selection: Selection, layout: LayoutResult): AlignableTarget[] {
  const onBorder = new Set(doc.groups.flatMap((group) => (group.borderChildren ?? []).map((child) => child.id)));
  const parents = new Map<ID, ID>();
  for (const group of doc.groups) {
    for (const childId of group.children) parents.set(childId, group.id);
    for (const child of group.borderChildren ?? []) parents.set(child.id, group.id);
  }

  const annotationBounds = resolveAnnotationBounds(doc, layout);
  const seen = new Set<string>();
  const allCandidates: AlignableTarget[] = [];

  for (const item of selection) {
    if (item.kind === "edge") continue;
    if (item.kind === "resource" && onBorder.has(item.id)) continue;
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rect = visualRect(item, layout, annotationBounds);
    if (!rect) continue;
    allCandidates.push({ item, rect, locked: isLocked(doc, item) });
  }

  const enclosingGroupIds = new Set<ID>();
  for (const entry of allCandidates) {
    if (entry.item.kind !== "resource" && entry.item.kind !== "group") continue;
    let parent = parents.get(entry.item.id);
    while (parent) {
      enclosingGroupIds.add(parent);
      parent = parents.get(parent);
    }
  }

  const unwrapped = allCandidates.filter(
    (entry) => entry.item.kind !== "group" || !enclosingGroupIds.has(entry.item.id),
  );

  if (unwrapped.length === 1) {
    const only = unwrapped[0]!;
    let parent = parents.get(only.item.id);
    while (parent) {
      const container = allCandidates.find((entry) => entry.item.kind === "group" && entry.item.id === parent);
      if (container) {
        const groupGeom = layout.groups.find((group) => group.id === container.item.id);
        return [{ item: container.item, rect: groupGeom?.content ?? container.rect, locked: true }, only];
      }
      parent = parents.get(parent);
    }
  }

  return unwrapped;
}

function recordMove(doc: DiagramDocument, moves: Map<ID, Delta>, item: SelectionItem, dx: number, dy: number): void {
  if (Math.abs(dx) <= TOLERANCE_PX && Math.abs(dy) <= TOLERANCE_PX) return;
  const delta = { dx, dy };
  moves.set(item.id, delta);
  if (item.kind !== "group") return;
  const descendants = new Set<string>();
  collectChildren(doc, item.id, descendants);
  const view = getDefaultView(doc);
  for (const childId of descendants) {
    const isAnnotation = doc.annotations.some((annotation) => annotation.id === childId);
    const locked = Boolean((isAnnotation ? view.annotations?.[childId] : view.places[childId])?.locked);
    if (!locked) moves.set(childId, delta);
  }
}

/**
 * Per-entity shifts needed to align the selection along `axis`.
 * When some (not all) selected items are locked, locked items remain fixed and
 * serve as the reference anchor; otherwise the selection bounding box is used.
 */
export function objectAlignmentMoves(
  doc: DiagramDocument,
  layout: LayoutResult,
  selection: Selection,
  axis: AlignAxis,
): Map<ID, Delta> {
  const moves = new Map<ID, Delta>();
  const targets = alignableTargets(doc, selection, layout);
  if (targets.length < 2) return moves;

  const unlocked = targets.filter((target) => !target.locked);
  if (!unlocked.length) return moves;

  const locked = targets.filter((target) => target.locked);
  const reference = locked.length > 0 ? locked : targets;

  const minX = Math.min(...reference.map((target) => target.rect.x));
  const maxX = Math.max(...reference.map((target) => target.rect.x + target.rect.w));
  const minY = Math.min(...reference.map((target) => target.rect.y));
  const maxY = Math.max(...reference.map((target) => target.rect.y + target.rect.h));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  for (const target of unlocked) {
    let dx = 0;
    let dy = 0;
    if (axis === "left") dx = minX - target.rect.x;
    else if (axis === "center") dx = Math.round(midX - target.rect.w / 2) - target.rect.x;
    else if (axis === "right") dx = maxX - target.rect.w - target.rect.x;
    else if (axis === "top") dy = minY - target.rect.y;
    else if (axis === "middle") dy = Math.round(midY - target.rect.h / 2) - target.rect.y;
    else if (axis === "bottom") dy = maxY - target.rect.h - target.rect.y;
    recordMove(doc, moves, target.item, dx, dy);
  }
  return moves;
}

/**
 * Per-entity shifts needed to distribute 2+ selected items evenly between the
 * outermost two along `axis` (also de-squashing 2 overlapping items into a
 * clean non-overlapping gap). Locked items stay put.
 */
export function objectDistributionMoves(
  doc: DiagramDocument,
  layout: LayoutResult,
  selection: Selection,
  axis: DistributeAxis,
): Map<ID, Delta> {
  const moves = new Map<ID, Delta>();
  const targets = alignableTargets(doc, selection, layout);
  if (targets.length < 2) return moves;

  const horizontal = axis === "horizontal";
  const annotationBounds = resolveAnnotationBounds(doc, layout);
  const sorted = targets
    .map((target, index) => ({ target, index }))
    .sort((a, b) => {
      const primary = horizontal ? a.target.rect.x - b.target.rect.x : a.target.rect.y - b.target.rect.y;
      if (primary !== 0) return primary;
      const secondary = horizontal ? a.target.rect.y - b.target.rect.y : a.target.rect.x - b.target.rect.x;
      if (secondary !== 0) return secondary;
      return a.index - b.index;
    })
    .map((entry) => entry.target);

  const first = sorted[0]!.rect;
  const last = sorted.at(-1)!.rect;
  const span = horizontal ? last.x + last.w - first.x : last.y + last.h - first.y;
  const totalSize = sorted.reduce((sum, entry) => sum + (horizontal ? entry.rect.w : entry.rect.h), 0);
  const naturalGap = (span - totalSize) / (sorted.length - 1);
  // When items overlap along the distribution axis (e.g. converting a horizontal
  // row into a vertical column via Align center -> Distribute vertically), expand
  // them to a clean non-overlapping gap instead of leaving them squashed.
  let gap = naturalGap;
  if (naturalGap < 0) {
    const targetIds = new Set(sorted.map((entry) => entry.item.id));
    let minClearance = MIN_DESQUASH_GAP;
    for (const edge of doc.edges) {
      if (!targetIds.has(edge.source) || !targetIds.has(edge.target)) continue;
      if (edge.label || edge.step !== undefined) {
        minClearance = MIN_DESQUASH_DECORATED_GAP;
        break;
      }
      minClearance = Math.max(minClearance, MIN_DESQUASH_CONNECTED_GAP);
    }
    let maxOverhang = 0;
    for (const entry of sorted) {
      const footprint = footprintRect(entry.item, layout, annotationBounds) ?? entry.rect;
      const overhang = horizontal ? footprint.w - entry.rect.w : footprint.h - entry.rect.h;
      if (overhang > maxOverhang) maxOverhang = overhang;
    }
    gap = Math.ceil(maxOverhang) + minClearance;
  }

  let cursor = horizontal ? first.x : first.y;
  for (const entry of sorted) {
    if (!entry.locked) {
      const targetStart = Math.round(cursor);
      const dx = horizontal ? targetStart - entry.rect.x : 0;
      const dy = horizontal ? 0 : targetStart - entry.rect.y;
      recordMove(doc, moves, entry.item, dx, dy);
    }
    cursor += (horizontal ? entry.rect.w : entry.rect.h) + gap;
  }
  return moves;
}

function applyMoves(
  doc: DiagramDocument,
  layout: LayoutResult,
  moves: Map<ID, Delta>,
  expandAncestors = false,
): DiagramDocument {
  if (!moves.size) return doc;
  const next = cloneDocument(doc);
  const view = getDefaultView(next);
  const annotationBounds = resolveAnnotationBounds(doc, layout);

  const movedRects = new Map<ID, Rect>();
  for (const [id, { dx, dy }] of moves) {
    const isAnnotation = next.annotations.some((annotation) => annotation.id === id);
    const place = (isAnnotation ? view.annotations?.[id] : view.places[id]) ?? {};
    const bounds = isAnnotation
      ? annotationBounds[id]
      : (layout.groups.find((group) => group.id === id)?.bounds ??
        layout.nodes.find((node) => node.id === id)?.obstacle);
    if (!bounds) continue;
    const nextX = Math.round(((place.pin ? place.x : undefined) ?? bounds.x) + dx);
    const nextY = Math.round(((place.pin ? place.y : undefined) ?? bounds.y) + dy);
    const moved = {
      ...place,
      x: nextX,
      y: nextY,
      pin: true,
      manual: true,
    };
    if (isAnnotation) {
      view.annotations ??= {};
      view.annotations[id] = moved;
    } else {
      view.places[id] = moved;
    }
    movedRects.set(id, { x: nextX, y: nextY, w: bounds.w, h: bounds.h });
  }

  if (!expandAncestors) return next;

  // Grow enclosing unlocked manual boundaries only when de-squashed children spill past them.
  const parentOf = new Map<ID, ID>();
  for (const group of next.groups) {
    for (const childId of group.children) parentOf.set(childId, group.id);
  }
  const depthOf = (groupId: ID): number => {
    let depth = 0;
    let current = parentOf.get(groupId);
    while (current) {
      depth++;
      current = parentOf.get(current);
    }
    return depth;
  };
  const ancestorGroups = new Set<ID>();
  for (const id of movedRects.keys()) {
    let parent = parentOf.get(id);
    while (parent) {
      if (!moves.has(parent)) ancestorGroups.add(parent);
      parent = parentOf.get(parent);
    }
  }
  const orderedAncestors = [...ancestorGroups].sort((a, b) => depthOf(b) - depthOf(a));
  for (const groupId of orderedAncestors) {
    const group = next.groups.find((candidate) => candidate.id === groupId);
    const place = view.places[groupId];
    if (!group || place?.locked || place?.w === undefined || place?.h === undefined) continue;
    const baseBounds = layout.groups.find((candidate) => candidate.id === groupId)?.bounds;
    const gx = place.x ?? baseBounds?.x;
    const gy = place.y ?? baseBounds?.y;
    if (gx === undefined || gy === undefined) continue;
    const style = GROUP_STYLES[group.kind] ?? GROUP_STYLES.logical;
    let left = gx;
    let top = gy;
    let right = gx + place.w;
    let bottom = gy + place.h;
    const descendants = new Set<ID>();
    collectChildren(next, groupId, descendants);
    let grew = false;
    for (const childId of descendants) {
      const rect = movedRects.get(childId);
      if (!rect) continue;
      const needLeft = rect.x - style.padding;
      const needTop = rect.y - style.headerHeight - style.padding;
      const needRight = rect.x + rect.w + style.padding;
      const needBottom = rect.y + rect.h + style.padding;
      if (needLeft < left) {
        left = needLeft;
        grew = true;
      }
      if (needTop < top) {
        top = needTop;
        grew = true;
      }
      if (needRight > right) {
        right = needRight;
        grew = true;
      }
      if (needBottom > bottom) {
        bottom = needBottom;
        grew = true;
      }
    }
    if (grew) {
      const nextBounds: Rect = {
        x: Math.round(left),
        y: Math.round(top),
        w: Math.round(right - left),
        h: Math.round(bottom - top),
      };
      view.places[groupId] = { ...place, ...nextBounds, pin: true, manual: true };
      movedRects.set(groupId, nextBounds);
    }
  }
  return next;
}

/** Align selected items along `axis` in one edit. Returns `doc` unchanged when nothing moves. */
export function alignObjects(
  doc: DiagramDocument,
  layout: LayoutResult,
  selection: Selection,
  axis: AlignAxis,
): DiagramDocument {
  return applyMoves(doc, layout, objectAlignmentMoves(doc, layout, selection, axis));
}

/** Distribute 3+ selected items evenly along `axis` in one edit. Returns `doc` unchanged when nothing moves. */
export function distributeObjects(
  doc: DiagramDocument,
  layout: LayoutResult,
  selection: Selection,
  axis: DistributeAxis,
): DiagramDocument {
  return applyMoves(doc, layout, objectDistributionMoves(doc, layout, selection, axis), true);
}
