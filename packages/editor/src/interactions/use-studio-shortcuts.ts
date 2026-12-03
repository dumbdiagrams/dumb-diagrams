import { useEffect, useRef } from "react";
import type { Command } from "../panels/CommandPalette";

const FILE_SHORTCUTS: Record<string, string> = {
  KeyN: "command-new",
  KeyO: "command-open",
  KeyS: "command-save",
  KeyW: "command-close-tab",
};
const EDIT_SHORTCUTS: Record<string, string> = {
  KeyG: "command-group",
  KeyZ: "command-undo",
  KeyY: "command-redo",
  KeyA: "command-select-all",
  KeyC: "command-copy",
  KeyX: "command-cut",
  KeyV: "command-paste",
  KeyD: "command-duplicate-selection",
};

export type TypingFieldLike = {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
};

const NON_TYPING_INPUT_TYPES = new Set([
  "file",
  "button",
  "submit",
  "reset",
  "checkbox",
  "radio",
  "hidden",
  "range",
  "color",
]);

export function isTypingField(element: TypingFieldLike): boolean {
  if (element.closest?.(".cm-editor") || element.isContentEditable) return true;
  const tag = element.tagName?.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  return !NON_TYPING_INPUT_TYPES.has(element.type ?? "");
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    (target instanceof HTMLElement && isTypingField(target)) ||
    (document.activeElement instanceof HTMLElement && isTypingField(document.activeElement))
  );
}

export type ShortcutKeyEvent = {
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  defaultPrevented: boolean;
};

export type StudioShortcutAction =
  | { kind: "command"; id: string }
  | { kind: "palette" }
  | { kind: "escape" }
  | { kind: "nudge"; dx: number; dy: number }
  | { kind: "prevent-only" };

export function resolveStudioShortcut(
  event: ShortcutKeyEvent,
  context: {
    modalOpen: boolean;
    ready: boolean;
    editableTarget: boolean;
    inNavigationChrome: boolean;
  },
): StudioShortcutAction | null {
  if (event.defaultPrevented) return null;
  if (context.modalOpen) {
    // WebKit can navigate back on Backspace outside an editable field.
    if (!context.editableTarget && (event.key === "Backspace" || event.key === "Delete")) {
      return { kind: "prevent-only" };
    }
    return null;
  }
  const mod = event.metaKey || event.ctrlKey;
  if (!context.ready) {
    return mod ? { kind: "prevent-only" } : null;
  }
  if (mod && event.code === "KeyK") {
    return { kind: "palette" };
  }
  if (mod && FILE_SHORTCUTS[event.code]) {
    return {
      kind: "command",
      id: event.shiftKey && event.code === "KeyS" ? "command-save-as" : FILE_SHORTCUTS[event.code]!,
    };
  }
  if (context.editableTarget) return null;
  if (!mod && context.inNavigationChrome) return null;
  if (mod && EDIT_SHORTCUTS[event.code]) {
    const id =
      event.shiftKey && event.code === "KeyZ"
        ? "command-redo"
        : event.shiftKey && event.code === "KeyG"
          ? "command-ungroup"
          : EDIT_SHORTCUTS[event.code]!;
    return { kind: "command", id };
  }
  if (event.key === "Escape") return { kind: "escape" };
  if (event.key === "Backspace" || event.key === "Delete") return { kind: "command", id: "command-delete-selection" };
  if (!mod && event.code === "KeyV") return { kind: "command", id: "command-select" };
  if (!mod && event.code === "KeyT") return { kind: "command", id: "command-text" };
  if (!mod && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
    const step = event.shiftKey ? 32 : 8;
    return {
      kind: "nudge",
      dx: event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0,
      dy: event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0,
    };
  }
  return null;
}

type ShortcutOptions = {
  ready: boolean;
  commands: Command[];
  onOpenPalette: () => void;
  onEscape: () => void;
  onNudge: (dx: number, dy: number) => void;
};

/** The command palette and keyboard share actions; modal and text input own their keys. */
export function useStudioShortcuts(options: ShortcutOptions): void {
  const current = useRef(options);
  current.current = options;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { ready, commands, onOpenPalette, onEscape, onNudge } = current.current;
      const action = resolveStudioShortcut(event, {
        modalOpen: Boolean(document.querySelector('[aria-modal="true"]')),
        ready,
        editableTarget: isEditableTarget(event.target),
        inNavigationChrome:
          event.target instanceof Element && Boolean(event.target.closest(".workspace-tabs, .entity-navigator")),
      });
      if (!action) return;
      if (action.kind === "prevent-only") {
        event.preventDefault();
        return;
      }
      if (action.kind === "palette") {
        event.preventDefault();
        onOpenPalette();
        return;
      }
      if (action.kind === "command") {
        event.preventDefault();
        const command = commands.find((candidate) => candidate.id === action.id);
        if (command && !command.disabled) command.onSelect();
        else command?.onBlocked?.();
        return;
      }
      if (action.kind === "escape") {
        onEscape();
        return;
      }
      event.preventDefault();
      onNudge(action.dx, action.dy);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
