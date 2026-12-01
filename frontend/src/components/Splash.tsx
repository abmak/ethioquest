import { useEffect, useState } from "react";
import { BrandLockup } from "./Brand";
import { cn } from "../lib/utils";

/** How long the name holds the screen, and how long it takes to dissolve. */
const HOLD_MS = 1500;
const FADE_MS = 500;

/**
 * The first thing anyone sees: the Ethio Quest name alone on the canvas, with
 * the mark inside two slow rings and a rule filling underneath. It lives in the
 * app shell, so client-side navigation never replays it — only an actual open
 * of the service does.
 */
export function Splash() {
  const [phase, setPhase] = useState<"hold" | "leaving" | "done">("hold");

  useEffect(() => {
    // The dashboard should not scroll behind the splash.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const leaving = window.setTimeout(() => setPhase("leaving"), HOLD_MS);
    // Rendering null is not an unmount, so the scroll lock has to be released
    // here: otherwise the dashboard stays frozen behind the faded splash.
    const done = window.setTimeout(() => {
      setPhase("done");
      document.body.style.overflow = previousOverflow;
    }, HOLD_MS + FADE_MS);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(leaving);
      window.clearTimeout(done);
    };
  }, []);

  if (phase === "done") return null;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[120] grid place-items-center overflow-hidden bg-canvas",
        phase === "hold" ? "splash-shell" : "splash-leaving",
      )}
      role="status"
      aria-live="polite"
      aria-label="Ethio Quest"
    >
      <div className="eth-hero-glow pointer-events-none absolute inset-0 opacity-80" aria-hidden />

      <div className="relative flex flex-col items-center gap-7 px-6">
        <div className="relative grid place-items-center">
          <span className="splash-ring h-56 w-56 sm:h-64 sm:w-64" aria-hidden />
          <span className="splash-ring h-72 w-72 sm:h-80 sm:w-80" aria-hidden />
          <span className="splash-glow absolute h-52 w-52 rounded-full" aria-hidden />
          <BrandLockup size="xl" className="relative max-w-[calc(100vw-3rem)]" />
        </div>

        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-brand-700 dark:text-brand-300">
          Learn · Explore · Share
        </p>

        <div className="h-1 w-44 overflow-hidden rounded-full bg-line">
          <div className="splash-bar h-full w-full rounded-full bg-gradient-to-r from-brand-700 via-brand-500 to-leaf-300" />
        </div>
      </div>
    </div>
  );
}
