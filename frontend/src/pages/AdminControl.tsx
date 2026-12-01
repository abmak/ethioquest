import { useEffect, useState, type FormEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ListChecks,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Button, Card, EmptyState, Modal, PageLoader } from "../components/ui";
import { api, apiError } from "../lib/api";
import { cn, formatDate, formatEtb, initials, timeAgo } from "../lib/utils";
import type {
  AdminComment,
  AdminMemberDetail,
  AdminQuestion,
  AdminQuestionsResponse,
  AdminStory,
  AdminStoriesResponse,
  QuestionType,
} from "../types";

const INPUT =
  "min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-line bg-raised/50 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-sm font-bold text-ink">{value}</p>
    </div>
  );
}

function SectionTitle({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div>
      <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
        <Icon className="h-4 w-4 text-leaf-600" aria-hidden /> {title}
      </h4>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One member: profile, password, activity and removal
// ---------------------------------------------------------------------------

export function MemberModal({
  memberId,
  onClose,
  onChanged,
}: {
  memberId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<AdminMemberDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [profile, setProfile] = useState({ displayName: "", username: "", email: "", region: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [password, setPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .get<AdminMemberDetail>(`/api/admin/users/${memberId}`)
      .then((res) => {
        if (cancelled) return;
        setDetail(res.data);
        setProfile({
          displayName: res.data.user.displayName,
          username: res.data.user.username,
          email: res.data.user.email,
          region: res.data.user.region ?? "",
        });
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setSavingProfile(true);
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/api/admin/users/${memberId}`, {
        displayName: profile.displayName,
        username: profile.username,
        email: profile.email,
        region: profile.region || null,
      });
      setNotice("Profile saved.");
      onChanged();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    setSavingPassword(true);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/api/admin/users/${memberId}/password`, { password });
      setPassword("");
      setNotice("Password replaced. The member was signed out everywhere.");
      onChanged();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSavingPassword(false);
    }
  };

  const removeAccount = async () => {
    setDeleting(true);
    setError(null);
    try {
      await api.delete(`/api/admin/users/${memberId}`);
      onChanged();
      onClose();
    } catch (err) {
      setError(apiError(err));
      setDeleting(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={detail ? `Manage ${detail.user.displayName}` : "Manage member"}>
      {error && (
        <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </p>
      )}
      {notice && (
        <p className="mb-3 rounded-xl bg-leaf-50 px-3 py-2 text-sm font-medium text-leaf-800 dark:bg-leaf-500/10 dark:text-leaf-200">
          {notice}
        </p>
      )}

      {!detail && !error && <PageLoader />}

      {detail && (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-leaf-500 to-leaf-600 text-base font-bold text-white">
              {initials(detail.user.displayName)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink">
                {detail.user.displayName}
                {detail.user.banned && (
                  <span className="ml-2 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">Suspended</span>
                )}
              </p>
              <p className="truncate text-xs text-muted">
                @{detail.user.username} · {detail.user.email} · {detail.user.role}
              </p>
              <p className="text-[11px] text-muted">
                {`Joined ${formatDate(detail.user.createdAt)}${
                  detail.stats.lastPlayAt ? ` · last play ${timeAgo(detail.stats.lastPlayAt)}` : " · no plays yet"
                }`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="Completed plays" value={detail.stats.completedPlays} />
            <Stat label="Best score" value={detail.stats.bestScore} />
            <Stat label="Total points" value={detail.stats.totalPoints} />
            <Stat label="Paid retries" value={detail.stats.paidRetries} />
            <Stat label="Paid to date" value={formatEtb(detail.stats.paidEtb)} />
            <Stat label="Stories" value={detail.user.stories} />
            <Stat label="Followers" value={detail.user.followers} />
            <Stat label="Following" value={detail.user.following} />
            <Stat label="Messages sent" value={detail.user.messagesSent} />
          </div>

          <form onSubmit={(event) => void saveProfile(event)} className="flex flex-col gap-3 rounded-2xl border border-line p-4">
            <SectionTitle icon={Pencil} title="Profile" hint="Corrects typos and fixes an address the member can no longer access." />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Display name
                <input
                  required
                  value={profile.displayName}
                  onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                  className={INPUT}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Username
                <input
                  required
                  value={profile.username}
                  onChange={(e) => setProfile({ ...profile, username: e.target.value })}
                  className={INPUT}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Email
                <input
                  required
                  type="email"
                  value={profile.email}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  className={INPUT}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Region
                <input
                  value={profile.region}
                  onChange={(e) => setProfile({ ...profile, region: e.target.value })}
                  className={INPUT}
                  placeholder="Optional"
                />
              </label>
            </div>
            <Button type="submit" loading={savingProfile} className="self-start">
              Save profile
            </Button>
          </form>

          <form onSubmit={(event) => void savePassword(event)} className="flex flex-col gap-3 rounded-2xl border border-line p-4">
            <SectionTitle
              icon={KeyRound}
              title="Reset password"
              hint="Give the member this temporary password, then ask them to change it."
            />
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="flex flex-1 flex-col gap-1 text-xs font-semibold text-muted">
                New password
                <input
                  required
                  type="text"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={INPUT}
                  placeholder="At least 8 characters"
                />
              </label>
              <Button type="submit" variant="secondary" loading={savingPassword}>
                Set password
              </Button>
            </div>
          </form>

          <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
            <SectionTitle icon={ListChecks} title="Recent activity" hint="Latest plays, payments and stories." />
            {detail.attempts.length === 0 && detail.payments.length === 0 && detail.stories.length === 0 ? (
              <p className="text-sm text-muted">No activity recorded yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line text-sm">
                {detail.attempts.slice(0, 5).map((attempt) => (
                  <li key={attempt.id} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      Play on {attempt.day}
                      {attempt.paid ? " · paid retry" : " · free"}
                    </span>
                    <span className="shrink-0 text-xs text-muted">
                      {attempt.correctCount}/{attempt.totalQuestions} · {attempt.score} pts
                    </span>
                  </li>
                ))}
                {detail.payments.slice(0, 3).map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      {formatEtb(payment.amountEtb)} retry · {payment.method.replace("_", " ")}
                    </span>
                    <span className="shrink-0 text-xs text-muted">
                      {payment.status} · {timeAgo(payment.createdAt)}
                    </span>
                  </li>
                ))}
                {detail.stories.slice(0, 3).map((story) => (
                  <li key={story.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0 truncate">{story.title}</span>
                    <span className="shrink-0 text-xs text-muted">
                      {story.deletedAt ? "Hidden" : `${story.likeCount} likes`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50/60 p-4 dark:border-rose-500/30 dark:bg-rose-500/5">
            <SectionTitle icon={Trash2} title="Delete account" hint="Removes the member with their plays, payments, stories and chats." />
            {confirmDelete ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" loading={deleting} onClick={() => void removeAccount()}>
                  Yes, delete {detail.user.username}
                </Button>
                <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                  Keep account
                </Button>
              </div>
            ) : (
              <Button variant="danger" className="self-start" onClick={() => setConfirmDelete(true)}>
                Delete account
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Moderation: stories and comments
// ---------------------------------------------------------------------------

export function ContentPanel() {
  const [mode, setMode] = useState<"stories" | "comments">("stories");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "visible" | "hidden">("all");
  const [stories, setStories] = useState<AdminStory[] | null>(null);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [comments, setComments] = useState<AdminComment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (mode !== "stories") return;
    let cancelled = false;
    setError(null);
    api
      .get<AdminStoriesResponse>("/api/admin/stories", { params: { status, ...(search ? { q: search } : {}) } })
      .then((res) => {
        if (cancelled) return;
        setStories(res.data.stories);
        setHiddenCount(res.data.hiddenCount);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [mode, search, status]);

  useEffect(() => {
    if (mode !== "comments") return;
    let cancelled = false;
    setError(null);
    setComments(null);
    api
      .get<{ comments: AdminComment[] }>("/api/admin/comments", { params: search ? { q: search } : {} })
      .then((res) => {
        if (!cancelled) setComments(res.data.comments);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [mode, search]);

  const toggleStory = async (story: AdminStory) => {
    setBusyId(story.id);
    setError(null);
    try {
      const hidden = !story.deletedAt;
      await api.patch(`/api/admin/stories/${story.id}/visibility`, { hidden });
      setStories((list) =>
        list?.map((row) => (row.id === story.id ? { ...row, deletedAt: hidden ? new Date().toISOString() : null } : row)) ?? list,
      );
      setHiddenCount((count) => Math.max(0, count + (hidden ? 1 : -1)));
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const toggleComment = async (comment: AdminComment) => {
    setBusyId(comment.id);
    setError(null);
    try {
      const hidden = !comment.deletedAt;
      await api.patch(`/api/admin/comments/${comment.id}/visibility`, { hidden });
      setComments((list) =>
        list?.map((row) => (row.id === comment.id ? { ...row, deletedAt: hidden ? new Date().toISOString() : null } : row)) ?? list,
      );
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 text-leaf-600" aria-hidden /> Moderation
          </h3>
          <p className="text-xs text-muted">Hide a story or comment from the community, and put it back later.</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-subtle p-1" role="tablist" aria-label="Content type">
          {([
            { value: "stories", label: "Stories" },
            { value: "comments", label: "Comments" },
          ] as const).map((entry) => (
            <button
              key={entry.value}
              type="button"
              role="tab"
              aria-selected={mode === entry.value}
              onClick={() => setMode(entry.value)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-semibold transition",
                mode === entry.value ? "bg-surface text-leaf-700 shadow-sm" : "text-muted hover:text-ink",
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative block flex-1">
          <span className="sr-only">Search {mode}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={mode === "stories" ? "Search stories, places or authors" : "Search comments, authors or stories"}
            className={cn(INPUT, "pl-9")}
          />
        </label>
        {mode === "stories" && (
          <div className="flex gap-1 rounded-xl bg-subtle p-1">
            {([
              { value: "all", label: `All` },
              { value: "visible", label: "Live" },
              { value: "hidden", label: `Hidden${hiddenCount ? ` ${hiddenCount}` : ""}` },
            ] as const).map((entry) => (
              <button
                key={entry.value}
                type="button"
                aria-pressed={status === entry.value}
                onClick={() => setStatus(entry.value)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  status === entry.value ? "bg-surface text-leaf-700 shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {entry.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      )}

      {mode === "stories" && (
        <>
          {!stories && !error && <PageLoader />}
          {stories && stories.length === 0 && (
            <EmptyState icon={ShieldAlert} title="No stories match" description="Try a different search or filter." />
          )}
          {stories && stories.length > 0 && (
            <ul className="flex flex-col divide-y divide-line">
              {stories.map((story) => (
                <li key={story.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    {story.photo ? (
                      <img src={story.photo} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-subtle text-xs font-bold text-muted">
                        {initials(story.author.displayName)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                        {story.title}
                        {story.deletedAt && (
                          <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">Hidden</span>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {story.author.displayName} · {story.destinationName}, {story.region} · {timeAgo(story.createdAt)}
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs text-muted">{story.excerpt}</p>
                    </div>
                  </div>
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:shrink-0">
                    <span className="text-[11px] text-muted">
                      {`${story.likeCount} likes · ${story.commentCount} comments`}
                    </span>
                    <Button
                      variant={story.deletedAt ? "secondary" : "danger"}
                      className="min-h-9 px-3 text-xs"
                      loading={busyId === story.id}
                      onClick={() => void toggleStory(story)}
                    >
                      {story.deletedAt ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Restore
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden /> Hide
                        </>
                      )}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {mode === "comments" && (
        <>
          {!comments && !error && <PageLoader />}
          {comments && comments.length === 0 && (
            <EmptyState icon={ShieldAlert} title="No comments match" description="Try a different search." />
          )}
          {comments && comments.length > 0 && (
            <ul className="flex flex-col divide-y divide-line">
              {comments.map((comment) => (
                <li key={comment.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className={cn("text-sm text-ink", comment.deletedAt && "text-muted line-through")}>{comment.body}</p>
                    <p className="truncate text-xs text-muted">
                      {`${comment.author.displayName} on “${comment.post.title}” · ${timeAgo(comment.createdAt)}${
                        comment.deletedAt ? " · hidden" : ""
                      }`}
                    </p>
                  </div>
                  <Button
                    variant={comment.deletedAt ? "secondary" : "danger"}
                    className="min-h-9 shrink-0 px-3 text-xs"
                    loading={busyId === comment.id}
                    onClick={() => void toggleComment(comment)}
                  >
                    {comment.deletedAt ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Restore
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden /> Hide
                      </>
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Quiz question pool
// ---------------------------------------------------------------------------

const QUESTION_TYPES: { value: "" | QuestionType; label: string }[] = [
  { value: "", label: "Every type" },
  { value: "CHOICE", label: "Choice" },
  { value: "TRUE_FALSE", label: "True / false" },
  { value: "MATCHING", label: "Matching" },
  { value: "IMAGE", label: "Photo" },
];

const TYPE_LABEL: Record<string, string> = {
  CHOICE: "Choice",
  TRUE_FALSE: "True / false",
  MATCHING: "Matching",
  IMAGE: "Photo",
};

const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;

interface QuestionDraft {
  type: "CHOICE" | "TRUE_FALSE";
  prompt: string;
  category: string;
  difficulty: (typeof DIFFICULTIES)[number];
  options: string[];
  correctIndex: number;
  explanation: string;
  region: string;
}

const EMPTY_QUESTION: QuestionDraft = {
  type: "CHOICE",
  prompt: "",
  category: "",
  difficulty: "MEDIUM",
  options: ["", ""],
  correctIndex: 0,
  explanation: "",
  region: "",
};

function QuestionEditor({
  question,
  categories,
  onClose,
  onSaved,
}: {
  question: AdminQuestion | null;
  categories: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const editable = !question || question.type === "CHOICE" || question.type === "TRUE_FALSE";
  const [draft, setDraft] = useState<QuestionDraft>(() =>
    question
      ? {
          type: question.type === "TRUE_FALSE" ? "TRUE_FALSE" : "CHOICE",
          prompt: question.prompt,
          category: question.category,
          difficulty: (DIFFICULTIES as readonly string[]).includes(question.difficulty)
            ? (question.difficulty as QuestionDraft["difficulty"])
            : "MEDIUM",
          options: question.options.length > 0 ? question.options : ["", ""],
          correctIndex: question.correctIndex ?? 0,
          explanation: question.explanation ?? "",
          region: question.region ?? "",
        }
      : EMPTY_QUESTION,
  );
  const [active, setActive] = useState(question?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setOption = (index: number, value: string) =>
    setDraft((current) => ({ ...current, options: current.options.map((option, i) => (i === index ? value : option)) }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (question) {
        await api.patch(`/api/admin/questions/${question.id}`, {
          prompt: draft.prompt,
          category: draft.category,
          difficulty: draft.difficulty,
          active,
          explanation: draft.explanation || null,
          region: draft.region || null,
          ...(editable
            ? {
                options: draft.options.map((option) => option.trim()).filter(Boolean),
                correctIndex: draft.correctIndex,
              }
            : {}),
        });
      } else {
        await api.post("/api/admin/questions", {
          type: draft.type,
          prompt: draft.prompt,
          category: draft.category,
          difficulty: draft.difficulty,
          options: draft.options.map((option) => option.trim()).filter(Boolean),
          correctIndex: draft.correctIndex,
          explanation: draft.explanation || null,
          region: draft.region || null,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={question ? "Edit question" : "New question"}>
      <form onSubmit={(event) => void save(event)} className="flex flex-col gap-3">
        {!editable && (
          <p className="rounded-xl bg-subtle px-3 py-2 text-xs text-muted">
            This matching question keeps its pairs. You can still change its wording, category, difficulty and status.
          </p>
        )}
        {!question && (
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Question type
            <select
              value={draft.type}
              onChange={(e) => {
                const type = e.target.value as QuestionDraft["type"];
                setDraft((current) => ({
                  ...current,
                  type,
                  options: type === "TRUE_FALSE" ? ["True", "False"] : current.options.length >= 2 ? current.options : ["", ""],
                  correctIndex: 0,
                }));
              }}
              className={INPUT}
            >
              <option value="CHOICE">Multiple choice</option>
              <option value="TRUE_FALSE">True / false</option>
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Prompt
          <textarea
            required
            rows={3}
            value={draft.prompt}
            onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
            className={cn(INPUT, "py-2")}
            placeholder="Which emperor built the rock-hewn churches of Lalibela?"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Category
            <input
              required
              list="question-categories"
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              className={INPUT}
              placeholder="History"
            />
            <datalist id="question-categories">
              {categories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Difficulty
            <select
              value={draft.difficulty}
              onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as QuestionDraft["difficulty"] })}
              className={INPUT}
            >
              {DIFFICULTIES.map((level) => (
                <option key={level} value={level}>
                  {level.charAt(0) + level.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </label>
        </div>

        {editable && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs font-semibold text-muted">Answer options · pick the correct one</legend>
            {draft.options.map((option, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correct-option"
                  checked={draft.correctIndex === index}
                  onChange={() => setDraft({ ...draft, correctIndex: index })}
                  aria-label={`Option ${index + 1} is correct`}
                  className="h-4 w-4 accent-emerald-600"
                />
                <input
                  required
                  value={option}
                  onChange={(e) => setOption(index, e.target.value)}
                  className={INPUT}
                  placeholder={`Option ${index + 1}`}
                />
                {draft.options.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((current) => {
                        const options = current.options.filter((_, i) => i !== index);
                        return {
                          ...current,
                          options,
                          correctIndex: Math.min(current.correctIndex, options.length - 1),
                        };
                      })
                    }
                    className="shrink-0 rounded-lg p-2 text-muted transition hover:text-rose-600"
                    aria-label={`Remove option ${index + 1}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            ))}
            {draft.options.length < 6 && (
              <Button
                type="button"
                variant="secondary"
                className="min-h-9 self-start px-3 text-xs"
                onClick={() => setDraft((current) => ({ ...current, options: [...current.options, ""] }))}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden /> Add option
              </Button>
            )}
          </fieldset>
        )}

        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Explanation (shown after the answer)
          <textarea
            rows={2}
            value={draft.explanation}
            onChange={(e) => setDraft({ ...draft, explanation: e.target.value })}
            className={cn(INPUT, "py-2")}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Region (optional)
          <input value={draft.region} onChange={(e) => setDraft({ ...draft, region: e.target.value })} className={INPUT} />
        </label>

        {question && (
          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
            Available in the daily draw
          </label>
        )}

        {error && (
          <p role="alert" className="text-sm text-rose-600">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy} className="w-full">
          {question ? "Save question" : "Add to the pool"}
        </Button>
      </form>
    </Modal>
  );
}

export function QuestionsPanel() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState<"" | QuestionType>("");
  const [active, setActive] = useState<"all" | "true" | "false">("all");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminQuestionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminQuestion | null>(null);
  const [creating, setCreating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .get<AdminQuestionsResponse>("/api/admin/questions", {
        params: {
          page,
          ...(search ? { q: search } : {}),
          ...(type ? { type } : {}),
          ...(category ? { category } : {}),
          ...(active === "all" ? {} : { active }),
        },
      })
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [search, type, category, active, page, reloadKey]);

  const toggleActive = async (question: AdminQuestion) => {
    setError(null);
    try {
      await api.patch(`/api/admin/questions/${question.id}`, { active: !question.active });
      setData((current) =>
        current
          ? {
              ...current,
              questions: current.questions.map((row) =>
                row.id === question.id ? { ...row, active: !question.active } : row,
              ),
            }
          : current,
      );
    } catch (err) {
      setError(apiError(err));
    }
  };

  const refresh = () => setReloadKey((key) => key + 1);

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <ListChecks className="h-4 w-4 text-leaf-600" aria-hidden /> Question pool
          </h3>
          <p className="text-xs text-muted">
            {data
              ? `${data.total.toLocaleString()} match this filter · ${data.summary.active.toLocaleString()} active in the daily draw`
              : "Loading the pool…"}
          </p>
        </div>
        <Button className="min-h-9 px-3 text-xs" onClick={() => setCreating(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden /> New question
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <label className="relative col-span-2 block">
          <span className="sr-only">Search questions</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the prompt, category or key"
            className={cn(INPUT, "pl-9")}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Type
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as "" | QuestionType);
              setPage(1);
            }}
            className={INPUT}
          >
            {QUESTION_TYPES.map((entry) => (
              <option key={entry.value || "all"} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Status
          <select
            value={active}
            onChange={(e) => {
              setActive(e.target.value as "all" | "true" | "false");
              setPage(1);
            }}
            className={INPUT}
          >
            <option value="all">Every status</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-muted lg:col-span-4">
          Category
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className={INPUT}
          >
            <option value="">Every category</option>
            {(data?.categories ?? []).map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      )}

      {!data && !error && <PageLoader />}

      {data && data.questions.length === 0 && (
        <EmptyState icon={ListChecks} title="No questions match" description="Clear a filter or add a question." />
      )}

      {data && data.questions.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {data.questions.map((question) => (
            <li key={question.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{question.prompt}</p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                  <span className="rounded-full bg-subtle px-2 py-0.5 font-semibold">{question.category}</span>
                  <span className="rounded-full bg-subtle px-2 py-0.5 font-semibold">{TYPE_LABEL[question.type] ?? question.type}</span>
                  <span className="rounded-full bg-subtle px-2 py-0.5 font-semibold">{question.difficulty.toLowerCase()}</span>
                  {!question.active && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700">Out of the draw</span>
                  )}
                </p>
                {question.type !== "MATCHING" && question.options.length > 0 && (
                  <p className="mt-1 truncate text-xs text-muted">
                    {`Answer: ${question.options[question.correctIndex ?? 0] ?? "—"}`}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  variant="secondary"
                  className="min-h-9 px-3 text-xs"
                  onClick={() => void toggleActive(question)}
                >
                  {question.active ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden /> Deactivate
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden /> Activate
                    </>
                  )}
                </Button>
                <Button variant="secondary" className="min-h-9 px-3 text-xs" onClick={() => setEditing(question)}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {data && data.pages > 1 && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span>{`Page ${data.page} of ${data.pages}`}</span>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="min-h-9 px-2"
              disabled={data.page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </Button>
            <Button
              variant="secondary"
              className="min-h-9 px-2"
              disabled={data.page >= data.pages}
              onClick={() => setPage((current) => Math.min(data.pages, current + 1))}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </div>
      )}

      {(creating || editing) && (
        <QuestionEditor
          question={editing}
          categories={data?.categories ?? []}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={refresh}
        />
      )}
    </Card>
  );
}
