import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

import { EXPORT_FORMATS, isExportFormatSupported, type ExportFormat } from "../state/export-actions";
import { IconCaret, IconExport } from "../ui/icons";

export function ExportMenu({
  onOpenExport,
  selectionCount = 0,
}: {
  onOpenExport: (format: ExportFormat) => void;
  selectionCount?: number;
}) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const supportedFormats = EXPORT_FORMATS.filter((format) => isExportFormatSupported(format.value));

  const calculateMenuStyle = (): CSSProperties => {
    const trigger = triggerRef.current?.getBoundingClientRect();
    if (!trigger) return {};

    const margin = 12;
    const gap = 8;
    const width = Math.min(330, Math.max(0, window.innerWidth - margin * 2));
    const left = Math.max(margin, Math.min(trigger.right - width, window.innerWidth - width - margin));
    const below = window.innerHeight - trigger.bottom - margin - gap;
    const above = trigger.top - margin - gap;
    const openUp = below < 300 && above > below;
    const maxHeight = Math.min(640, Math.max(0, openUp ? above : below));

    return {
      position: "fixed",
      left: `${left}px`,
      right: "auto",
      width: `${width}px`,
      maxHeight: `${maxHeight}px`,
      ...(openUp
        ? { top: "auto", bottom: `${window.innerHeight - trigger.top + gap}px` }
        : { top: `${trigger.bottom + gap}px`, bottom: "auto" }),
    };
  };

  const close = (returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    };
    const onViewportChange = () => setMenuStyle(calculateMenuStyle());

    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open]);

  const openMenu = (focusIndex = 0) => {
    setMenuStyle(calculateMenuStyle());
    setOpen(true);
    window.setTimeout(() => itemRefs.current[focusIndex]?.focus(), 0);
  };

  const focusItem = (index: number) => {
    itemRefs.current[index]?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (open) focusItem(0);
      else openMenu(0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (open) focusItem(supportedFormats.length - 1);
      else openMenu(supportedFormats.length - 1);
    } else if (open && event.key === "Home") {
      event.preventDefault();
      focusItem(0);
    } else if (open && event.key === "End") {
      event.preventDefault();
      focusItem(supportedFormats.length - 1);
    }
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      // The menu is portaled to <body>, so resume tabbing from the trigger.
      if (event.shiftKey) event.preventDefault();
      close(true);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const current = Math.max(0, itemRefs.current.indexOf(document.activeElement as HTMLButtonElement));
    const last = supportedFormats.length - 1;
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : (current + step + supportedFormats.length) % supportedFormats.length;
    focusItem(next);
  };

  const choose = (format: ExportFormat) => {
    close();
    onOpenExport(format);
  };

  return (
    <div className="export-menu" ref={ref}>
      <button
        type="button"
        className="primary-button export-primary"
        aria-label={selectionCount > 0 ? "Export selection" : "Export"}
        title={selectionCount > 0 ? `Export (${selectionCount} selected, you can export just those)` : "Export"}
        onClick={() => choose("svg")}
      >
        <IconExport />
        <span>Export</span>
        {/* A corner badge, so selecting something never changes the button's width. */}
        {selectionCount > 0 && (
          <small className="export-selection-count" aria-hidden="true">
            {selectionCount}
          </small>
        )}
      </button>
      <button
        type="button"
        className="primary-button caret"
        aria-label="More export formats"
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        ref={triggerRef}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        <IconCaret />
      </button>
      {open &&
        createPortal(
          <div
            id={menuId}
            ref={menuRef}
            className="export-dropdown"
            role="menu"
            aria-label="Export as"
            style={menuStyle}
            onKeyDown={handleMenuKeyDown}
          >
            <div className="export-dropdown-heading">
              <span>Export as</span>
              {selectionCount > 0 && <small>{selectionCount} selected</small>}
            </div>
            <div className="export-format-list">
              {supportedFormats.map((format, index) => (
                <button
                  key={format.value}
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  type="button"
                  className="export-format-option"
                  role="menuitem"
                  onClick={() => choose(format.value)}
                >
                  <span className="export-format-badge">.{format.extension}</span>
                  <span className="export-format-text">
                    <span className="export-format-name">{format.label}</span>
                    <span className="export-format-description">{format.description}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="export-dropdown-footer">
              <span>Choose scope, theme, and dimensions next</span>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
