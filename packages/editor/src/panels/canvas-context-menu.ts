import type { DiagramDocument, LayoutResult } from "@dumb-diagrams/runtime/core";
import { canGroupSelection, groupingBlocker, ungroupTargets } from "../model/grouping";
import { alignableTargets, type AlignAxis, type DistributeAxis } from "../model/object-alignment";
import type { Selection } from "../model/types";
import {
  IconAlignBottom,
  IconAlignCenter,
  IconAlignGrid,
  IconAlignLeft,
  IconAlignMiddle,
  IconAlignRight,
  IconAlignTop,
  IconArrangeFlow,
  IconBringToFront,
  IconCopy,
  IconCut,
  IconDistributeHorizontal,
  IconDistributeVertical,
  IconDuplicate,
  IconFit,
  IconGroups,
  IconLock,
  IconPaste,
  IconSendToBack,
  IconTrash,
  IconUngroup,
} from "../ui/icons";
import { sendToFront, sendToBack, setLocked } from "../editor-model";
import type { ContextMenuItem } from "./ContextMenu";

export function buildContextMenuItems(
  selection: Selection,
  doc: DiagramDocument,
  actions: {
    onCopy: () => void;
    onCut: () => void;
    onPaste: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
    onGroup: () => void;
    onDeleteGroup: () => void;
    onFitGroup: () => void;
    onUngroup: () => void;
    onDeleteGroupAndContents: () => void;
    onMutate: (change: (doc: DiagramDocument) => DiagramDocument) => void;
    onAlignToGrid: () => void;
    onAlign?: (axis: AlignAxis) => void;
    onDistribute?: (axis: DistributeAxis) => void;
    onArrangeByFlow?: () => void;
  },
  layout?: LayoutResult,
): ContextMenuItem[] {
  const items: ContextMenuItem[] = [];
  const hasSelection = selection.length > 0;

  if (hasSelection) {
    items.push(
      {
        id: "copy",
        icon: IconCopy,
        label: "Copy",
        shortcut: "⌘C / Ctrl+C",
        onSelect: actions.onCopy,
      },
      {
        id: "cut",
        icon: IconCut,
        label: "Cut",
        shortcut: "⌘X / Ctrl+X",
        onSelect: actions.onCut,
      },
      {
        id: "duplicate",
        icon: IconDuplicate,
        label: "Duplicate",
        shortcut: "⌘D / Ctrl+D",
        onSelect: actions.onDuplicate,
      },
      { id: "selection-divider", label: "", separator: true },
    );
  }

  items.push({
    id: "paste",
    icon: IconPaste,
    label: "Paste image or selection",
    shortcut: "⌘V / Ctrl+V",
    onSelect: actions.onPaste,
  });

  const alignToGridItem: ContextMenuItem = {
    id: "align-to-grid",
    icon: IconAlignGrid,
    label: hasSelection ? "Align to grid" : "Align all to grid",
    onSelect: actions.onAlignToGrid,
  };
  if (!hasSelection) {
    const emptyItems: ContextMenuItem[] = [...items, alignToGridItem];
    if (actions.onArrangeByFlow) {
      emptyItems.push({
        id: "arrange-by-flow",
        icon: IconArrangeFlow,
        label: "Arrange by flow",
        onSelect: actions.onArrangeByFlow,
      });
    }
    return emptyItems;
  }

  const ungroupItem: ContextMenuItem = {
    id: "ungroup",
    icon: IconUngroup,
    label: "Ungroup",
    shortcut: "⌘⇧G / Ctrl+Shift+G",
    onSelect: actions.onUngroup,
  };
  const canUngroup = ungroupTargets(doc, selection).length > 0;
  // When Ungroup applies, it replaces the explanation of why Group does not.
  const blocker = canUngroup ? null : groupingBlocker(doc, selection, layout);
  if (blocker) {
    items.push({ id: "group-unavailable", icon: IconGroups, label: blocker, disabled: true });
  }

  if (canGroupSelection(doc, selection, layout)) {
    items.push({
      id: "group",
      icon: IconGroups,
      label: "Group",
      shortcut: "⌘G / Ctrl+G",
      onSelect: actions.onGroup,
    });
  }

  // A single selected boundary lists Ungroup with its other boundary actions below.
  if (canUngroup && selection.length > 1) items.push(ungroupItem);

  const alignableCount = layout
    ? alignableTargets(doc, selection, layout).length
    : selection.filter((item) => item.kind !== "edge").length;

  if (alignableCount >= 2 && actions.onAlign) {
    const onAlign = actions.onAlign;
    const alignSubmenu: ContextMenuItem[] = [
      { id: "align-left", icon: IconAlignLeft, label: "Align left", onSelect: () => onAlign("left") },
      { id: "align-center", icon: IconAlignCenter, label: "Align center", onSelect: () => onAlign("center") },
      { id: "align-right", icon: IconAlignRight, label: "Align right", onSelect: () => onAlign("right") },
      { id: "align-axis-divider", label: "", separator: true },
      { id: "align-top", icon: IconAlignTop, label: "Align top", onSelect: () => onAlign("top") },
      { id: "align-middle", icon: IconAlignMiddle, label: "Align middle", onSelect: () => onAlign("middle") },
      { id: "align-bottom", icon: IconAlignBottom, label: "Align bottom", onSelect: () => onAlign("bottom") },
    ];
    items.push({
      id: "align",
      icon: IconAlignCenter,
      label: "Align",
      submenu: alignSubmenu,
    });
  }

  if (alignableCount >= 3 && actions.onDistribute) {
    const onDistribute = actions.onDistribute;
    items.push({
      id: "distribute",
      icon: IconDistributeHorizontal,
      label: "Distribute",
      submenu: [
        {
          id: "distribute-horizontal",
          icon: IconDistributeHorizontal,
          label: "Distribute horizontally",
          onSelect: () => onDistribute("horizontal"),
        },
        {
          id: "distribute-vertical",
          icon: IconDistributeVertical,
          label: "Distribute vertically",
          onSelect: () => onDistribute("vertical"),
        },
      ],
    });
  }

  if (selection.some((item) => item.kind !== "edge")) items.push(alignToGridItem);

  if (selection.length === 1) {
    const item = selection[0]!;
    const view = doc.views[0];
    const place = item.kind === "annotation" ? view?.annotations?.[item.id] : view?.places[item.id];
    const locked = Boolean(place?.locked);

    items.push({ id: "object-divider", label: "", separator: true });
    items.push({
      id: "front",
      icon: IconBringToFront,
      label: "Bring to front",
      onSelect: () => actions.onMutate((next) => sendToFront(next, item.id)),
    });
    items.push({
      id: "back",
      icon: IconSendToBack,
      label: "Send to back",
      onSelect: () => actions.onMutate((next) => sendToBack(next, item.id)),
    });
    items.push({
      id: "lock",
      icon: IconLock,
      label: locked ? "Unlock position" : "Lock position",
      onSelect: () =>
        actions.onMutate((next) =>
          setLocked(next, item.kind as "resource" | "group" | "edge" | "annotation", item.id, !locked),
        ),
    });

    if (item.kind === "group") {
      items.push({ id: "group-actions-divider", label: "", separator: true });
      items.push({
        id: "fit-group-to-contents",
        icon: IconFit,
        label: "Fit to contents",
        onSelect: actions.onFitGroup,
      });
      if (canUngroup) items.push(ungroupItem);
      items.push({
        id: "delete-group",
        icon: IconTrash,
        label: "Delete group",
        onSelect: actions.onDeleteGroup,
      });
      items.push({
        id: "delete-group-and-contents",
        icon: IconTrash,
        label: "Delete group and contents",
        danger: true,
        onSelect: actions.onDeleteGroupAndContents,
      });
    }
  }

  // A single selected group has explicit boundary actions above. Omitting a
  // second generic Delete keeps destructive subtree deletion intentional.
  if (!(selection.length === 1 && selection[0]?.kind === "group")) {
    items.push({ id: "delete-divider", label: "", separator: true });
    items.push({
      id: "delete",
      icon: IconTrash,
      label:
        selection.length > 1
          ? `Delete ${selection.length} items`
          : selection[0]?.kind === "edge"
            ? "Delete connector"
            : "Delete",
      shortcut: "⌫ / Delete",
      danger: true,
      onSelect: actions.onDelete,
    });
  }

  return items;
}
