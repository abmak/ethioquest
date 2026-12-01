import { useState } from "react";
import { Bookmark } from "lucide-react";
import { api } from "../lib/api";
import { tt } from "../lib/i18n";
import { toast } from "../lib/toast";
import { cn } from "../lib/utils";
import type { BookmarkTargetType } from "../types";

/**
 * Save or unsave one story or place. The button owns its own state so any
 * screen can drop it in; the server is the source of truth on reload.
 */
export function SaveButton({
  targetType,
  targetId,
  initial = false,
  label = false,
  className,
}: {
  targetType: BookmarkTargetType;
  targetId: string;
  initial?: boolean;
  label?: boolean;
  className?: string;
}) {
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    setBusy(true);
    const next = !saved;
    try {
      if (next) {
        await api.post("/api/bookmarks", { targetType, targetId });
      } else {
        await api.delete(`/api/bookmarks/${targetType}/${targetId}`);
      }
      setSaved(next);
      toast.success(next ? tt("Saved to your list") : tt("Removed from your list"));
    } catch {
      // Keep the old state; the next tap retries.
      toast.error(tt("Could not update your saved items"));
    } finally {
      setBusy(false);
    }
  };

  const title = saved ? tt("Remove bookmark") : tt("Bookmark post");

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={busy}
      aria-pressed={saved}
      aria-label={title}
      title={title}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition disabled:opacity-60",
        saved
          ? "border-leaf-400/70 bg-leaf-50 text-leaf-800 dark:bg-leaf-500/10 dark:text-leaf-200"
          : "border-line bg-surface text-muted hover:border-leaf-400 hover:text-leaf-700 dark:hover:text-leaf-300",
        className,
      )}
    >
      <Bookmark className={cn("h-3.5 w-3.5", saved && "fill-current")} aria-hidden />
      {label && (saved ? tt("Saved") : tt("Save"))}
    </button>
  );
}
