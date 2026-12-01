import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Compass, MapPin, Trash2 } from "lucide-react";
import { api, apiError } from "../lib/api";
import { tt } from "../lib/i18n";
import { Card, EmptyState, PageLoader } from "./ui";
import { ListSkeleton } from "./Skeletons";
import { Avatar } from "../pages/Social";
import type { BookmarkTargetType, SavedItemsResponse } from "../types";

/** The member's reading list: saved stories and saved place guides. */
export function SavedItems() {
  const [data, setData] = useState<SavedItemsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .get<SavedItemsResponse>("/api/bookmarks")
      .then((res) => setData(res.data))
      .catch((err) => setError(apiError(err)));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (targetType: BookmarkTargetType, targetId: string) => {
    setBusy(`${targetType}:${targetId}`);
    try {
      await api.delete(`/api/bookmarks/${targetType}/${targetId}`);
      setData((current) =>
        current
          ? {
              stories:
                targetType === "STORY" ? current.stories.filter((s) => s.id !== targetId) : current.stories,
              destinations:
                targetType === "DESTINATION"
                  ? current.destinations.filter((d) => d.id !== targetId)
                  : current.destinations,
            }
          : current,
      );
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(null);
    }
  };

  if (!data) return error ? <p role="alert" className="text-sm text-rose-600">{error}</p> : <ListSkeleton count={3} />;

  if (data.stories.length === 0 && data.destinations.length === 0) {
    return (
      <EmptyState
        icon={Bookmark}
        title={tt("Nothing saved yet")}
        description={tt("Tap the bookmark icon on any post and it will wait for you here.")}
        action={
          <Link to="/experiences" className="text-sm font-semibold text-leaf-700 hover:underline dark:text-leaf-300">
            {tt("Browse stories")}
          </Link>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted">{tt("Your bookmarks.")}</p>
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}

      {data.stories.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Saved stories">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Bookmark className="h-4 w-4 text-leaf-600" aria-hidden /> {tt("Saved stories")}
            <span className="text-sm font-medium text-muted">({data.stories.length})</span>
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {data.stories.map((story) => (
              <li key={story.id}>
                <Card className="flex h-full gap-3 p-3">
                  <Link to={`/experiences/${story.id}`} className="shrink-0">
                    {story.photo ? (
                      <img src={story.photo} alt="" loading="lazy" className="h-24 w-24 rounded-xl object-cover" />
                    ) : (
                      <span className="flex h-24 w-24 items-center justify-center rounded-xl bg-gradient-to-br from-leaf-500 via-leaf-400 to-leaf-300">
                        <Bookmark className="h-7 w-7 text-white/85" aria-hidden />
                      </span>
                    )}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      to={`/experiences/${story.id}`}
                      className="line-clamp-2 font-display text-sm font-bold text-ink hover:text-brand-700"
                    >
                      {story.title}
                    </Link>
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-muted">
                      <MapPin className="h-3 w-3" aria-hidden /> {story.destinationName} · {story.region}
                    </p>
                    <p className="flex items-center gap-1.5 text-[11px] text-muted">
                      <Avatar name={story.author.displayName} src={story.author.avatarUrl} size="sm" />
                      {story.author.displayName}
                    </p>
                    <button
                      type="button"
                      onClick={() => void remove("STORY", story.id)}
                      disabled={busy === `STORY:${story.id}`}
                      className="mt-auto flex items-center gap-1 self-start text-[11px] font-bold text-muted transition hover:text-brand-700 disabled:opacity-60"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden /> {tt("Remove")}
                    </button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.destinations.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Saved places">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Compass className="h-4 w-4 text-leaf-600" aria-hidden /> {tt("Saved places")}
            <span className="text-sm font-medium text-muted">({data.destinations.length})</span>
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {data.destinations.map((place) => (
              <li key={place.id}>
                <Card className="flex h-full gap-3 p-3">
                  <Link to={`/travel/${place.slug}`} className="shrink-0">
                    <img src={place.imageUrl} alt="" loading="lazy" className="h-24 w-24 rounded-xl object-cover" />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      to={`/travel/${place.slug}`}
                      className="font-display text-sm font-bold text-ink hover:text-brand-700"
                    >
                      {place.name}
                    </Link>
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-muted">
                      <MapPin className="h-3 w-3" aria-hidden /> {place.region}
                    </p>
                    <p className="line-clamp-2 text-[11px] text-muted">{place.tagline}</p>
                    <button
                      type="button"
                      onClick={() => void remove("DESTINATION", place.id)}
                      disabled={busy === `DESTINATION:${place.id}`}
                      className="mt-auto flex items-center gap-1 self-start text-[11px] font-bold text-muted transition hover:text-brand-700 disabled:opacity-60"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden /> {tt("Remove")}
                    </button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
