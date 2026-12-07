import { useEffect, useState } from "react";

import { IconMoon, IconSun } from "./icons";
import { applyTheme, getStoredTheme, setStoredTheme, type ThemePreference } from "./theme";

export function useTheme() {
  const [theme, setTheme] = useState<ThemePreference>(() => getStoredTheme());

  useEffect(() => {
    applyTheme(theme);
    setStoredTheme(theme);
  }, [theme]);

  const nextTheme: ThemePreference = theme === "light" ? "dark" : "light";
  return { theme, nextTheme, toggleTheme: () => setTheme(nextTheme) };
}

export function ThemeControl({ theme, nextTheme, toggleTheme }: ReturnType<typeof useTheme>) {
  // The icon shows what a click switches to: a moon in light mode, a sun in dark mode.
  const Icon = theme === "light" ? IconMoon : IconSun;

  return (
    <div className="theme-control">
      <button
        type="button"
        className="icon-button"
        onClick={toggleTheme}
        title={`Switch to ${nextTheme} theme`}
        aria-label="Theme"
        aria-pressed={theme === "dark"}
      >
        <Icon />
      </button>
    </div>
  );
}
