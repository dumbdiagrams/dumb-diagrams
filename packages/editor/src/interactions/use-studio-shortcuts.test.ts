import { describe, expect, it } from "vitest";

import { isTypingField, resolveStudioShortcut, type ShortcutKeyEvent } from "./use-studio-shortcuts";

function keyEvent(overrides: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent {
  return {
    key: "",
    code: "",
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    defaultPrevented: false,
    ...overrides,
  };
}

const readyContext = {
  modalOpen: false,
  ready: true,
  editableTarget: false,
  inNavigationChrome: false,
};

describe("isTypingField", () => {
  it("recognizes text inputs, textareas, selects, contentEditable, and CodeMirror editors", () => {
    expect(isTypingField({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTypingField({ tagName: "SELECT" })).toBe(true);
    expect(isTypingField({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(isTypingField({ tagName: "INPUT", type: "search" })).toBe(true);
    expect(isTypingField({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTypingField({ tagName: "DIV", closest: (selector) => selector === ".cm-editor" })).toBe(true);
  });

  it("ignores non-typing inputs and ordinary elements", () => {
    for (const type of ["checkbox", "radio", "range", "color", "button", "file", "submit", "reset", "hidden"]) {
      expect(isTypingField({ tagName: "INPUT", type })).toBe(false);
    }
    expect(isTypingField({ tagName: "DIV" })).toBe(false);
    expect(isTypingField({ tagName: "BUTTON" })).toBe(false);
  });
});

describe("resolveStudioShortcut", () => {
  it("maps file, edit, tool, palette, escape, and arrow nudge shortcuts", () => {
    expect(resolveStudioShortcut(keyEvent({ code: "KeyK", metaKey: true }), readyContext)).toEqual({
      kind: "palette",
    });
    expect(resolveStudioShortcut(keyEvent({ code: "KeyS", ctrlKey: true }), readyContext)).toEqual({
      kind: "command",
      id: "command-save",
    });
    expect(resolveStudioShortcut(keyEvent({ code: "KeyS", metaKey: true, shiftKey: true }), readyContext)).toEqual({
      kind: "command",
      id: "command-save-as",
    });
    expect(resolveStudioShortcut(keyEvent({ code: "KeyZ", metaKey: true }), readyContext)).toEqual({
      kind: "command",
      id: "command-undo",
    });
    expect(resolveStudioShortcut(keyEvent({ code: "KeyZ", metaKey: true, shiftKey: true }), readyContext)).toEqual({
      kind: "command",
      id: "command-redo",
    });
    expect(resolveStudioShortcut(keyEvent({ code: "KeyG", ctrlKey: true }), readyContext)).toEqual({
      kind: "command",
      id: "command-group",
    });
    expect(resolveStudioShortcut(keyEvent({ code: "KeyG", ctrlKey: true, shiftKey: true }), readyContext)).toEqual({
      kind: "command",
      id: "command-ungroup",
    });
    expect(resolveStudioShortcut(keyEvent({ key: "Escape", code: "Escape" }), readyContext)).toEqual({
      kind: "escape",
    });
    expect(resolveStudioShortcut(keyEvent({ key: "Backspace" }), readyContext)).toEqual({
      kind: "command",
      id: "command-delete-selection",
    });
    expect(resolveStudioShortcut(keyEvent({ code: "KeyV" }), readyContext)).toEqual({
      kind: "command",
      id: "command-select",
    });
    expect(resolveStudioShortcut(keyEvent({ code: "KeyT" }), readyContext)).toEqual({
      kind: "command",
      id: "command-text",
    });
    expect(resolveStudioShortcut(keyEvent({ key: "ArrowRight" }), readyContext)).toEqual({
      kind: "nudge",
      dx: 8,
      dy: 0,
    });
    expect(resolveStudioShortcut(keyEvent({ key: "ArrowUp", shiftKey: true }), readyContext)).toEqual({
      kind: "nudge",
      dx: 0,
      dy: -32,
    });
  });

  it("respects modal state, readiness, editable targets, and navigation chrome", () => {
    expect(resolveStudioShortcut(keyEvent({ key: "Backspace" }), { ...readyContext, modalOpen: true })).toEqual({
      kind: "prevent-only",
    });
    expect(
      resolveStudioShortcut(keyEvent({ key: "Backspace" }), {
        ...readyContext,
        modalOpen: true,
        editableTarget: true,
      }),
    ).toBeNull();
    expect(resolveStudioShortcut(keyEvent({ code: "KeyS", metaKey: true }), { ...readyContext, ready: false })).toEqual(
      {
        kind: "prevent-only",
      },
    );
    expect(resolveStudioShortcut(keyEvent({ code: "KeyV" }), { ...readyContext, ready: false })).toBeNull();
    // File shortcuts still run inside editable fields, edit shortcuts do not.
    expect(
      resolveStudioShortcut(keyEvent({ code: "KeyS", metaKey: true }), { ...readyContext, editableTarget: true }),
    ).toEqual({ kind: "command", id: "command-save" });
    expect(
      resolveStudioShortcut(keyEvent({ code: "KeyG", metaKey: true }), { ...readyContext, editableTarget: true }),
    ).toBeNull();
    // Unmodified keys in tab/layer chrome are left to native focus/navigation.
    expect(
      resolveStudioShortcut(keyEvent({ key: "ArrowDown" }), { ...readyContext, inNavigationChrome: true }),
    ).toBeNull();
    expect(
      resolveStudioShortcut(keyEvent({ code: "KeyG", metaKey: true, defaultPrevented: true }), readyContext),
    ).toBeNull();
  });
});
