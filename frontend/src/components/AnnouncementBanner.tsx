import { useEffect, useState } from "react";
import { Megaphone, Wrench, X } from "lucide-react";
import { api } from "../lib/api";
import { timeAgo } from "../lib/utils";
import type { AnnouncementFeed } from "../types";

/**
 * Staff announcements and the service message, shown above the page. An
 * announcement disappears for this account only when it is dismissed.
 */
export function AnnouncementBanner() {
  const [maintenance, setMaintenance] = useState("");
  const [announcements, setAnnouncements] = useState<AnnouncementFeed["announcements"]>([]);
  const [hiddenMaintenance, setHiddenMaintenance] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get<AnnouncementFeed>("/api/announcements")
      .then((res) => {
        if (!active) return;
        setMaintenance(res.data.maintenanceMessage);
        setAnnouncements(res.data.announcements.filter((item) => !item.read));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const dismiss = (id: string) => {
    setAnnouncements((list) => list.filter((item) => item.id !== id));
    void api.post(`/api/announcements/${id}/read`).catch(() => undefined);
  };

  if (announcements.length === 0 && (!maintenance || hiddenMaintenance)) return null;

  return (
    <div className="mb-4 flex flex-col gap-2">
      {maintenance && !hiddenMaintenance && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          <Wrench className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 font-medium">{maintenance}</p>
          <button
            type="button"
            onClick={() => setHiddenMaintenance(true)}
            className="shrink-0 rounded-lg p-1 hover:bg-amber-100 dark:hover:bg-amber-400/10"
            aria-label="Hide the service message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {announcements.map((item) => (
        <div
          key={item.id}
          className="flex items-start gap-3 rounded-2xl border border-leaf-200 bg-leaf-50/80 px-4 py-3 text-sm dark:border-leaf-400/25 dark:bg-leaf-400/5"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-leaf-100 text-leaf-700 dark:bg-leaf-400/15 dark:text-leaf-300">
            <Megaphone className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink">{item.title}</p>
            <p className="mt-0.5 whitespace-pre-line text-muted">{item.body}</p>
            <p className="mt-1 text-[11px] font-medium text-muted">
              {`Community team · ${timeAgo(item.createdAt)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-leaf-700 hover:bg-leaf-100 dark:text-leaf-300 dark:hover:bg-leaf-400/10"
            aria-label="Dismiss this announcement"
          >
            Got it
          </button>
        </div>
      ))}
    </div>
  );
}
