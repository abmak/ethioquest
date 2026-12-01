import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  Camera,
  Expand,
  Flag,
  Heart,
  ImagePlus,
  MapPin,
  MessageCircle,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button, Card, EmptyState, Modal, PageLoader, SectionHeading } from "../components/ui";
import { CardGridSkeleton } from "../components/Skeletons";
import { Lightbox } from "../components/Lightbox";
import { Segmented } from "../components/Segmented";
import { SaveButton } from "../components/SaveButton";
import { api, apiError } from "../lib/api";
import { toast } from "../lib/toast";
import { tt } from "../lib/i18n";
import { cn, timeAgo } from "../lib/utils";
import { useAuth } from "../store/auth";
import { Avatar, FollowButton } from "./Social";
import type { ExperienceComment, ExperienceDetail, ExperiencePost, UploadedPhoto, ReportReason } from "../types";

const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: "SPAM", label: "Spam or advertising" },
  { value: "HARASSMENT", label: "Harassment or hate" },
  { value: "MISINFORMATION", label: "False information" },
  { value: "INAPPROPRIATE", label: "Inappropriate content" },
  { value: "OTHER", label: "Something else" },
];

const FIELD =
  "w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10";

function AuthorRow({ author, time }: { author: ExperiencePost["author"]; time: string }) {
  const { user } = useAuth();
  return (
    <div className="flex items-center gap-2.5">
      <Link to={`/u/${author.username}`} className="shrink-0">
        <Avatar name={author.displayName} src={author.avatarUrl} size="sm" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link to={`/u/${author.username}`} className="block truncate text-sm font-bold text-ink hover:text-brand-700">
          {author.displayName}
        </Link>
        <p className="truncate text-xs text-muted">@{author.username} · {time}</p>
      </div>
      {user?.id !== author.id && (
        <FollowButton memberId={author.id} initial={Boolean(author.followedByMe)} compact />
      )}
    </div>
  );
}

function PostCard({ post }: { post: ExperiencePost }) {
  const image = post.imageUrls[0];
  const [photo, setPhoto] = useState<number | null>(null);
  return (
    <Card className="card-interactive group flex h-full flex-col overflow-hidden p-0">
      <div className="p-4 pb-3">
        <AuthorRow author={post.author} time={timeAgo(post.createdAt)} />
      </div>

      <div className="relative">
        {image ? (
          // The photo opens the viewer; the headline below opens the story.
          <button
            type="button"
            onClick={() => setPhoto(0)}
            className="relative block w-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label={`View ${post.imageUrls.length} photo${post.imageUrls.length === 1 ? "" : "s"} from ${post.title}`}
          >
            <img src={image} alt="" loading="lazy" className="img-zoom aspect-[16/10] w-full object-cover" />
            <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[11px] font-bold text-white opacity-0 backdrop-blur transition group-hover:opacity-100">
              <Expand className="h-3 w-3" aria-hidden /> View
            </span>
            {post.imageUrls.length > 1 && (
              <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[11px] font-bold text-white backdrop-blur">
                <Camera className="h-3 w-3" aria-hidden /> {post.imageUrls.length}
              </span>
            )}
          </button>
        ) : (
          <div className="flex aspect-[16/10] w-full items-center justify-center bg-gradient-to-br from-leaf-500 via-leaf-400 to-leaf-300">
            <Sparkles className="h-10 w-10 text-white/85" aria-hidden />
          </div>
        )}
      </div>

      <Link
        to={`/experiences/${post.id}`}
        className="flex flex-col gap-2 p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="flex items-center gap-1 rounded-full bg-leaf-50 px-2 py-1 text-leaf-800 dark:bg-leaf-500/10 dark:text-leaf-200">
              <MapPin className="h-3 w-3" aria-hidden /> {post.destinationName}
            </span>
            <span className="rounded-full bg-raised px-2 py-1 text-muted">{post.region}</span>
            {post.rating && (
              <span className="flex items-center gap-1 rounded-full bg-leaf-50 px-2 py-1 text-leaf-800 dark:bg-leaf-500/10 dark:text-leaf-200">
                <Star className="h-3 w-3 fill-current" aria-hidden /> {post.rating}/5
              </span>
            )}
          </div>
          <h3 className="font-display text-lg font-bold leading-snug text-ink">{post.title}</h3>
          <p className="line-clamp-3 text-sm text-muted">{post.body}</p>
        </div>
      </Link>

      <Lightbox
        images={post.imageUrls}
        index={photo}
        onIndex={setPhoto}
        onClose={() => setPhoto(null)}
        alt={post.title}
      />

      <div className="mt-auto flex items-center gap-4 border-t border-line px-4 py-3 text-sm text-muted">
        <span className="flex items-center gap-1.5">
          <Heart className={post.likedByMe ? "h-4 w-4 fill-rose-500 text-rose-500" : "h-4 w-4"} aria-hidden />
          {post.likeCount}
        </span>
        <span className="flex items-center gap-1.5">
          <MessageCircle className="h-4 w-4" aria-hidden />
          {post.commentCount}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <SaveButton targetType="STORY" targetId={post.id} initial={post.savedByMe} />
          <Link
            to={`/messages/${post.author.id}`}
            className="flex items-center gap-1.5 text-xs font-bold text-leaf-700 hover:underline dark:text-leaf-300"
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
            Message
          </Link>
        </span>
      </div>
    </Card>
  );
}

/** The newest trip, blown up above the grid so the feed opens on a person. */
function SpotlightCard({ post }: { post: ExperiencePost }) {
  const [photo, setPhoto] = useState<number | null>(null);
  const image = post.imageUrls[0];

  return (
    <Card className="group overflow-hidden border-brand-200/70 p-0 dark:border-brand-400/20">
      <Lightbox
        images={post.imageUrls}
        index={photo}
        onIndex={setPhoto}
        onClose={() => setPhoto(null)}
        alt={post.title}
      />
      <div className="grid sm:grid-cols-[1.1fr_1fr]">
        <div className="relative min-h-[13rem] overflow-hidden bg-gradient-to-br from-leaf-600 via-leaf-500 to-brand-700">
          {image ? (
            <button
              type="button"
              onClick={() => setPhoto(0)}
              className="absolute inset-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
              aria-label={`View photos from ${post.title}`}
            >
              <img src={image} alt="" className="img-zoom h-full w-full object-cover" loading="lazy" />
            </button>
          ) : (
            <Sparkles className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 text-white/80" aria-hidden />
          )}
          <span className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-brand-800 shadow-sm">
            <Sparkles className="h-3 w-3" aria-hidden /> Featured trip
          </span>
        </div>

        <div className="flex flex-col gap-3 p-5">
          <AuthorRow author={post.author} time={timeAgo(post.createdAt)} />
          <Link
            to={`/experiences/${post.id}`}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <h2 className="font-display text-xl font-bold leading-snug text-ink hover:text-brand-800 dark:hover:text-brand-200">
              {post.title}
            </h2>
          </Link>
          <p className="line-clamp-3 text-sm leading-relaxed text-muted">{post.body}</p>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
              <MapPin className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden /> {post.destinationName}
            </span>
            <Link
              to={`/experiences/${post.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 hover:underline dark:text-brand-300"
            >
              Read the story <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </div>
    </Card>
  );
}

/** The three ways into the story feed, in the order the tabs show them. */
const FEEDS = [
  { value: "foryou", label: "For you" },
  { value: "following", label: "Following" },
  { value: "latest", label: "Discover" },
] as const;
type FeedValue = (typeof FEEDS)[number]["value"];

export function ExperiencesPage() {
  const { user } = useAuth();
  const [feed, setFeed] = useState<FeedValue>("foryou");
  const [posts, setPosts] = useState<ExperiencePost[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The first real photograph in the feed becomes the hero backdrop.
  const heroPhoto = posts?.find((post) => post.imageUrls.length > 0)?.imageUrls[0];

  useEffect(() => {
    let cancelled = false;
    setPosts(null);
    setNextCursor(null);
    setError(null);
    api
      .get<{ posts: ExperiencePost[]; nextCursor: string | null }>("/api/experiences", { params: { feed } })
      .then((res) => {
        if (cancelled) return;
        setPosts(res.data.posts);
        setNextCursor(res.data.nextCursor);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [feed]);

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await api.get<{ posts: ExperiencePost[]; nextCursor: string | null }>("/api/experiences", {
        params: { cursor: nextCursor, feed },
      });
      setPosts((current) => [...(current ?? []), ...res.data.posts]);
      setNextCursor(res.data.nextCursor);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="hero-mesh relative overflow-hidden rounded-3xl p-6 text-white shadow-lift sm:p-8">
        {heroPhoto && (
          <>
            <img src={heroPhoto} alt="" className="hero-photo" aria-hidden loading="lazy" />
            <div className="hero-photo-veil" aria-hidden />
          </>
        )}
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="kicker text-white/80">Share my experience</p>
            <h1 className="mt-1 font-display text-2xl font-extrabold sm:text-4xl">Stories from the road</h1>
            <p className="mt-2 max-w-xl text-sm text-white/85 sm:text-base">
              Real trips from real travellers — with photos, ratings and the details that make a place worth the
              journey.
            </p>
          </div>
          {user && (
            <Link to="/experiences/new">
              <Button variant="secondary" className="bg-white text-brand-800 shadow-lg hover:bg-leaf-50 hover:text-brand-900">
                <Camera className="h-4 w-4" aria-hidden />
                Share a trip
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Feed switcher: for-you is the default, but any member can fall back to
          the people they follow or the whole hub at any time. */}
      <Segmented
        items={FEEDS.map((tab) => ({ value: tab.value, label: tt(tab.label) }))}
        value={feed}
        onChange={setFeed}
        ariaLabel="Story feed"
      />

      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      {!posts && !error && <CardGridSkeleton count={4} columns="sm:grid-cols-2" />}

      {posts && posts.length === 0 && feed === "following" && (
        <EmptyState
          icon={Users}
          title={tt("Nothing from the people you follow yet")}
          description={tt("Follow a few travellers and their stories will show up here.")}
          action={
            <Link to="/people">
              <Button variant="secondary">{tt("Find people")}</Button>
            </Link>
          }
        />
      )}
      {posts && posts.length === 0 && feed === "foryou" && (
        <EmptyState
          icon={Sparkles}
          title={tt("Your feed is still quiet")}
          description={tt("Follow travellers or add your region in your account so we can choose stories for you.")}
          action={
            <Link to="/account">
              <Button variant="secondary">{tt("Add your region")}</Button>
            </Link>
          }
        />
      )}
      {posts && posts.length === 0 && feed === "latest" && (
        <EmptyState icon={Sparkles} title="No experiences yet" description="Be the first to share a trip with photos." />
      )}

      {posts && posts.length > 0 && (
        <>
          {feed !== "following" && posts.length > 1 && <SpotlightCard post={posts[0]} />}
          <ul className="grid gap-5 sm:grid-cols-2">
            {posts.map((post) => (
              <li key={post.id}>
                <PostCard post={post} />
              </li>
            ))}
          </ul>
          {nextCursor && (
            <div className="flex justify-center">
              <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
                Load more stories
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Photo picker that uploads immediately and returns the stored URLs. */
function PhotoPicker({
  photos,
  onChange,
  max = 6,
}: {
  photos: UploadedPhoto[];
  onChange: (photos: UploadedPhoto[]) => void;
  max?: number;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);

  const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    const room = max - photos.length;
    if (room <= 0) {
      setError(`You can attach up to ${max} photos.`);
      return;
    }
    const chosen = files.slice(0, room);
    setPreviews(chosen.map((file) => URL.createObjectURL(file)));
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      for (const file of chosen) form.append("files", file);
      const res = await api.post<{ photos: UploadedPhoto[] }>("/api/media", form);
      onChange([...photos, ...res.data.photos]);
    } catch (err) {
      setError(apiError(err, "That photo could not be uploaded."));
    } finally {
      setBusy(false);
      setPreviews((current) => {
        current.forEach((url) => URL.revokeObjectURL(url));
        return [];
      });
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Photos</span>
      <div className="flex flex-wrap gap-2">
        {photos.map((photo) => (
          <span key={photo.url} className="relative h-20 w-24 overflow-hidden rounded-xl border border-line">
            <img src={photo.thumbnailUrl} alt="" className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(photos.filter((p) => p.url !== photo.url))}
              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white hover:bg-rose-600"
              aria-label="Remove photo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}

        {previews.map((preview) => (
          <span key={preview} className="relative h-20 w-24 overflow-hidden rounded-xl border border-line opacity-70">
            <img src={preview} alt="" className="h-full w-full object-cover" />
            <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-[10px] font-bold text-white">
              Uploading…
            </span>
          </span>
        ))}

        {photos.length < max && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="flex h-20 w-24 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/60 text-[11px] font-bold text-brand-700 transition hover:border-brand-400 hover:bg-brand-50 disabled:opacity-60 dark:border-brand-400/30 dark:bg-brand-500/10 dark:text-brand-200"
          >
            <ImagePlus className="h-5 w-5" aria-hidden />
            {busy ? "Uploading" : "Add photo"}
          </button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => void pick(e)} />
      <p className="text-xs text-muted">Up to {max} photos · JPEG, PNG, WebP, GIF or AVIF.</p>
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function NewExperiencePage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    title: "",
    body: "",
    destinationName: "",
    region: "",
    rating: "",
    travelDate: "",
  });
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ post: ExperiencePost }>("/api/experiences", {
        title: form.title,
        body: form.body,
        destinationName: form.destinationName,
        region: form.region,
        rating: form.rating ? Number(form.rating) : null,
        travelDate: form.travelDate ? new Date(form.travelDate).toISOString() : null,
        imageUrls: photos.map((photo) => photo.url),
      });
      toast.success("Story published");
      navigate(`/experiences/${res.data.post.id}`);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <SectionHeading title="Share your trip" description="Add your photos, tell the story, and help the next traveller." />

      <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card className="flex flex-col gap-4 p-5">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Title
            <input
              required
              minLength={3}
              maxLength={120}
              value={form.title}
              onChange={set("title")}
              placeholder="Three days in the Simien Mountains"
              className={FIELD}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              Place visited
              <input required minLength={2} maxLength={120} value={form.destinationName} onChange={set("destinationName")} className={FIELD} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Region
              <input required minLength={2} maxLength={60} value={form.region} onChange={set("region")} className={FIELD} />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-sm font-medium">
            Your experience
            <textarea
              required
              minLength={20}
              maxLength={5000}
              rows={8}
              value={form.body}
              onChange={set("body")}
              placeholder="What did you see, eat, and wish you had known before you went?"
              className={FIELD}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              Rating
              <select value={form.rating} onChange={set("rating")} className={FIELD}>
                <option value="">No rating</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} star{n > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Travel date
              <input type="date" value={form.travelDate} onChange={set("travelDate")} className={FIELD} />
            </label>
          </div>

          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">{error}</p>}

          <Button type="submit" loading={busy} className="bg-gradient-to-br from-leaf-700 to-leaf-500">
            <Sparkles className="h-4 w-4" aria-hidden />
            Publish experience
          </Button>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3 border-t-4 border-t-brand-600 p-5">
            <PhotoPicker photos={photos} onChange={setPhotos} />
          </Card>

          <Card className="flex flex-col gap-2 border-t-4 border-t-leaf-400 bg-gradient-to-br from-leaf-50 to-leaf-100 p-5 dark:from-leaf-500/10 dark:to-leaf-500/10">
            <p className="flex items-center gap-2 font-display text-sm font-bold text-leaf-900 dark:text-leaf-200">
              <Camera className="h-4 w-4" aria-hidden /> Make it shine
            </p>
            <ul className="flex flex-col gap-1.5 text-xs text-leaf-900/80 dark:text-leaf-100/80">
              <li>· Add 2–4 photos: the view, the food, the way there.</li>
              <li>· Mention the cost and how you travelled.</li>
              <li>· Say who the place suits: families, hikers, photographers.</li>
            </ul>
          </Card>
        </div>
      </form>
    </div>
  );
}

export function ExperienceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [post, setPost] = useState<ExperienceDetail | null>(null);
  const [comments, setComments] = useState<ExperienceComment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ type: "STORY" | "COMMENT"; id: string } | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>("INAPPROPRIATE");
  const [reportDetails, setReportDetails] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [photo, setPhoto] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPost(null);
    setError(null);
    api
      .get<{ post: ExperienceDetail }>(`/api/experiences/${id}`)
      .then((res) => {
        if (cancelled) return;
        setPost(res.data.post);
        setComments(res.data.post.comments);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const toggleLike = async () => {
    if (!post) return;
    setLikeBusy(true);
    try {
      const res = post.likedByMe
        ? await api.delete<{ liked: boolean; likeCount: number }>(`/api/experiences/${post.id}/like`)
        : await api.post<{ liked: boolean; likeCount: number }>(`/api/experiences/${post.id}/like`);
      setPost({ ...post, likedByMe: res.data.liked, likeCount: res.data.likeCount });
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLikeBusy(false);
    }
  };

  const addComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!post || !draft.trim()) return;
    setCommentBusy(true);
    try {
      const res = await api.post<{ comment: ExperienceComment }>(`/api/experiences/${post.id}/comments`, {
        body: draft.trim(),
      });
      setComments((current) => [...current, res.data.comment]);
      setPost({ ...post, commentCount: post.commentCount + 1 });
      setDraft("");
    } catch (err) {
      setError(apiError(err));
    } finally {
      setCommentBusy(false);
    }
  };

  const removeComment = async (commentId: string) => {
    if (!post) return;
    try {
      await api.delete(`/api/experiences/${post.id}/comments/${commentId}`);
      setComments((current) => current.filter((comment) => comment.id !== commentId));
      setPost({ ...post, commentCount: Math.max(0, post.commentCount - 1) });
    } catch (err) {
      setError(apiError(err));
    }
  };

  const submitReport = async (event: FormEvent) => {
    event.preventDefault();
    if (!reportTarget) return;
    setReportBusy(true);
    setReportMsg(null);
    try {
      await api.post("/api/reports", {
        targetType: reportTarget.type,
        targetId: reportTarget.id,
        reason: reportReason,
        details: reportDetails.trim() || null,
      });
      setReportTarget(null);
      setReportDetails("");
      setReportMsg("Thanks — our team will review this.");
    } catch (err) {
      setReportMsg(apiError(err, "Could not send the report."));
    } finally {
      setReportBusy(false);
    }
  };

  if (error && !post) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-sm text-rose-600">{error}</p>
        <Link to="/experiences" className="text-sm font-semibold text-brand-700">Back to experiences</Link>
      </div>
    );
  }
  if (!post) return <PageLoader />;

  const canModerate = user && (user.id === post.author.id || user.role === "ADMIN" || user.role === "MODERATOR");

  return (
    <article className="flex flex-col gap-5">
      <Link to="/experiences" className="text-sm font-semibold text-brand-700 dark:text-brand-300">← All experiences</Link>

      <Lightbox
        images={post.imageUrls}
        index={photo}
        onIndex={setPhoto}
        onClose={() => setPhoto(null)}
        alt={post.title}
      />

      <Card className="group overflow-hidden p-0">
        {post.imageUrls[0] ? (
          <button
            type="button"
            onClick={() => setPhoto(0)}
            className="relative block w-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
            aria-label="Open the photo viewer"
          >
            <img src={post.imageUrls[0]} alt="" className="img-zoom aspect-[16/8] w-full object-cover" />
            <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
              <Expand className="h-3.5 w-3.5" aria-hidden /> {post.imageUrls.length}
            </span>
          </button>
        ) : (
          <div className="flex aspect-[16/8] w-full items-center justify-center bg-gradient-to-br from-leaf-500 via-leaf-400 to-leaf-300">
            <Sparkles className="h-12 w-12 text-white/85" aria-hidden />
          </div>
        )}

        <div className="flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="flex items-center gap-1 rounded-full bg-leaf-50 px-2.5 py-1 text-leaf-800 dark:bg-leaf-500/10 dark:text-leaf-200">
              <MapPin className="h-3 w-3" aria-hidden /> {post.destinationName}
            </span>
            <span className="rounded-full bg-raised px-2.5 py-1 text-muted">{post.region}</span>
            {post.travelDate && (
              <span className="rounded-full bg-raised px-2.5 py-1 text-muted">
                Travelled {new Date(post.travelDate).toLocaleDateString()}
              </span>
            )}
            {post.rating && (
              <span className="flex items-center gap-1 rounded-full bg-leaf-50 px-2.5 py-1 text-leaf-800 dark:bg-leaf-500/10 dark:text-leaf-200">
                <Star className="h-3 w-3 fill-current" aria-hidden /> {post.rating}/5
              </span>
            )}
          </div>

          <h1 className="font-display text-2xl font-extrabold leading-tight text-ink sm:text-4xl">{post.title}</h1>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-raised/60 p-3">
            <AuthorRow author={post.author} time={timeAgo(post.createdAt)} />
            <Link to={`/messages/${post.author.id}`}>
              <Button variant="secondary" className="min-h-9 px-3 text-xs">
                <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                Message
              </Button>
            </Link>
          </div>

          <p className="whitespace-pre-line text-[0.95rem] leading-7 text-ink/90">{post.body}</p>

          {post.imageUrls.length > 1 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {post.imageUrls.slice(1).map((image, index) => (
                <button
                  key={image}
                  type="button"
                  onClick={() => setPhoto(index + 1)}
                  className="group overflow-hidden rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  aria-label={`Open photo ${index + 2}`}
                >
                  <img src={image} alt="" loading="lazy" className="img-zoom aspect-square w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <SaveButton
              targetType="STORY"
              targetId={post.id}
              initial={post.savedByMe}
              label
              className="min-h-10 px-4 text-sm"
            />
            <button
              type="button"
              onClick={() => void toggleLike()}
              disabled={!user || likeBusy}
              aria-pressed={post.likedByMe}
              className={cn(
                "inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-bold transition disabled:opacity-60",
                post.likedByMe
                  ? "bg-gradient-to-r from-leaf-700 to-leaf-600 text-white shadow-md"
                  : "border border-line bg-surface text-ink hover:border-brand-300 hover:text-brand-700",
              )}
            >
              <Heart className={post.likedByMe ? "h-4 w-4 fill-white" : "h-4 w-4"} aria-hidden />
              {post.likeCount} {post.likeCount === 1 ? "like" : "likes"}
            </button>
            <span className="text-sm text-muted">{post.commentCount} comments</span>
            {user && user.id !== post.author.id && (
              <button
                type="button"
                onClick={() => {
                  setReportMsg(null);
                  setReportTarget({ type: "STORY", id: post.id });
                }}
                className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-brand-700"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden /> Report
              </button>
            )}
          </div>
        </div>
      </Card>

      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      {reportMsg && (
        <p role="status" className="rounded-xl bg-leaf-50 px-3 py-2 text-sm font-medium text-leaf-800 dark:bg-leaf-500/10 dark:text-leaf-200">
          {reportMsg}
        </p>
      )}

      <section className="flex flex-col gap-3" aria-label="Comments">
        <h2 className="font-display text-lg font-bold">Comments ({post.commentCount})</h2>

        {user ? (
          <form onSubmit={addComment} className="flex flex-col gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Share your thoughts or ask a question"
              className={FIELD}
            />
            <Button type="submit" loading={commentBusy} disabled={!draft.trim()} className="self-end">
              Comment
            </Button>
          </form>
        ) : (
          <p className="text-sm text-muted">
            <Link to="/login" className="font-semibold text-brand-700">Sign in</Link> to comment.
          </p>
        )}

        <ul className="flex flex-col gap-3">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
              <Avatar name={comment.author.displayName} src={comment.author.avatarUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span className="font-bold text-ink">{comment.author.displayName}</span>
                  <span className="flex items-center gap-2">
                    {timeAgo(comment.createdAt)}
                    {user && user.id !== comment.author.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setReportMsg(null);
                          setReportTarget({ type: "COMMENT", id: comment.id });
                        }}
                        className="text-muted hover:text-brand-700"
                        aria-label="Report comment"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {(user?.id === comment.author.id || canModerate) && (
                      <button
                        type="button"
                        onClick={() => void removeComment(comment.id)}
                        className="text-muted hover:text-brand-700"
                        aria-label="Delete comment"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-ink/90">{comment.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Modal open={Boolean(reportTarget)} onClose={() => setReportTarget(null)} title="Report to the team">
        <form onSubmit={submitReport} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            Reason
            <select
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value as ReportReason)}
              className={FIELD}
            >
              {REPORT_REASONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            What happened? (optional)
            <textarea
              maxLength={500}
              rows={3}
              value={reportDetails}
              onChange={(event) => setReportDetails(event.target.value)}
              placeholder="Add anything that helps the team decide."
              className={FIELD}
            />
          </label>
          <Button type="submit" loading={reportBusy}>
            <Flag className="h-4 w-4" aria-hidden /> Send report
          </Button>
          <p className="text-[11px] text-muted">Only staff see this report, and your name is not shown to the person you report.</p>
        </form>
      </Modal>
    </article>
  );
}
