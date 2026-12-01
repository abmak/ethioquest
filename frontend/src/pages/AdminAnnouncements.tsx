import { useEffect, useState, type FormEvent } from "react";
import { Megaphone, Send, Trash2, Users } from "lucide-react";
import { Button, Card, EmptyState, PageLoader } from "../components/ui";
import { api, apiError } from "../lib/api";
import { cn, timeAgo } from "../lib/utils";
import type { Announcement, AnnouncementAudience } from "../types";

const FIELD =
  "min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10";

const AUDIENCE_LABEL: Record<AnnouncementAudience, string> = {
  EVERYONE: "Everyone",
  MEMBERS: "Members only",
  STAFF: "Staff only",
  REGION: "One region",
};

/**
 * Compose one message for the community. It appears above every page for the
 * chosen audience until each member dismisses it, so an outage notice or a
 * new prize period reaches people without a direct message.
 */
export function AnnouncementsPanel() {
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    title: "",
    body: "",
    audience: "EVERYONE" as AnnouncementAudience,
    region: "",
  });

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .get<{ announcements: Announcement[] }>("/api/admin/announcements")
      .then((res) => {
        if (!cancelled) setItems(res.data.announcements);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.post("/api/admin/announcements", {
        title: draft.title.trim(),
        body: draft.body.trim(),
        audience: draft.audience,
        region: draft.audience === "REGION" ? draft.region.trim() : null,
      });
      setDraft({ title: "", body: "", audience: "EVERYONE", region: "" });
      setNotice("Announcement published. Members see it on their next page load.");
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(apiError(err, "Could not publish the announcement."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: Announcement) => {
    setBusyId(item.id);
    setError(null);
    try {
      await api.delete(`/api/admin/announcements/${item.id}`);
      setItems((list) => list?.filter((row) => row.id !== item.id) ?? list);
    } catch (err) {
      setError(apiError(err, "Could not delete the announcement."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div>
        <h3 className="flex items-center gap-2 font-semibold">
          <Megaphone className="h-4 w-4 text-leaf-600" aria-hidden /> Community announcements
        </h3>
        <p className="mt-0.5 max-w-2xl text-xs text-muted">
          One message to a group of members. It shows above every page until each person dismisses it. Use it for
          outages, policy changes, prize periods and community moments.
        </p>
      </div>

      <form onSubmit={(event) => void publish(event)} className="flex flex-col gap-3 rounded-xl border border-dashed border-leaf-300 bg-leaf-50/40 p-3 dark:border-leaf-400/30 dark:bg-leaf-400/5">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Title
          <input
            required
            minLength={2}
            maxLength={120}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="e.g. Quiz paused tonight for maintenance"
            className={FIELD}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Message
          <textarea
            required
            minLength={2}
            maxLength={2000}
            rows={3}
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            placeholder="What members need to know."
            className={cn(FIELD, "min-h-20 py-2")}
          />
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Audience
            <select
              value={draft.audience}
              onChange={(e) => setDraft({ ...draft, audience: e.target.value as AnnouncementAudience })}
              className={FIELD}
            >
              {(Object.keys(AUDIENCE_LABEL) as AnnouncementAudience[]).map((key) => (
                <option key={key} value={key}>
                  {AUDIENCE_LABEL[key]}
                </option>
              ))}
            </select>
          </label>
          {draft.audience === "REGION" && (
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Region
              <input
                required
                maxLength={60}
                value={draft.region}
                onChange={(e) => setDraft({ ...draft, region: e.target.value })}
                placeholder="e.g. Amhara"
                className={FIELD}
              />
            </label>
          )}
        </div>
        <Button type="submit" loading={busy} className="self-start">
          <Send className="h-4 w-4" aria-hidden /> Publish announcement
        </Button>
      </form>

      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-leaf-50 px-3 py-2 text-sm font-medium text-leaf-800">
          {notice}
        </p>
      )}

      {!items && !error && <PageLoader label="Loading announcements…" />}

      {items && items.length === 0 && (
        <EmptyState
          icon={Megaphone}
          title="No announcements yet"
          description="A published announcement appears here with how many members have dismissed it."
        />
      )}

      {items && items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-1 rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">{item.title}</p>
                  <p className="mt-0.5 whitespace-pre-line text-xs text-muted">{item.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void remove(item)}
                  disabled={busyId === item.id}
                  className="flex shrink-0 items-center gap-1 text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50"
                  aria-label={`Delete ${item.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
                </button>
              </div>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                <span className="rounded-full bg-raised px-2 py-0.5 font-semibold">
                  {AUDIENCE_LABEL[item.audience] ?? item.audience}
                  {item.region ? ` · ${item.region}` : ""}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3 w-3" aria-hidden /> {item.readCount ?? 0} dismissed
                </span>
                <span>{`${item.createdByName} · ${timeAgo(item.createdAt)}`}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
