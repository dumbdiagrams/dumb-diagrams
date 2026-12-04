import { describe, expect, it } from "vitest";

import { shortcutKeys } from "./Keycaps";

describe("shortcutKeys", () => {
  it("selects platform-specific variants separated by ' / '", () => {
    expect(shortcutKeys("⌘N / Ctrl+N", true)).toEqual(["⌘", "N"]);
    expect(shortcutKeys("⌘N / Ctrl+N", false)).toEqual(["Ctrl", "N"]);
    expect(shortcutKeys("⌫ / Delete", true)).toEqual(["⌫"]);
    expect(shortcutKeys("⌫ / Delete", false)).toEqual(["Delete"]);
  });

  it("expands Cmd/Ctrl, Shift, and Alt modifiers per platform", () => {
    expect(shortcutKeys("Cmd/Ctrl+G", true)).toEqual(["⌘", "G"]);
    expect(shortcutKeys("Cmd/Ctrl+G", false)).toEqual(["Ctrl", "G"]);
    expect(shortcutKeys("Ctrl/Cmd+Shift+Alt+Z", true)).toEqual(["⌘", "⇧", "⌥", "Z"]);
    expect(shortcutKeys("Ctrl/Cmd+Shift+Alt+Z", false)).toEqual(["Ctrl", "Shift", "Alt", "Z"]);
  });

  it("splits modifier glyph runs while keeping words intact", () => {
    expect(shortcutKeys("⌘⇧S", true)).toEqual(["⌘", "⇧", "S"]);
    expect(shortcutKeys("esc", true)).toEqual(["esc"]);
    expect(shortcutKeys("esc", false)).toEqual(["esc"]);
    expect(shortcutKeys("↑", true)).toEqual(["↑"]);
    expect(shortcutKeys("← / →", true)).toEqual(["←"]);
    expect(shortcutKeys("← / →", false)).toEqual(["→"]);
  });
});
