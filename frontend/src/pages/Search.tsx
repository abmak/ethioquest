import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Compass, MapPin, Search as SearchIcon, Sparkles, UserRound } from "lucide-react";
import { Avatar } from "./Social";
import { Card, PageLoader, SectionHeading } from "../components/ui";
import { ListSkeleton } from "../components/Skeletons";
import { api, apiError } from "../lib/api";
import { timeAgo } from "../lib/utils";
import type { SearchResults } from "../types";

/** One search box across places, stories and members. */
export function SearchPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setResults(null);
      setBusy(false);
      setError(null);
      return;
    }
    setBusy(true);
    const timer = window.setTimeout(() => {
      api
        .get<SearchResults>("/api/search", { params: { q: term } })
        .then((res) => {
          setResults(res.data);
          setError(null);
        })
        .catch((err) => setError(apiError(err, "Search is unavailable right now.")))
        .finally(() => setBusy(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const empty =
    results &&
    results.destinations.length === 0 &&
    results.stories.length === 0 &&
    results.people.length === 0;

  return (
    <div className="flex flex-col gap-5">
      <SectionHeading
        title="Search"
        description="Find a place to visit, a story from the road, or another traveller."
      />

      <label className="relative block">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search places, stories and people…"
          autoFocus
          className="min-h-12 w-full rounded-2xl border border-line bg-surface pl-10 pr-3 text-base text-ink outline-none transition focus:border-leaf-400 focus:ring-4 focus:ring-leaf-400/10"
        />
      </label>

      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      {busy && <ListSkeleton count={4} />}
      {!busy && !results && query.trim() === "" && (
        <p className="text-sm text-muted">Start typing to search across the community.</p>
      )}
      {empty && <p className="text-sm text-muted">Nothing matched “{results?.query}”. Try another word.</p>}

      {results && results.destinations.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Compass className="h-4 w-4 text-leaf-600" aria-hidden /> Places
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {results.destinations.map((place) => (
              <li key={place.id}>
                <Link to={`/travel/${place.slug}`}>
                  <Card className="card-interactive flex items-center gap-3 p-3">
                    {place.imageUrl && (
                      <img src={place.imageUrl} alt="" loading="lazy" className="h-16 w-20 shrink-0 rounded-xl object-cover" />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-ink">{place.name}</span>
                      <span className="flex items-center gap-1 text-xs text-muted">
                        <MapPin className="h-3 w-3" aria-hidden /> {place.region}
                      </span>
                      <span className="line-clamp-1 text-xs text-muted">{place.tagline}</span>
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {results && results.stories.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Sparkles className="h-4 w-4 text-brand-600" aria-hidden /> Stories
          </h2>
          <ul className="flex flex-col gap-2">
            {results.stories.map((story) => (
              <li key={story.id}>
                <Link to={`/experiences/${story.id}`}>
                  <Card className="card-interactive flex items-center gap-3 p-3">
                    {story.imageUrls[0] ? (
                      <img src={story.imageUrls[0]} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-leaf-500 to-leaf-300">
                        <Sparkles className="h-5 w-5 text-white/90" aria-hidden />
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-ink">{story.title}</span>
                      <span className="block truncate text-xs text-muted">
                        {story.destinationName} · {story.region} · {story.author.displayName}
                      </span>
                      <span className="text-[11px] text-muted">{timeAgo(story.createdAt)}</span>
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {results && results.people.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <UserRound className="h-4 w-4 text-leaf-600" aria-hidden /> People
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {results.people.map((person) => (
              <li key={person.id}>
                <Link to={`/u/${person.username}`}>
                  <Card className="card-interactive flex items-center gap-3 p-3">
                    <Avatar name={person.displayName} src={person.avatarUrl} size="md" />
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-ink">{person.displayName}</span>
                      <span className="block truncate text-xs text-muted">
                        @{person.username}
                        {person.region ? ` · ${person.region}` : ""}
                      </span>
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
