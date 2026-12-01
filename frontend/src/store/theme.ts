import { create } from "zustand";

export type Theme = "light" | "dark";

const KEY = "ch_theme";

function apply(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

/**
 * The saved choice, otherwise light. The app opens on the light canvas it was
 * designed around; dark is one tap away and then remembered.
 */
function initialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    // Private mode: keep the default.
  }
  return "light";
}

interface ThemeStore {
  theme: Theme;
  set: (theme: Theme) => void;
  toggle: () => void;
}

export const useTheme = create<ThemeStore>((set, get) => ({
  theme: initialTheme(),
  set: (theme) => {
    apply(theme);
    try {
      window.localStorage.setItem(KEY, theme);
    } catch {
      // The visual change still applies for this session.
    }
    set({ theme });
  },
  toggle: () => get().set(get().theme === "dark" ? "light" : "dark"),
}));

// index.html sets this class before paint; this keeps the store in step.
apply(useTheme.getState().theme);
