import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { IconCaret } from "../ui/icons";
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
  submenu?: ContextMenuItem[];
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
  const submenuRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef(new Map<string, HTMLButtonElement | null>());
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);
  const [submenuPos, setSubmenuPos] = useState<{ left: number; top: number } | null>(null);

  // Keep the whole menu on screen when it opens near the right or bottom edge.
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const margin = 8;
    menu.style.left = `${Math.max(margin, Math.min(x, window.innerWidth - menu.offsetWidth - margin))}px`;
    menu.style.top = `${Math.max(margin, Math.min(y, window.innerHeight - menu.offsetHeight - margin))}px`;
  });

  // Position the open submenu beside its trigger, flipping left if near the right edge.
  useLayoutEffect(() => {
    if (!openSubmenuId) {
      setSubmenuPos(null);
      return;
    }
    const trigger = triggerRefs.current.get(openSubmenuId);
    const submenu = submenuRef.current;
    if (!trigger) return;
    const margin = 8;
    const rect = trigger.getBoundingClientRect();
    const width = submenu?.offsetWidth ?? 210;
    const height = submenu?.offsetHeight ?? 240;
    const fitsRight = rect.right + 4 + width <= window.innerWidth - margin;
    const left = fitsRight ? rect.right + 4 : Math.max(margin, rect.left - width - 4);
    const top = Math.max(margin, Math.min(rect.top - 6, window.innerHeight - height - margin));
    setSubmenuPos({ left, top });
  }, [openSubmenuId]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current?.contains(event.target as Node)) return;
      if (submenuRef.current?.contains(event.target as Node)) return;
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

  const focusSibling = (container: HTMLElement | null, current: HTMLButtonElement, direction: 1 | -1) => {
    if (!container) return;
    const buttons = [...container.querySelectorAll<HTMLButtonElement>("button[role='menuitem']:not(:disabled)")];
    if (!buttons.length) return;
    const index = buttons.indexOf(current);
    const next = buttons[(index + direction + buttons.length) % buttons.length];
    next?.focus();
  };

  const focusSubmenuFirst = (submenuId: string) => {
    setOpenSubmenuId(submenuId);
    window.requestAnimationFrame(() => {
      submenuRef.current?.querySelector<HTMLButtonElement>("button[role='menuitem']:not(:disabled)")?.focus();
    });
  };

  const handleRootKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, item: ContextMenuItem) => {
    const hasSubmenu = Boolean(item.submenu?.length);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusSibling(ref.current, event.currentTarget, 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusSibling(ref.current, event.currentTarget, -1);
    } else if (event.key === "ArrowRight" && hasSubmenu && !item.disabled) {
      event.preventDefault();
      focusSubmenuFirst(item.id);
    } else if (event.key === "Home") {
      event.preventDefault();
      ref.current?.querySelector<HTMLButtonElement>("button[role='menuitem']:not(:disabled)")?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const buttons = [
        ...(ref.current?.querySelectorAll<HTMLButtonElement>("button[role='menuitem']:not(:disabled)") ?? []),
      ];
      buttons.at(-1)?.focus();
    }
  };

  const handleSubmenuKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, parentId: string) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusSibling(submenuRef.current, event.currentTarget, 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusSibling(submenuRef.current, event.currentTarget, -1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setOpenSubmenuId(null);
      triggerRefs.current.get(parentId)?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      submenuRef.current?.querySelector<HTMLButtonElement>("button[role='menuitem']:not(:disabled)")?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const buttons = [
        ...(submenuRef.current?.querySelectorAll<HTMLButtonElement>("button[role='menuitem']:not(:disabled)") ?? []),
      ];
      buttons.at(-1)?.focus();
    }
  };

  const activeSubmenuItem = openSubmenuId
    ? items.find((item) => item.id === openSubmenuId && item.submenu?.length)
    : undefined;

  return (
    <>
      <div
        ref={ref}
        className="context-menu"
        style={{ left: x, top: y }}
        role="menu"
        aria-label={ariaLabel}
        onContextMenu={(event) => event.preventDefault()}
      >
        {items.map((item) => {
          if (item.separator) {
            return <div key={item.id} className="context-menu-separator" role="separator" />;
          }
          const hasSubmenu = Boolean(item.submenu?.length);
          const isOpen = hasSubmenu && openSubmenuId === item.id;
          return (
            <button
              key={item.id}
              ref={(element) => {
                if (hasSubmenu) triggerRefs.current.set(item.id, element);
              }}
              type="button"
              role="menuitem"
              data-menu-item={item.id}
              className={`context-menu-item${item.danger ? " is-danger" : ""}${isOpen ? " is-submenu-open" : ""}`}
              disabled={item.disabled}
              aria-keyshortcuts={item.shortcut}
              aria-haspopup={hasSubmenu ? "menu" : undefined}
              aria-expanded={hasSubmenu ? isOpen : undefined}
              onPointerEnter={() => {
                if (hasSubmenu && !item.disabled) setOpenSubmenuId(item.id);
                else setOpenSubmenuId(null);
              }}
              onClick={() => {
                if (item.disabled) return;
                if (hasSubmenu) {
                  focusSubmenuFirst(item.id);
                  return;
                }
                item.onSelect?.();
                onClose();
              }}
              onKeyDown={(event) => handleRootKeyDown(event, item)}
            >
              {item.icon && <item.icon />}
              <span className="context-menu-label">{item.label}</span>
              {item.shortcut && <Keycaps shortcut={item.shortcut} />}
              {hasSubmenu && <IconCaret className="context-menu-caret" />}
            </button>
          );
        })}
      </div>
      {activeSubmenuItem?.submenu && (
        <div
          ref={submenuRef}
          className="context-menu context-menu-submenu"
          style={
            submenuPos ? { left: submenuPos.left, top: submenuPos.top } : { left: x, top: y, visibility: "hidden" }
          }
          role="menu"
          aria-label={`${activeSubmenuItem.label} submenu`}
          onContextMenu={(event) => event.preventDefault()}
        >
          {activeSubmenuItem.submenu.map((subItem) =>
            subItem.separator ? (
              <div key={subItem.id} className="context-menu-separator" role="separator" />
            ) : (
              <button
                key={subItem.id}
                type="button"
                role="menuitem"
                data-menu-item={subItem.id}
                className={`context-menu-item${subItem.danger ? " is-danger" : ""}`}
                disabled={subItem.disabled}
                aria-keyshortcuts={subItem.shortcut}
                onClick={() => {
                  if (subItem.disabled) return;
                  subItem.onSelect?.();
                  onClose();
                }}
                onKeyDown={(event) => handleSubmenuKeyDown(event, activeSubmenuItem.id)}
              >
                {subItem.icon && <subItem.icon />}
                <span className="context-menu-label">{subItem.label}</span>
                {subItem.shortcut && <Keycaps shortcut={subItem.shortcut} />}
              </button>
            ),
          )}
        </div>
      )}
    </>
  );
}
