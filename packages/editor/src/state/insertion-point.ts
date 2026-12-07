import type { DiagramDocument, ID, LayoutResult, Point, Rect } from "@dumb-diagrams/runtime/core";
import { getDefaultView } from "@dumb-diagrams/runtime/core";

import { annotationSize } from "../editor-model";
import { freeSlot, GRID_SIZE, leftStagingInsertionPoint, occupiedRects, snapCoordinate } from "../grid";
import { growToHold } from "../model/grouping";
import { drawnSize, findFreeOffset } from "../model/placement";

type Size = { w: number; h: number };

/** Space left between a boundary and the one added beside it. */
const BESIDE_GAP = 24;

/**
 * Where a click-added root item goes: the staging lane left of the diagram, or a
 * free spot on screen when that lane is hidden (typically under the open drawer).
 */
export function rootInsertionPoint(
  doc: DiagramDocument,
  layout: LayoutResult,
  staging: number,
  size: Size,
  visible?: Rect,
): Point {
  const sizeOf = (id: string) =>
    annotationSize(doc.annotations.find((annotation) => annotation.id === id)?.style ?? "paper");
  const taken = occupiedRects(doc, layout, sizeOf);
  const base = leftStagingInsertionPoint(doc, layout, staging);
  const staged = freeSlot(taken, base, size, { direction: -1 }) ?? base;
  if (!visible) return staged;
  const onScreen =
    staged.x >= visible.x &&
    staged.y >= visible.y &&
    staged.x + size.w <= visible.x + visible.w &&
    staged.y + size.h <= visible.y + visible.h;
  if (onScreen) return staged;
  return (
    freeSlot(taken, visible, size, { maxBottom: visible.y + visible.h, maxRight: visible.x + visible.w }) ?? staged
  );
}

/** The first grid position at or past `value`, so snapping never pulls an item back out of its boundary. */
const forward = (value: number, snap: boolean) => (snap ? Math.ceil(value / GRID_SIZE) * GRID_SIZE : value);

/** Where to try first inside a boundary: the middle for what fits there, else the top-left of its content. */
export function insideStart(layout: LayoutResult, parent: ID, size: Size, centred: boolean, snap: boolean): Point {
  const content = layout.groups.find((group) => group.id === parent)?.content;
  if (!content) return { x: 0, y: 0 };
  const along = (start: number, room: number, length: number) =>
    centred && room > length
      ? Math.max(forward(start, snap), snapCoordinate(start + (room - length) / 2, snap))
      : forward(start, snap);
  return { x: along(content.x, content.w, size.w), y: along(content.y, content.h, size.h) };
}

/** Where to try first for a boundary added beside another: just right of it, tops level. */
export function besideStart(layout: LayoutResult, anchor: ID, snap: boolean): Point {
  const bounds = layout.groups.find((group) => group.id === anchor)?.bounds;
  if (!bounds) return { x: 0, y: 0 };
  return { x: forward(bounds.x + bounds.w + BESIDE_GAP, snap), y: snapCoordinate(bounds.y, snap) };
}

/**
 * Move just-added items, together, from where they were put to the nearest free spot, growing their
 * boundary when it has no room for them. `doc` and `layout` describe the diagram before they were added.
 */
export function settleItems(
  doc: DiagramDocument,
  layout: LayoutResult,
  added: DiagramDocument,
  ids: readonly ID[],
  parent: ID | undefined,
  visible?: Rect,
): DiagramDocument {
  const places = getDefaultView(added).places;
  const rects = ids.map((id) => ({ id, rect: { x: places[id]!.x!, y: places[id]!.y!, ...drawnSize(added, id) } }));
  const offset = findFreeOffset(
    doc,
    layout,
    rects.map(({ rect }) => ({ rect, parent })),
    visible,
  );
  const next = structuredClone(added);
  const settled = new Map(
    rects.map(({ id, rect }) => [id, { ...rect, x: rect.x + offset.x, y: rect.y + offset.y }] as const),
  );
  for (const [id, rect] of settled) {
    const view = getDefaultView(next);
    view.places[id] = { ...view.places[id], x: Math.round(rect.x), y: Math.round(rect.y) };
  }
  return growToHold(
    next,
    [...settled.values()].map((rect) => ({ parent, rect })),
    layout,
  );
}
