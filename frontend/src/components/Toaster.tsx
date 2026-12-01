import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { subscribeToasts, type ToastItem } from "../lib/toast";
import { cn } from "../lib/utils";

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
} as const;

const TONES = {
  success: "text-brand-600 dark:text-brand-300",
  error: "text-rose-600 dark:text-rose-300",
  info: "text-leaf-600 dark:text-leaf-300",
} as const;

/** Bottom-right stack of transient confirmations, above the mobile tab bar. */
export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => subscribeToasts(setItems), []);

  if (items.length === 0) return null;

  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-4 bottom-[5.5rem] z-[150] flex flex-col gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[22rem]"
      role="status"
      aria-live="polite"
    >
      {items.map((item) => {
        const Icon = ICONS[item.kind];
        return (
          <div
            key={item.id}
            className="toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border border-line bg-surface p-3 text-sm font-medium text-ink shadow-lift"
          >
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", TONES[item.kind])} aria-hidden />
            <span className="min-w-0 break-words">{item.message}</span>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
