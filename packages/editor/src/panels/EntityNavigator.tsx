import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { SelectionItem } from "../model/types";
import { LayerIcon } from "../ui/LayerIcon";

export type NavigableEntity = SelectionItem & { label: string; iconType?: string; iconSrc?: string };

export function EntityNavigator({
  entities,
  selected,
  onSelect,
  onDelete,
  onFocusCanvas,
}: {
  entities: NavigableEntity[];
  selected: SelectionItem[];
  onSelect: (item: SelectionItem) => void;
  onDelete: (item: SelectionItem) => void;
  onFocusCanvas: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedKey = (item: SelectionItem) => `${item.kind}:${item.id}`;
  const selectedKeys = new Set(selected.map(selectedKey));

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!(target instanceof Node) || !rootRef.current?.contains(target)) setOpen(false);
    };
    window.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => window.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  // Keep the popover inside short windows, wherever the toolbar has wrapped to.
  useLayoutEffect(() => {
    if (!open) return;
    const fitToWindow = () => {
      const popover = popoverRef.current;
      if (!popover) return;
      popover.style.maxHeight = "";
      const available = window.innerHeight - popover.getBoundingClientRect().top - 8;
      if (popover.offsetHeight > available) popover.style.maxHeight = `${Math.max(0, available)}px`;
    };
    fitToWindow();
    window.addEventListener("resize", fitToWindow);
    return () => window.removeEventListener("resize", fitToWindow);
  }, [open, entities.length]);

  const focusItem = (index: number) => {
    const item = entities[index];
    if (!item) return;
    onSelect(item);
    itemRefs.current[index]?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="entity-navigator"
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="secondary-button entity-navigator-trigger"
        aria-expanded={open}
        aria-label="Canvas items"
        aria-haspopup="dialog"
        aria-controls="entity-navigator-dialog"
        onClick={() => setOpen((current) => !current)}
      >
        <span>Canvas items</span>
        <span className="entity-navigator-count">{entities.length}</span>
        <span className="entity-navigator-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={popoverRef}
          id="entity-navigator-dialog"
          className="entity-navigator-popover"
          role="dialog"
          aria-label="Canvas items"
        >
          <button
            type="button"
            className="entity-navigator-focus"
            onClick={() => {
              setOpen(false);
              onFocusCanvas();
            }}
          >
            Focus canvas
          </button>
          <div className="entity-navigator-list" role="listbox" aria-label="Editable canvas items">
            {entities.length === 0 ? (
              <span className="entity-navigator-empty">No editable canvas items</span>
            ) : (
              entities.map((item, index) => {
                const selected = selectedKeys.has(selectedKey(item));
                return (
                  <button
                    key={selectedKey(item)}
                    ref={(element) => {
                      itemRefs.current[index] = element;
                    }}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-entity-kind={item.kind}
                    className="entity-navigator-item"
                    onClick={() => {
                      onSelect(item);
                      setOpen(false);
                      onFocusCanvas();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Delete" || event.key === "Backspace") {
                        event.preventDefault();
                        onDelete(item);
                        return;
                      }
                      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
                      event.preventDefault();
                      const nextIndex =
                        event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? entities.length - 1
                            : (index + (event.key === "ArrowDown" ? 1 : -1) + entities.length) % entities.length;
                      focusItem(nextIndex);
                    }}
                  >
                    <LayerIcon type={item.iconType} src={item.iconSrc} kind={item.kind} />
                    <span>{item.label}</span>
                    <span className="entity-navigator-kind">{item.kind}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
