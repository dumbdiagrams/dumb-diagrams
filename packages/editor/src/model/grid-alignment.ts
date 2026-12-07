import type { DiagramDocument, ID, LayoutResult, Rect } from "@dumb-diagrams/runtime/core";
import { getDefaultView } from "@dumb-diagrams/runtime/core";
import { resolveAnnotationBounds } from "@dumb-diagrams/runtime/render";

import { moveSelection } from "../editor-model";
import { gridStep, snapCoordinate } from "../grid";
import { cloneDocument } from "./document-structure";
import type { Selection, SelectionItem } from "./types";

type Delta = { dx: number; dy: number };

/** Saved positions are whole pixels, so smaller corrections cannot be stored. */
const TOLERANCE_PX = 0.5;

/** The rectangle whose top-left corner sits on the grid: the same one a drag snaps. */
function gridAnchor(item: SelectionItem, layout: LayoutResult, annotationBounds: Record<ID, Rect>): Rect | undefined {
  if (item.kind === "resource") return layout.nodes.find((node) => node.id === item.id)?.icon;
  if (item.kind === "group") return layout.groups.find((group) => group.id === item.id)?.bounds;
  if (item.kind === "annotation") return annotationBounds[item.id];
  return undefined;
}

function isLocked(doc: DiagramDocument, item: SelectionItem): boolean {
  const view = getDefaultView(doc);
  return Boolean((item.kind === "annotation" ? view.annotations?.[item.id] : view.places[item.id])?.locked);
}

/** Arrow keys with snap on: the first movable item steps along the grid and the rest follow it. */
export function nudgeSelectionOnGrid(
  doc: DiagramDocument,
  selection: Selection,
  layout: LayoutResult,
  dx: number,
  dy: number,
): DiagramDocument {
  const annotationBounds = resolveAnnotationBounds(doc, layout);
  for (const item of selection) {
    const anchor = gridAnchor(item, layout, annotationBounds);
    if (!anchor || isLocked(doc, item)) continue;
    return moveSelection(doc, selection, gridStep(anchor.x, dx), gridStep(anchor.y, dy), layout);
  }
  return doc;
}

/** Everything visible that can sit on the grid. Boundary-edge resources stay attached to their boundary. */
function allGridItems(doc: DiagramDocument): Selection {
  const view = getDefaultView(doc);
  const onBorder = new Set(doc.groups.flatMap((group) => (group.borderChildren ?? []).map((child) => child.id)));
  return [
    ...doc.groups.map((group) => ({ kind: "group" as const, id: group.id })),
    ...doc.resources
      .filter((resource) => !onBorder.has(resource.id))
      .map((resource) => ({ kind: "resource" as const, id: resource.id })),
    ...doc.annotations.map((annotation) => ({ kind: "annotation" as const, id: annotation.id })),
  ].filter(
    (item) => (item.kind === "annotation" ? view.annotations?.[item.id] : view.places[item.id])?.visible !== false,
  );
}

/**
 * The shift each item needs to put the selection (or, with nothing selected,
 * the whole diagram) on the grid. A moved boundary carries its contents, so
 * contents are measured from where the boundary leaves them. Locked items stay.
 */
export function gridAlignmentMoves(doc: DiagramDocument, layout: LayoutResult, selection: Selection): Map<ID, Delta> {
  const targets = new Set((selection.length ? selection : allGridItems(doc)).map((item) => item.id));
  const annotationBounds = resolveAnnotationBounds(doc, layout);
  const parents = new Map<ID, ID>();
  for (const group of doc.groups) {
    for (const child of group.children) parents.set(child, group.id);
    for (const child of group.borderChildren ?? []) parents.set(child.id, group.id);
  }

  const moves = new Map<ID, Delta>();
  const carried = new Map<ID, Delta>();
  // Returns the shift an item hands down to its contents.
  const resolve = (item: SelectionItem): Delta => {
    const known = carried.get(item.id);
    if (known) return known;
    const parent = parents.get(item.id);
    const inherited = parent ? resolve({ kind: "group", id: parent }) : { dx: 0, dy: 0 };
    let total = inherited;
    if (!isLocked(doc, item)) {
      const anchor = targets.has(item.id) ? gridAnchor(item, layout, annotationBounds) : undefined;
      if (anchor) {
        const x = anchor.x + inherited.dx;
        const y = anchor.y + inherited.dy;
        const dx = snapCoordinate(x, true) - x;
        const dy = snapCoordinate(y, true) - y;
        total = {
          dx: inherited.dx + (Math.abs(dx) > TOLERANCE_PX ? dx : 0),
          dy: inherited.dy + (Math.abs(dy) > TOLERANCE_PX ? dy : 0),
        };
      }
      if (total.dx || total.dy) moves.set(item.id, total);
    }
    carried.set(item.id, total);
    return total;
  };

  for (const group of doc.groups) resolve({ kind: "group", id: group.id });
  for (const resource of doc.resources) resolve({ kind: "resource", id: resource.id });
  for (const annotation of doc.annotations) resolve({ kind: "annotation", id: annotation.id });
  return moves;
}

/** Move the selection, or everything when nothing is selected, onto the grid in one edit. */
export function alignToGrid(doc: DiagramDocument, layout: LayoutResult, selection: Selection): DiagramDocument {
  const moves = gridAlignmentMoves(doc, layout, selection);
  if (!moves.size) return doc;
  const next = cloneDocument(doc);
  const view = getDefaultView(next);
  const annotationBounds = resolveAnnotationBounds(doc, layout);
  for (const [id, { dx, dy }] of moves) {
    const isAnnotation = next.annotations.some((annotation) => annotation.id === id);
    const place = (isAnnotation ? view.annotations?.[id] : view.places[id]) ?? {};
    const bounds = isAnnotation
      ? annotationBounds[id]
      : (layout.groups.find((group) => group.id === id)?.bounds ??
        layout.nodes.find((node) => node.id === id)?.obstacle);
    if (!bounds) continue;
    const moved = {
      ...place,
      x: Math.round(((place.pin ? place.x : undefined) ?? bounds.x) + dx),
      y: Math.round(((place.pin ? place.y : undefined) ?? bounds.y) + dy),
      pin: true,
      manual: true,
    };
    if (isAnnotation) {
      view.annotations ??= {};
      view.annotations[id] = moved;
    } else view.places[id] = moved;
  }
  return next;
}
