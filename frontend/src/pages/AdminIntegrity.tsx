import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MousePointerClick,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button, Card, EmptyState, PageLoader } from "../components/ui";
import { api, apiError } from "../lib/api";
import { cn, formatDuration, timeAgo } from "../lib/utils";
import type {
  IntegrityEntry,
  IntegrityLevel,
  IntegrityStatus,
  MemberRiskResponse,
  QuizIntegrityResponse,
} from "../types";

const FIELD =
  "min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10";

const LEVEL_STYLE: Record<IntegrityLevel, { label: string; chip: string; bar: string }> = {
  HIGH: {
    label: "High risk",
    chip: "bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
    bar: "from-rose-500 to-rose-600",
  },
  REVIEW: {
    label: "Needs review",
    chip: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
    bar: "from-amber-400 to-amber-500",
  },
  WATCH: {
    label: "Watching",
    chip: "bg-brand-50 text-brand-700 dark:bg-brand-400/15 dark:text-brand-300",
    bar: "from-brand-400 to-brand-600",
  },
  CLEAR: {
    label: "Clear",
    chip: "bg-leaf-100 text-leaf-800 dark:bg-leaf-400/15 dark:text-leaf-300",
    bar: "from-leaf-400 to-leaf-600",
  },
};

const STATUS_STYLE: Record<IntegrityStatus, string> = {
  OPEN: "bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300",
  CLEARED: "bg-leaf-100 text-leaf-800 dark:bg-leaf-400/15 dark:text-leaf-300",
  CONFIRMED: "bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
};

const STATUS_LABEL: Record<IntegrityStatus, string> = {
  OPEN: "Open",
  CLEARED: "Cleared",
  CONFIRMED: "Confirmed",
};

const FLAG_LABEL: Record<string, string> = {
  SUPERHUMAN: "Faster than reading",
  LEFT_APP: "Left the app",
  CHURN: "Changed answer",
};

function seconds(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * The same reports grouped by member. A member who cheats a little every day
 * looks unremarkable play by play; this list shows the pattern across days.
 */
function MemberRiskSection() {
  const [data, setData] = useState<MemberRiskResponse | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<MemberRiskResponse>("/api/admin/integrity/members")
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data || data.members.length === 0) return null;

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/50 dark:border-amber-400/25 dark:bg-amber-400/5">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
      >
        <span className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
          <Users className="h-3.5 w-3.5" aria-hidden />
          {`Members to watch · ${data.members.length} in ${data.days} days`}
        </span>
        <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
          {open ? "Hide list" : "Open list"}
        </span>
      </button>
      {open && (
        <ul className="flex flex-col divide-y divide-amber-200/60 dark:divide-amber-400/20">
          {data.members.map((row) => (
            <li key={row.userId} className="flex flex-col gap-1 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 truncate font-semibold text-ink">
                  {row.user.displayName}{" "}
                  <span className="font-normal text-muted">@{row.user.username}</span>
                  {row.user.banned && (
                    <span className="ml-1.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                      Suspended
                    </span>
                  )}
                </p>
                <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-black tabular-nums text-ink ring-1 ring-amber-200 dark:ring-amber-400/25">
                  {`triage ${row.triage}`}
                </span>
              </div>
              <p className="truncate text-[11px] text-muted">
                {`${row.total} investigated plays · ${row.levels.HIGH} high · ${row.levels.REVIEW} review · ${row.levels.WATCH} watch · worst risk ${row.maxRisk}`}
              </p>
              <p className="truncate text-[11px] text-muted">
                {row.user.email}
                {row.user.region ? ` · ${row.user.region}` : ""}
                {row.lastAt ? ` · last found ${timeAgo(row.lastAt)}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Quiz integrity desk. Each completed play has an investigation report; this
 * panel shows the risk level, the findings behind it and the question-by-
 * question interaction record, and records the decision staff take on it.
 */
export function IntegrityPanel() {
  const [level, setLevel] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [day, setDay] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<QuizIntegrityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .get<QuizIntegrityResponse>("/api/admin/integrity", {
        params: {
          ...(level === "ALL" ? {} : { level }),
          ...(status === "ALL" ? {} : { status }),
          ...(day ? { day } : {}),
          ...(search ? { q: search } : {}),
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
  }, [level, status, day, search, reloadKey]);

  const decide = async (
    entry: IntegrityEntry,
    nextStatus: IntegrityStatus,
    extra: { suspendMember?: boolean; voidAttempt?: boolean } = {},
  ) => {
    setBusyId(entry.attemptId);
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/api/admin/integrity/${entry.attemptId}`, {
        status: nextStatus,
        note: notes[entry.attemptId] ?? entry.note ?? "",
        ...extra,
      });
      setNotice(
        extra.suspendMember
          ? "Member suspended and the decision saved."
          : extra.voidAttempt
            ? "Play voided (0 points) and the decision saved."
            : nextStatus === "CLEARED"
              ? "Play cleared."
              : "Finding confirmed.",
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(apiError(err, "Could not save the decision."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 text-rose-500" aria-hidden /> Quiz security monitoring
          </h3>
          <p className="mt-0.5 max-w-2xl text-xs text-muted">
            Every completed play is investigated for AI-assisted answering: reading-speed outliers, leaving the
            challenge, pasting text, answer churn and jumps against the member's own history. Review a finding and
            decide what to do with the member.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
            Risk level
            <select value={level} onChange={(e) => setLevel(e.target.value)} className={cn(FIELD, "min-h-9 w-auto")}>
              <option value="ALL">All levels</option>
              <option value="HIGH">High risk</option>
              <option value="REVIEW">Needs review</option>
              <option value="WATCH">Watching</option>
              <option value="CLEAR">Clear</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
            Decision
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={cn(FIELD, "min-h-9 w-auto")}>
              <option value="ALL">All</option>
              <option value="OPEN">Open</option>
              <option value="CLEARED">Cleared</option>
              <option value="CONFIRMED">Confirmed</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
            Day (EAT)
            <input
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className={cn(FIELD, "min-h-9 w-auto")}
            />
          </label>
        </div>
      </div>

      <label className="relative block">
        <span className="sr-only">Search members</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, username or email"
          className={cn(FIELD, "pl-9")}
        />
      </label>

      {data && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-gradient-to-br from-rose-500 to-rose-600 p-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Needs attention</p>
            <p className="text-xl font-black tabular-nums">{data.summary.attention.toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-rose-400 to-rose-500 p-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">High risk</p>
            <p className="text-xl font-black tabular-nums">{data.summary.levels.HIGH.toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 p-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Needs review</p>
            <p className="text-xl font-black tabular-nums">{data.summary.levels.REVIEW.toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 p-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Watching</p>
            <p className="text-xl font-black tabular-nums">{data.summary.levels.WATCH.toLocaleString()}</p>
          </div>
        </div>
      )}

      {data && (
        <p className="text-xs text-muted">
          {`${data.summary.total.toLocaleString()} investigated play${data.summary.total === 1 ? "" : "s"}${
            day ? ` on ${day}` : ""
          } · ${data.summary.statuses.OPEN.toLocaleString()} open · ${data.summary.statuses.CLEARED.toLocaleString()} cleared · ${data.summary.statuses.CONFIRMED.toLocaleString()} confirmed`}
        </p>
      )}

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
      {!data && !error && <PageLoader label="Loading integrity investigations…" />}

      {data && data.entries.length === 0 && (
        <EmptyState
          icon={ShieldCheck}
          title="Nothing to investigate"
          description="No completed play matches these filters. Reports appear here as soon as members submit a challenge."
        />
      )}

      <MemberRiskSection />

      {data && data.entries.length > 0 && (
        <ul className="flex flex-col gap-3">
          {data.entries.map((entry) => {
            const style = LEVEL_STYLE[entry.level] ?? LEVEL_STYLE.CLEAR;
            const open = openId === entry.attemptId;
            const busy = busyId === entry.attemptId;
            const signals = entry.signals ?? {};
            return (
              <li
                key={entry.attemptId}
                className={cn(
                  "rounded-2xl border bg-surface",
                  entry.level === "HIGH"
                    ? "border-rose-200 dark:border-rose-400/30"
                    : entry.level === "REVIEW"
                      ? "border-amber-200 dark:border-amber-400/30"
                      : "border-line",
                )}
              >
                <div className="flex flex-col gap-3 p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {entry.user.displayName}{" "}
                        <span className="font-normal text-muted">@{entry.user.username}</span>
                        {entry.user.banned && (
                          <span className="ml-2 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                            Suspended
                          </span>
                        )}
                      </p>
                      <p className="truncate text-[11px] text-muted">
                        {entry.day} · play {entry.playIndex + 1} · {entry.score}/{entry.totalQuestions * 10} points ·{" "}
                        {entry.correctCount}/{entry.totalQuestions} correct · {formatDuration(entry.durationMs)}
                      </p>
                      <p className="truncate text-[11px] text-muted">
                        {entry.user.email}
                        {entry.user.region ? ` · ${entry.user.region}` : ""} · submitted{" "}
                        {entry.completedAt ? timeAgo(entry.completedAt) : "—"}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", style.chip)}>
                        {style.label}
                      </span>
                      <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] font-black tabular-nums text-ink">
                        {`risk ${entry.riskScore}`}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                          STATUS_STYLE[entry.status] ?? STATUS_STYLE.OPEN,
                        )}
                      >
                        {STATUS_LABEL[entry.status] ?? entry.status}
                      </span>
                    </div>
                  </div>

                  <div className="h-1.5 overflow-hidden rounded-full bg-raised">
                    <div
                      className={cn("h-full rounded-full bg-gradient-to-r", style.bar)}
                      style={{ width: `${Math.max(4, Math.min(100, entry.riskScore))}%` }}
                    />
                  </div>

                  {entry.reasons.length === 0 ? (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-leaf-700 dark:text-leaf-300">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> No cheating signals were found in this play.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-1.5">
                      {entry.reasons.map((reason) => (
                        <li key={reason.code} className="flex items-start gap-2 text-xs">
                          <span className="mt-0.5 shrink-0 rounded-full bg-raised px-1.5 py-0.5 text-[10px] font-black tabular-nums text-muted">
                            +{reason.weight}
                          </span>
                          <span className="min-w-0">
                            <span className="font-semibold text-ink">{reason.label}: </span>
                            <span className="text-muted">{reason.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden /> left the challenge{" "}
                      {signals.focusLostCount ?? 0}× ({(Math.round((signals.focusLostMs ?? 0) / 1000)).toLocaleString()}s)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MousePointerClick className="h-3 w-3" aria-hidden /> {" "}
                      {signals.pasteCount ?? 0} paste · {signals.copyCount ?? 0} copy
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenId(open ? null : entry.attemptId)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-leaf-700 hover:bg-leaf-50 dark:text-leaf-300 dark:hover:bg-leaf-400/10"
                      aria-expanded={open}
                    >
                      {open ? "Hide investigation" : "Open investigation"}
                      {open ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="flex flex-col gap-3 border-t border-line bg-raised/40 p-3.5">
                    <p className="flex items-center gap-2 text-xs font-bold text-ink">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden /> Question-by-question interaction
                    </p>
                    <ul className="flex flex-col gap-1.5">
                      {entry.interactions.length === 0 && (
                        <li className="text-xs text-muted">This report has no question-level detail.</li>
                      )}
                      {entry.interactions.map((row, index) => (
                        <li
                          key={`${entry.attemptId}-${row.questionId}`}
                          className="flex flex-col gap-1 rounded-xl bg-surface px-2.5 py-2 text-xs ring-1 ring-line"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="min-w-0 font-semibold text-ink">
                              <span className="text-muted">Q{index + 1}.</span> {row.prompt}
                            </p>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                                row.correct ? "bg-leaf-100 text-leaf-800" : "bg-rose-100 text-rose-700",
                              )}
                            >
                              {row.correct ? "Correct" : "Wrong"}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
                            <span>
                              {`took ${seconds(row.ms)} · needs about ${seconds(row.expectedMs)} to read`}
                            </span>
                            <span>{row.changes} pick{row.changes === 1 ? "" : "s"}</span>
                            {row.hiddenMs > 0 && <span>{seconds(row.hiddenMs)} away from the app</span>}
                            {row.flags.map((flag) => (
                              <span
                                key={flag}
                                className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                              >
                                {FLAG_LABEL[flag] ?? flag}
                              </span>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>

                    <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                      Investigation note
                      <textarea
                        value={notes[entry.attemptId] ?? entry.note ?? ""}
                        onChange={(e) =>
                          setNotes((current) => ({ ...current, [entry.attemptId]: e.target.value }))
                        }
                        rows={2}
                        maxLength={500}
                        placeholder="What did you check, and what did you decide?"
                        className={cn(FIELD, "min-h-16 py-2")}
                      />
                    </label>

                    {entry.reviewedAt && (
                      <p className="text-[11px] text-muted">
                        Last decision by {entry.reviewedBy ?? "staff"} {timeAgo(entry.reviewedAt)}.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        className="min-h-9 px-3 text-xs"
                        loading={busy}
                        disabled={entry.status === "CLEARED"}
                        onClick={() => void decide(entry, "CLEARED")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Clear this play
                      </Button>
                      <Button
                        variant="danger"
                        className="min-h-9 px-3 text-xs"
                        loading={busy}
                        disabled={entry.status === "CONFIRMED"}
                        onClick={() => void decide(entry, "CONFIRMED")}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Confirm cheating
                      </Button>
                    </div>

                    {entry.status === "CONFIRMED" && (
                      <div className="flex flex-wrap gap-2 rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 dark:border-rose-400/30 dark:bg-rose-400/5">
                        <p className="w-full text-[11px] font-semibold text-rose-800 dark:text-rose-300">
                          Actions for this confirmed finding
                        </p>
                        <Button
                          variant="danger"
                          className="min-h-9 px-3 text-xs"
                          loading={busy}
                          disabled={entry.user.banned}
                          onClick={() => void decide(entry, "CONFIRMED", { suspendMember: true })}
                        >
                          <Ban className="h-3.5 w-3.5" aria-hidden />
                          {entry.user.banned ? "Member suspended" : "Suspend member"}
                        </Button>
                        <Button
                          variant="secondary"
                          className="min-h-9 px-3 text-xs"
                          loading={busy}
                          disabled={entry.score === 0}
                          onClick={() => void decide(entry, "CONFIRMED", { voidAttempt: true })}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
                          {entry.score === 0 ? "Play already voided" : "Void play (0 points)"}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
