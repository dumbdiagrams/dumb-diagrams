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

export interface SpacingGuide {
  axis: "x" | "y";
  gap: number;
  segments: Array<{ from: number; to: number; cross: number }>;
}

export interface DragSnapResult {
  dx: number;
  dy: number;
  guides: AlignmentGuide[];
  spacingGuides: SpacingGuide[];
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
    const xSpace =
      closestSpacing(moving, targets, "x", dx, dy, 1.5)?.guide ??
      (yMatch ? nearestNeighborSpacing(moving, targets, "x", dx, dy) : null);
    const ySpace =
      closestSpacing(moving, targets, "y", dx, dy, 1.5)?.guide ??
      (xMatch ? nearestNeighborSpacing(moving, targets, "y", dx, dy) : null);
    return {
      dx,
      dy,
      guides: [xMatch?.guide, yMatch?.guide].filter((guide): guide is AlignmentGuide => Boolean(guide)),
      spacingGuides: [xSpace, ySpace].filter((guide): guide is SpacingGuide => Boolean(guide)),
    };
  }
  const threshold = ALIGNMENT_GUIDE_THRESHOLD_PX / Math.max(zoom, 0.01);
  const xMatch = closestAlignment(moving, targets, "x", rawDx, rawDy, threshold);
  const yMatch = closestAlignment(moving, targets, "y", rawDx, rawDy, threshold);
  const xSpace = closestSpacing(
    moving,
    targets,
    "x",
    xMatch?.delta ?? rawDx,
    yMatch?.delta ?? rawDy,
    xMatch ? 1.5 : threshold,
  );
  const dx = xMatch?.delta ?? xSpace?.delta ?? rawDx;
  const ySpace = closestSpacing(moving, targets, "y", dx, yMatch?.delta ?? rawDy, yMatch ? 1.5 : threshold);
  const dy = yMatch?.delta ?? ySpace?.delta ?? rawDy;
  const xSpacingGuide = xSpace?.guide ?? (yMatch ? nearestNeighborSpacing(moving, targets, "x", dx, dy) : null);
  const ySpacingGuide = ySpace?.guide ?? (xMatch ? nearestNeighborSpacing(moving, targets, "y", dx, dy) : null);

  return {
    dx,
    dy,
    guides: [xMatch?.guide, yMatch?.guide].filter((guide): guide is AlignmentGuide => Boolean(guide)),
    spacingGuides: [xSpacingGuide, ySpacingGuide].filter((guide): guide is SpacingGuide => Boolean(guide)),
  };
}

function isEnclosingRect(container: Rect, inner: Rect): boolean {
  return (
    container.x <= inner.x + 1 &&
    container.x + container.w >= inner.x + inner.w - 1 &&
    container.y <= inner.y + 1 &&
    container.y + container.h >= inner.y + inner.h - 1
  );
}

function spacingPeers(moving: Rect, targets: Rect[], axis: "x" | "y", dx: number, dy: number) {
  const horiz = axis === "x";
  const m = { x: moving.x + dx, y: moving.y + dy, w: moving.w, h: moving.h };
  const mCrossStart = horiz ? m.y : m.x;
  const mCrossEnd = mCrossStart + (horiz ? m.h : m.w);
  const nonEnclosing = targets.filter((t) => !isEnclosingRect(t, m));
  // Drop outer boundaries that strictly enclose another peer target so icons inside a group compete with each other.
  const leafPeers = nonEnclosing.filter((t) => !nonEnclosing.some((other) => other !== t && isEnclosingRect(t, other)));
  return {
    m,
    peers: leafPeers
      .filter((t) => {
        const cStart = horiz ? t.y : t.x;
        const cEnd = cStart + (horiz ? t.h : t.w);
        return cStart < mCrossEnd && cEnd > mCrossStart;
      })
      .map((t) => ({
        start: horiz ? t.x : t.y,
        end: horiz ? t.x + t.w : t.y + t.h,
        crossMid: horiz ? t.y + t.h / 2 : t.x + t.w / 2,
      }))
      .sort((a, b) => a.start - b.start),
  };
}

function nearestNeighborSpacing(
  moving: Rect,
  targets: Rect[],
  axis: "x" | "y",
  dx: number,
  dy: number,
): SpacingGuide | null {
  const horiz = axis === "x";
  const { m, peers } = spacingPeers(moving, targets, axis, dx, dy);
  if (!peers.length) return null;
  const mStart = horiz ? m.x : m.y;
  const mEnd = mStart + (horiz ? m.w : m.h);
  const mCrossMid = horiz ? m.y + m.h / 2 : m.x + m.w / 2;

  let best: { gap: number; from: number; to: number; cross: number } | null = null;
  for (const peer of peers) {
    if (peer.end <= mStart) {
      const gap = mStart - peer.end;
      if (gap >= 4 && (!best || gap < best.gap)) {
        best = { gap, from: peer.end, to: mStart, cross: (peer.crossMid + mCrossMid) / 2 };
      }
    } else if (peer.start >= mEnd) {
      const gap = peer.start - mEnd;
      if (gap >= 4 && (!best || gap < best.gap)) {
        best = { gap, from: mEnd, to: peer.start, cross: (mCrossMid + peer.crossMid) / 2 };
      }
    }
  }
  if (!best) return null;
  return {
    axis,
    gap: Math.round(best.gap),
    segments: [{ from: best.from, to: best.to, cross: best.cross }],
  };
}

function closestSpacing(
  moving: Rect,
  targets: Rect[],
  axis: "x" | "y",
  rawDx: number,
  rawDy: number,
  threshold: number,
): { delta: number; guide: SpacingGuide; distance: number } | null {
  const horiz = axis === "x";
  const { m, peers } = spacingPeers(moving, targets, axis, rawDx, rawDy);
  const mStart = horiz ? m.x : m.y;
  const mSize = horiz ? m.w : m.h;
  const mEnd = mStart + mSize;
  const mCrossStart = horiz ? m.y : m.x;
  const mCrossEnd = mCrossStart + (horiz ? m.h : m.w);

  if (peers.length < 2) return null;

  const rawDelta = horiz ? rawDx : rawDy;
  const crossOf = (a: number, b: number) => (a + b) / 2;
  const mCrossMid = (mCrossStart + mCrossEnd) / 2;
  let best: { delta: number; guide: SpacingGuide; distance: number } | null = null;

  const consider = (shift: number, gap: number, segments: SpacingGuide["segments"]) => {
    const distance = Math.abs(shift);
    if (gap < 2 || distance > threshold) return;
    if (best && distance >= best.distance) return;
    best = {
      delta: rawDelta + shift,
      distance,
      guide: { axis, gap: Math.round(gap), segments },
    };
  };

  for (let i = 0; i < peers.length - 1; i += 1) {
    const a = peers[i]!;
    const b = peers[i + 1]!;

    // Pattern A: moving sits between a and b.
    if (mStart >= a.end - threshold && mEnd <= b.start + threshold && b.start - a.end > mSize + 4) {
      const gap = (b.start - a.end - mSize) / 2;
      const targetStart = a.end + gap;
      consider(targetStart - mStart, gap, [
        { from: a.end, to: targetStart, cross: crossOf(a.crossMid, mCrossMid) },
        { from: targetStart + mSize, to: b.start, cross: crossOf(mCrossMid, b.crossMid) },
      ]);
    }

    const refGap = b.start - a.end;
    if (refGap < 2) continue;

    // Pattern B: moving sits after [a, b].
    if (mStart >= b.end - threshold) {
      const targetStart = b.end + refGap;
      consider(targetStart - mStart, refGap, [
        { from: a.end, to: b.start, cross: crossOf(a.crossMid, b.crossMid) },
        { from: b.end, to: targetStart, cross: crossOf(b.crossMid, mCrossMid) },
      ]);
    }

    // Pattern C: moving sits before [a, b].
    if (mEnd <= a.start + threshold) {
      const targetEnd = a.start - refGap;
      consider(targetEnd - mEnd, refGap, [
        { from: targetEnd, to: a.start, cross: crossOf(mCrossMid, a.crossMid) },
        { from: a.end, to: b.start, cross: crossOf(a.crossMid, b.crossMid) },
      ]);
    }
  }

  return best;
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
