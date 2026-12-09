import type { DiagramDocument, ID, LayoutResult, Rect } from "@dumb-diagrams/runtime/core";
import { getDefaultView } from "@dumb-diagrams/runtime/core";
import { AUTOMATIC_GRID_SIZE, findDiagramRoots, orderRootsForFlow } from "@dumb-diagrams/runtime/layout";

export const GRID_SIZE = AUTOMATIC_GRID_SIZE;
export const ALIGNMENT_GUIDE_THRESHOLD_PX = 6;
/** Gutter between the fixed staging slot and the diagram's leftmost content. */
export const STAGING_GUTTER_PX = 50;

export interface AlignmentGuide {
  axis: "x" | "y";
  position: number;
  from: number;
  to: number;
  anchor: "start" | "center" | "end";
}

export interface DragSnapResult {
  dx: number;
  dy: number;
  guides: AlignmentGuide[];
}

export function snapCoordinate(value: number, enabled: boolean): number {
  return enabled ? Math.round(value / GRID_SIZE) * GRID_SIZE : value;
}

export function snapPoint(point: { x: number; y: number }, enabled: boolean): { x: number; y: number } {
  return {
    x: snapCoordinate(point.x, enabled),
    y: snapCoordinate(point.y, enabled),
  };
}

/**
 * Distance from `value` to the grid line an arrow press of `delta` lands on:
 * one line per started grid cell, so an off-grid value first joins the grid.
 * Half a pixel of tolerance absorbs the rounding of saved positions.
 */
export function gridStep(value: number, delta: number): number {
  if (delta === 0) return 0;
  const cells = Math.ceil(Math.abs(delta) / GRID_SIZE);
  const line = delta > 0 ? Math.floor((value + 0.5) / GRID_SIZE) + cells : Math.ceil((value - 0.5) / GRID_SIZE) - cells;
  return line * GRID_SIZE - value;
}

/**
 * Resolve a drag. With snap to grid on, the grid decides where the drop lands,
 * and passive guides light up whenever the grid-snapped box lines up with a peer.
 * With snap off, an edge or centre within a small, zoom-independent screen
 * distance of a peer snaps to it.
 */
export function snapDragDelta(
  moving: Rect,
  targets: Rect[],
  rawDx: number,
  rawDy: number,
  snapToGrid: boolean,
  zoom = 1,
): DragSnapResult {
  if (snapToGrid) {
    const dx = snapCoordinate(moving.x + rawDx, true) - moving.x;
    const dy = snapCoordinate(moving.y + rawDy, true) - moving.y;
    const xMatch = closestAlignment(moving, targets, "x", dx, dy, 0.5);
    const yMatch = closestAlignment(moving, targets, "y", dx, dy, 0.5);
    return {
      dx,
      dy,
      guides: [xMatch?.guide, yMatch?.guide].filter((guide): guide is AlignmentGuide => Boolean(guide)),
    };
  }
  const threshold = ALIGNMENT_GUIDE_THRESHOLD_PX / Math.max(zoom, 0.01);
  const xMatch = closestAlignment(moving, targets, "x", rawDx, rawDy, threshold);
  const yMatch = closestAlignment(moving, targets, "y", rawDx, rawDy, threshold);

  return {
    dx: xMatch?.delta ?? rawDx,
    dy: yMatch?.delta ?? rawDy,
    guides: [xMatch?.guide, yMatch?.guide].filter((guide): guide is AlignmentGuide => Boolean(guide)),
  };
}

function closestAlignment(
  moving: Rect,
  targets: Rect[],
  axis: "x" | "y",
  rawDx: number,
  rawDy: number,
  threshold: number,
): { delta: number; guide: AlignmentGuide; distance: number; priority: number } | null {
  const rawDelta = axis === "x" ? rawDx : rawDy;
  const anchors = [
    { name: "center" as const, ratio: 0.5, priority: 0 },
    { name: "start" as const, ratio: 0, priority: 1 },
    { name: "end" as const, ratio: 1, priority: 1 },
  ];
  let best: { delta: number; guide: AlignmentGuide; distance: number; priority: number } | null = null;

  for (const target of targets) {
    for (const anchor of anchors) {
      const movingStart = axis === "x" ? moving.x : moving.y;
      const movingSize = axis === "x" ? moving.w : moving.h;
      const targetStart = axis === "x" ? target.x : target.y;
      const targetSize = axis === "x" ? target.w : target.h;
      const movingAnchor = movingStart + movingSize * anchor.ratio + rawDelta;
      const targetAnchor = targetStart + targetSize * anchor.ratio;
      const distance = Math.abs(targetAnchor - movingAnchor);
      if (distance > threshold) continue;
      if (best && (distance > best.distance || (distance === best.distance && anchor.priority >= best.priority))) {
        continue;
      }

      const delta = rawDelta + targetAnchor - movingAnchor;
      const translated = {
        x: moving.x + (axis === "x" ? delta : rawDx),
        y: moving.y + (axis === "y" ? delta : rawDy),
        w: moving.w,
        h: moving.h,
      };
      best = {
        delta,
        distance,
        priority: anchor.priority,
        guide:
          axis === "x"
            ? {
                axis,
                position: targetAnchor,
                from: Math.min(translated.y, target.y),
                to: Math.max(translated.y + translated.h, target.y + target.h),
                anchor: anchor.name,
              }
            : {
                axis,
                position: targetAnchor,
                from: Math.min(translated.x, target.x),
                to: Math.max(translated.x + translated.w, target.x + target.w),
                anchor: anchor.name,
              },
      };
    }
  }

  return best;
}

/**
 * Return a fixed staging slot immediately left of the diagram's stable
 * content. Previously spawned root catalog items are excluded from the
 * baseline so every new item lands in the same top-left slot.
 */
export function leftStagingInsertionPoint(
  doc: DiagramDocument,
  layout: LayoutResult,
  itemWidth = 240,
  gap = STAGING_GUTTER_PX,
): { x: number; y: number } {
  const exclude = stagedRootIds(doc);
  const rects = [
    ...layout.groups.filter((group) => !exclude.has(group.id)).map((group) => group.bounds),
    ...layout.nodes.filter((node) => !exclude.has(node.id)).map((node) => node.obstacle),
    ...layout.edges.flatMap((edge) => {
      const xs = edge.points.map((point) => point.x);
      const ys = edge.points.map((point) => point.y);
      const route =
        xs.length && ys.length
          ? [
              {
                x: Math.min(...xs),
                y: Math.min(...ys),
                w: Math.max(...xs) - Math.min(...xs),
                h: Math.max(...ys) - Math.min(...ys),
              },
            ]
          : [];
      return edge.labelRect ? [...route, edge.labelRect] : route;
    }),
  ];
  if (!rects.length) return { x: 48, y: 48 };

  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  return {
    x: left - gap - itemWidth,
    y: top,
  };
}

function stagedRootIds(doc: DiagramDocument): Set<ID> {
  const view = getDefaultView(doc);
  const staged = new Set<ID>();
  for (const rootId of findDiagramRoots(doc)) {
    if (view.places[rootId]?.manual) staged.add(rootId);
  }
  return staged;
}

/**
 * Snap only top-level anchors to the grid; descendants keep the engine's finer
 * internal spacing, which per-rectangle snapping would distort.
 */
export function snapLayoutToGrid(layout: LayoutResult, enabled: boolean, doc: DiagramDocument): LayoutResult {
  if (!enabled) return layout;

  const view = getDefaultView(doc);
  const offsets = new Map<ID, { dx: number; dy: number }>();
  for (const rootId of findPositionRoots(doc).filter((id) => {
    const place = view.places[id];
    return Boolean(place && place.pin && !place.manual && (place.x !== undefined || place.y !== undefined));
  })) {
    // Interactive coordinates already reflect grid/magnetic snapping. Applying
    // another root snap here would translate unrelated pinned descendants.
    const rootGroup = layout.groups.find((group) => group.id === rootId);
    const rootNode = layout.nodes.find((node) => node.id === rootId);
    // A resource's obstacle includes label/routing padding, which varies with
    // its caption. Snap the icon itself so equal icon boxes share the same
    // visible grid even when their labels have different widths.
    const rootBounds = rootGroup?.bounds ?? rootNode?.icon;
    if (!rootBounds) continue;

    const dx = snapCoordinate(rootBounds.x, true) - rootBounds.x;
    const dy = snapCoordinate(rootBounds.y, true) - rootBounds.y;
    for (const id of collectSubtreeIds(doc, rootId)) {
      offsets.set(id, { dx, dy });
    }
  }

  return {
    ...layout,
    groups: layout.groups.map((group) => {
      const { dx, dy } = offsets.get(group.id) ?? { dx: 0, dy: 0 };

      return {
        ...group,
        bounds: translateRect(group.bounds, dx, dy),
        header: translateRect(group.header, dx, dy),
        labelRect: group.labelRect ? translateRect(group.labelRect, dx, dy) : undefined,
        content: translateRect(group.content, dx, dy),
      };
    }),
    nodes: layout.nodes.map((node) => {
      const { dx, dy } = offsets.get(node.id) ?? { dx: 0, dy: 0 };

      return {
        ...node,
        icon: translateRect(node.icon, dx, dy),
        label: translateRect(node.label, dx, dy),
        obstacle: translateRect(node.obstacle, dx, dy),
      };
    }),
  };
}

function translateRect(rect: Rect, dx: number, dy: number): Rect {
  return { ...rect, x: rect.x + dx, y: rect.y + dy };
}

function findPositionRoots(doc: DiagramDocument): ID[] {
  return orderRootsForFlow(doc, findDiagramRoots(doc));
}

function collectSubtreeIds(doc: DiagramDocument, rootId: ID): Set<ID> {
  const ids = new Set<ID>();

  const visit = (id: ID) => {
    if (ids.has(id)) return;
    ids.add(id);
    const group = doc.groups.find((candidate) => candidate.id === id);
    if (!group) return;
    for (const childId of group.children) visit(childId);
    for (const child of group.borderChildren ?? []) visit(child.id);
  };

  visit(rootId);
  return ids;
}

const SLOT_GAP = 16;
const SLOT_COLUMNS = 8;

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w + SLOT_GAP && a.x + a.w + SLOT_GAP > b.x && a.y < b.y + b.h + SLOT_GAP && a.y + a.h + SLOT_GAP > b.y
  );
}

/** First spot at or below `start` that covers nothing, moving a column over when one fills up. */
export function freeSlot(
  occupied: readonly Rect[],
  start: { x: number; y: number },
  size: { w: number; h: number },
  { maxBottom = start.y + 640, maxRight = Infinity, direction = 1 as 1 | -1 } = {},
): { x: number; y: number } | undefined {
  for (let column = 0; column < SLOT_COLUMNS; column += 1) {
    const x = start.x + direction * column * (size.w + SLOT_GAP * 2);
    if (x + size.w > maxRight) break;
    let y = start.y;
    while (y + size.h <= maxBottom) {
      const blockers = occupied.filter((rect) => overlaps({ x, y, ...size }, rect));
      if (!blockers.length) return { x, y };
      // Step in whole grid cells so snapping cannot push the item back onto its neighbour.
      const below = Math.max(...blockers.map((rect) => rect.y + rect.h)) + SLOT_GAP;
      y = Math.ceil(below / GRID_SIZE) * GRID_SIZE + GRID_SIZE;
    }
  }
  return undefined;
}

export function occupiedRects(
  doc: DiagramDocument,
  layout: LayoutResult,
  annotationSize: (id: ID) => { w: number; h: number },
  ignore: ReadonlySet<ID> = new Set(),
): Rect[] {
  const places = getDefaultView(doc).annotations ?? {};
  return [
    ...layout.groups.filter((group) => !ignore.has(group.id)).map((group) => group.bounds),
    ...layout.nodes.filter((node) => !ignore.has(node.id)).map((node) => node.obstacle),
    ...doc.annotations.flatMap((annotation) => {
      const place = places[annotation.id];
      if (place?.x === undefined || place.y === undefined) return [];
      const size = annotationSize(annotation.id);
      return [{ x: place.x, y: place.y, w: place.w ?? size.w, h: place.h ?? size.h }];
    }),
  ];
}
