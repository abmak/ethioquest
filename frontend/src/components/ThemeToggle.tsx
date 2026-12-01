import { Moon, Sun } from "lucide-react";
import { useTheme } from "../store/theme";
import { useI18n } from "../store/i18n";
import { tt } from "../lib/i18n";

/** Light/dark switch for the header. */
export function ThemeToggle() {
  // Subscribing keeps the label localised when the language changes.
  useI18n((s) => s.lang);
  const theme = useTheme((s) => s.theme);
  const toggle = useTheme((s) => s.toggle);
  const dark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggle}
      className="icon-tile h-8 w-8 sm:h-9 sm:w-9"
      aria-label={dark ? tt("Switch to light mode") : tt("Switch to dark mode")}
      title={dark ? tt("Switch to light mode") : tt("Switch to dark mode")}
      aria-pressed={dark}
    >
      {dark ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
    </button>
  );
}
