import type { DiagramDocument, LayoutResult, Point, Rect } from "@dumb-diagrams/runtime/core";
import { getDefaultView } from "@dumb-diagrams/runtime/core";
import { snapPoint } from "../grid";
import { insideStart, rootInsertionPoint, settleItems } from "./insertion-point";
import { placeCustomIcons, type PlaceableIcon } from "../model/custom-icon-placement";
import { shortName } from "../model/custom-library";
import type { Selection } from "../model/types";
import { groupAt, selectedBoundary, SOURCE_BLOCKED } from "./catalog-actions";
import { growToHold } from "../model/grouping";
import { drawnSize } from "../model/placement";

type CustomIconContext = { doc: DiagramDocument; layout: LayoutResult; selection: Selection; snapToGrid: boolean };
type CustomIconActionsOptions = {
  context: CustomIconContext | null;
  commit: (doc: DiagramDocument) => boolean;
  selectInserted: (items: Selection) => void;
  visibleArea?: () => Rect | undefined;
  notify: (message: string) => void;
};

/** Dropped icons stay put and their boundary adjusts; icons added by click move to free room in it. */
function positioned(
  { doc, layout }: CustomIconContext,
  added: DiagramDocument,
  ids: readonly string[],
  parent: string | undefined,
  dropped: Point | undefined,
): DiagramDocument {
  if (!parent) return added;
  if (!dropped) return settleItems(doc, layout, added, ids, parent);
  const places = getDefaultView(added).places;
  const held = ids.map((id) => ({ parent, rect: { x: places[id]!.x!, y: places[id]!.y!, ...drawnSize(added, id) } }));
  return growToHold(added, held, layout);
}

/** Place custom icons where they were dropped, or in a free spot when added by click. */
export function createCustomIconActions({
  context,
  commit,
  selectInserted,
  visibleArea,
  notify,
}: CustomIconActionsOptions) {
  return (icons: readonly PlaceableIcon[], point?: Point) => {
    if (!icons.length) return;
    if (!context) {
      notify(SOURCE_BLOCKED);
      return;
    }
    const parent = point ? groupAt(context.layout, point) : selectedBoundary(context.doc, context.selection);
    const size = { w: 96, h: 96 };
    const start =
      point ??
      (parent
        ? insideStart(context.layout, parent, size, true, context.snapToGrid)
        : rootInsertionPoint(context.doc, context.layout, 240, size, visibleArea?.()));
    const placed = placeCustomIcons(context.doc, icons, parent, snapPoint(start, context.snapToGrid));
    const [failure] = placed.failures;
    if (failure) notify(`${shortName(failure.name)}: ${failure.message}`);
    if (!placed.ids.length || !commit(positioned(context, placed.doc, placed.ids, parent, point))) return;
    selectInserted(placed.ids.map((id) => ({ kind: "resource", id })));
  };
}
