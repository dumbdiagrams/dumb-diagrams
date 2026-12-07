import { useEffect, useLayoutEffect, useRef, type ComponentType } from "react";
import { Keycaps } from "../ui/Keycaps";

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ComponentType;
  disabled?: boolean;
  shortcut?: string;
  danger?: boolean;
  separator?: boolean;
  onSelect?: () => void;
}

export function ContextMenu({
  x,
  y,
  items,
  onClose,
  ariaLabel = "Canvas context menu",
}: {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Keep the whole menu on screen when it opens near the right or bottom edge.
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const margin = 8;
    menu.style.left = `${Math.max(margin, Math.min(x, window.innerWidth - menu.offsetWidth - margin))}px`;
    menu.style.top = `${Math.max(margin, Math.min(y, window.innerHeight - menu.offsetHeight - margin))}px`;
  });

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, []);

  return (
    <div
      ref={ref}
      className="context-menu"
      style={{ left: x, top: y }}
      role="menu"
      aria-label={ariaLabel}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) =>
        item.separator ? (
          <div key={item.id} className="context-menu-separator" role="separator" />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            data-menu-item={item.id}
            className={`context-menu-item${item.danger ? " is-danger" : ""}`}
            disabled={item.disabled}
            aria-keyshortcuts={item.shortcut}
            onClick={() => {
              if (item.disabled) return;
              item.onSelect?.();
              onClose();
            }}
          >
            {item.icon && <item.icon />}
            <span className="context-menu-label">{item.label}</span>
            {item.shortcut && <Keycaps shortcut={item.shortcut} />}
          </button>
        ),
      )}
    </div>
  );
}
