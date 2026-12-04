const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

const MODIFIER_GLYPHS = new Set(["⌘", "⇧", "⌥", "⌃", "⌫", "⏎", "↵", "↑", "↓", "←", "→"]);

/**
 * Split a shortcut label into one entry per physical key. Accepts the forms Studio uses:
 * "⌘N / Ctrl+N" (one label per platform), "Cmd/Ctrl+G", "⌘⇧S" and plain keys such as "V".
 */
export function shortcutKeys(shortcut: string, mac: boolean = IS_MAC): string[] {
  const variants = shortcut.split(" / ").map((part) => part.trim());
  const label = variants.length > 1 ? (mac ? variants[0]! : variants[variants.length - 1]!) : variants[0]!;
  const keys: string[] = [];
  const push = (token: string) => {
    if (!token) return;
    const lower = token.toLowerCase();
    if (lower === "cmd/ctrl" || lower === "ctrl/cmd") keys.push(mac ? "⌘" : "Ctrl");
    else if (lower === "cmd" || lower === "meta") keys.push(mac ? "⌘" : "Ctrl");
    else if (lower === "shift") keys.push(mac ? "⇧" : "Shift");
    else if (lower === "alt" || lower === "option") keys.push(mac ? "⌥" : "Alt");
    else keys.push(token);
  };
  for (const part of label.split("+")) {
    if (part.length > 1 && [...part].every((char) => MODIFIER_GLYPHS.has(char) || /[A-Za-z0-9]/.test(char))) {
      // Glyph runs like "⌘⇧S" become one key per glyph, ordinary words stay whole ("Delete").
      const glyphs = [...part];
      if (glyphs.some((char) => MODIFIER_GLYPHS.has(char))) {
        let rest = "";
        for (const char of glyphs) {
          if (MODIFIER_GLYPHS.has(char)) {
            push(rest);
            rest = "";
            keys.push(char);
          } else rest += char;
        }
        push(rest);
        continue;
      }
    }
    push(part);
  }
  return keys;
}

/** One keycap per key, in the single key style shared by menus, the command palette and Help. */
export function Keycaps({ shortcut, className = "" }: { shortcut: string; className?: string }) {
  return (
    <span className={`keycaps ${className}`.trim()} aria-hidden="true">
      {shortcutKeys(shortcut).map((key, index) => (
        <kbd key={`${key}-${index}`}>{key}</kbd>
      ))}
    </span>
  );
}
