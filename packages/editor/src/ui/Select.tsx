import { type CSSProperties, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type SelectOption<T extends string> = {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Extra styling for this option and for the trigger while it is selected, e.g. a font sample. */
  style?: CSSProperties;
};

const MENU_MAX_HEIGHT = 280;
const TYPEAHEAD_RESET_MS = 700;

/** A single-choice dropdown that looks and behaves the same on every platform. */
export function Select<T extends string>({
  id,
  value,
  options,
  onChange,
  className = "",
  "aria-labelledby": labelledBy,
}: {
  id?: string;
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  className?: string;
  "aria-labelledby"?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const outside = (target: EventTarget | null) =>
      !menu.current?.contains(target as Node) && !trigger.current?.contains(target as Node);
    const closeOnPointer = (event: PointerEvent) => {
      if (outside(event.target)) setOpen(false);
    };
    // The menu is positioned once, so close it when the page under it moves.
    const anchor = trigger.current?.getBoundingClientRect();
    const closeOnMove = (event: Event) => {
      if (menu.current?.contains(event.target as Node)) return;
      const now = trigger.current?.getBoundingClientRect();
      if (event.type === "scroll" && now && anchor && Math.abs(now.top - anchor.top) < 1) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnPointer, true);
    window.addEventListener("resize", closeOnMove);
    window.addEventListener("scroll", closeOnMove, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointer, true);
      window.removeEventListener("resize", closeOnMove);
      window.removeEventListener("scroll", closeOnMove, true);
    };
  }, [open]);

  useEffect(() => {
    // Scroll only the list; scrollIntoView could also scroll the panel and close the menu.
    const list = menu.current;
    const item = list?.children[active] as HTMLElement | undefined;
    if (!open || !list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }, [open, active]);

  const openMenu = () => {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const openUp = below < 200 && above > below;
    setMenuStyle({
      left: rect.left,
      minWidth: rect.width,
      maxHeight: Math.min(MENU_MAX_HEIGHT, openUp ? above : below),
      ...(openUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    });
    setActive(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    );
    setOpen(true);
  };

  const choose = (option: SelectOption<T> | undefined) => {
    if (!option || option.disabled) return;
    setOpen(false);
    if (option.value !== value) onChange(option.value);
  };

  const move = (from: number, step: 1 | -1) => {
    for (let index = from + step; index >= 0 && index < options.length; index += step) {
      if (!options[index]!.disabled) {
        setActive(index);
        return;
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        handled();
        openMenu();
      }
      return;
    }
    if (event.key === "Escape") {
      handled();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if (event.key === "Enter" || event.key === " ") {
      handled();
      choose(options[active]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      handled();
      move(active, event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Home" || event.key === "End") {
      handled();
      move(event.key === "Home" ? -1 : options.length, event.key === "Home" ? 1 : -1);
    } else if (event.key.length === 1) {
      handled();
      const now = Date.now();
      const text = (now - typed.current.at > TYPEAHEAD_RESET_MS ? "" : typed.current.text) + event.key.toLowerCase();
      typed.current = { text, at: now };
      const match = options.findIndex((option) => !option.disabled && option.label.toLowerCase().startsWith(text));
      if (match >= 0) setActive(match);
    }
  };

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-labelledby={labelledBy}
        data-value={value}
        className={`ui-select${className ? ` ${className}` : ""}`}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
        // Space activates a button on keyup, which would reopen the menu just closed from the keyboard.
        onKeyUp={(event) => {
          if (event.key === " ") event.preventDefault();
        }}
        onBlur={() => setOpen(false)}
      >
        <span className="ui-select-value" style={selected?.style}>
          {selected?.label ?? ""}
        </span>
        <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12">
          <path
            d="m3 4.5 3 3 3-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open &&
        createPortal(
          <div ref={menu} id={listId} role="listbox" className="ui-select-menu" style={menuStyle}>
            {options.map((option, index) => (
              <div
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.disabled || undefined}
                className={index === active ? "is-active" : undefined}
                // Keep focus on the trigger so blur does not close the menu before the click lands.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => !option.disabled && setActive(index)}
                onClick={() => choose(option)}
              >
                <span style={option.style}>{option.label}</span>
                {option.description && <small>{option.description}</small>}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
