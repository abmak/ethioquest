import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { api } from "../lib/api";
import { cn, timeAgo } from "../lib/utils";
import type { AppNotification } from "../types";

/**
 * Header bell: unread alert count, the latest alerts, and a jump to the page
 * each one is about. Polls while the tab is open, so no page reload is needed.
 */
export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      api
        .get<{ notifications: AppNotification[]; unreadCount: number }>("/api/notifications")
        .then((res) => {
          if (!active) return;
          setItems(res.data.notifications);
          setUnread(res.data.unreadCount);
        })
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 45000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const markAll = async () => {
    setUnread(0);
    setItems((list) => list.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
    await api.post("/api/notifications/read-all").catch(() => undefined);
  };

  const openItem = async (item: AppNotification) => {
    setOpen(false);
    if (!item.readAt) {
      setUnread((count) => Math.max(0, count - 1));
      setItems((list) =>
        list.map((row) => (row.id === item.id ? { ...row, readAt: new Date().toISOString() } : row)),
      );
      await api.post("/api/notifications/read", { ids: [item.id] }).catch(() => undefined);
    }
    if (item.link) navigate(item.link);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="icon-tile relative h-8 w-8 sm:h-9 sm:w-9"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-surface">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="text-sm font-bold text-ink">Notifications</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markAll()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-leaf-700 hover:underline dark:text-leaf-300"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted">Nothing yet. Likes, comments and messages land here.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void openItem(item)}
                    className={cn(
                      "flex w-full flex-col gap-0.5 border-b border-line/60 px-3 py-2.5 text-left transition last:border-b-0 hover:bg-raised",
                      !item.readAt && "bg-leaf-50/60 dark:bg-leaf-400/5",
                    )}
                  >
                    <span className="flex items-start gap-2">
                      {!item.readAt && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-leaf-500" aria-hidden />}
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-ink">{item.title}</span>
                        {item.body && <span className="mt-0.5 block line-clamp-2 text-[11px] text-muted">{item.body}</span>}
                        <span className="mt-0.5 block text-[10px] text-muted">{timeAgo(item.createdAt)}</span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
