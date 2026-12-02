import type { DiagramDocument, LayoutResult, Point } from "@dumb-diagrams/runtime/core";
import { leftStagingInsertionPoint, snapPoint } from "../grid";
import { placeCustomIcons, type PlaceableIcon } from "../model/custom-icon-placement";
import { shortName } from "../model/custom-library";
import type { Selection } from "../model/types";
import { groupAt, insertionPoint } from "./catalog-actions";

type CustomIconContext = { doc: DiagramDocument; layout: LayoutResult; selection: Selection; snapToGrid: boolean };
type CustomIconActionsOptions = {
  context: CustomIconContext | null;
  commit: (doc: DiagramDocument) => boolean;
  /** `dropped` is true when the icons were dragged in, so the drawer should stay open. */
  selectInserted: (items: Selection, options: { dropped: boolean }) => void;
  notify: (message: string) => void;
};

/** Place custom icons where they were dropped, or beside the selection when added by click. */
export function createCustomIconActions({ context, commit, selectInserted, notify }: CustomIconActionsOptions) {
  return (icons: readonly PlaceableIcon[], point?: Point) => {
    if (!context || !icons.length) return;
    const primary = context.selection[0];
    const parent = point ? groupAt(context.layout, point) : primary?.kind === "group" ? primary.id : undefined;
    const at = snapPoint(
      point ??
        (parent ? insertionPoint(context.layout, parent) : leftStagingInsertionPoint(context.doc, context.layout, 240)),
      context.snapToGrid,
    );
    const placed = placeCustomIcons(context.doc, icons, parent, at);
    const [failure] = placed.failures;
    if (failure) notify(`${shortName(failure.name)}: ${failure.message}`);
    if (!placed.ids.length || !commit(placed.doc)) return;
    selectInserted(
      placed.ids.map((id) => ({ kind: "resource", id })),
      { dropped: Boolean(point) },
    );
  };
}
