import { useEffect, useState } from "react";
import { Flag, ShieldCheck, XCircle } from "lucide-react";
import { Button, Card, EmptyState, PageLoader } from "../components/ui";
import { api, apiError } from "../lib/api";
import { cn, timeAgo } from "../lib/utils";
import type { ReportReason, ReportsResponse } from "../types";

const REASON_LABEL: Record<ReportReason, string> = {
  SPAM: "Spam",
  HARASSMENT: "Harassment",
  MISINFORMATION: "Misinformation",
  INAPPROPRIATE: "Inappropriate",
  OTHER: "Other",
};

const TARGET_LABEL = { STORY: "Story", COMMENT: "Comment", MEMBER: "Member" } as const;

const STATUSES = ["OPEN", "RESOLVED", "DISMISSED", "ALL"] as const;
type QueueStatus = (typeof STATUSES)[number];

/**
 * The member report queue. Resolving can also hide the reported story or
 * comment in the same step, which keeps moderation to one decision.
 */
export function ReportsPanel() {
  const [status, setStatus] = useState<QueueStatus>("OPEN");
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    api
      .get<ReportsResponse>("/api/admin/reports", { params: { status } })
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err, "Could not load reports."));
      });
    return () => {
      cancelled = true;
    };
  }, [status, reloadKey]);

  const decide = async (id: string, body: { status: "RESOLVED" | "DISMISSED"; hideContent?: boolean }) => {
    setBusyId(id);
    setError(null);
    try {
      await api.patch(`/api/admin/reports/${id}`, body);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(apiError(err, "Could not update the report."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <Flag className="h-4 w-4 text-rose-500" aria-hidden /> Member reports
          </h3>
          <p className="mt-0.5 max-w-2xl text-xs text-muted">
            Stories, comments and accounts flagged by members. Resolving with “Hide content” removes the reported item
            and records the decision in the audit trail.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatus(value)}
              className={cn(
                "rounded-full px-3 py-1 text-[11px] font-bold transition",
                status === value
                  ? "bg-leaf-600 text-white shadow-sm"
                  : "border border-line bg-surface text-muted hover:text-ink",
              )}
            >
              {value === "ALL" ? "All" : `${value.charAt(0)}${value.slice(1).toLowerCase()}`}
              {data && value === status ? ` (${data.reports.length})` : ""}
            </button>
          ))}
        </div>
      </div>

      {data && (
        <p className="flex flex-wrap gap-2 text-[11px] font-semibold text-muted">
          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">
            {data.summary.open} open
          </span>
          <span className="rounded-full bg-leaf-50 px-2 py-0.5 text-leaf-700 dark:bg-leaf-500/10 dark:text-leaf-200">
            {data.summary.resolved} resolved
          </span>
          <span className="rounded-full bg-raised px-2 py-0.5">{data.summary.dismissed} dismissed</span>
        </p>
      )}

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}
      {!data && !error && <PageLoader label="Loading reports…" />}
      {data && data.reports.length === 0 && (
        <EmptyState
          icon={ShieldCheck}
          title={status === "OPEN" ? "No open reports" : "Nothing here"}
          description="Member reports land here as soon as someone flags a story, comment or account."
        />
      )}

      {data && data.reports.length > 0 && (
        <ul className="flex flex-col gap-2">
          {data.reports.map((report) => (
            <li key={report.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className="rounded-full bg-raised px-2 py-0.5 text-muted">
                      {TARGET_LABEL[report.targetType]}
                    </span>
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-500/10 dark:text-rose-200">
                      {REASON_LABEL[report.reason] ?? report.reason}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5",
                        report.status === "OPEN"
                          ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-200"
                          : report.status === "RESOLVED"
                            ? "bg-leaf-50 text-leaf-700 dark:bg-leaf-500/10 dark:text-leaf-200"
                            : "bg-raised text-muted",
                      )}
                    >
                      {report.status}
                    </span>
                  </p>
                  <p className="mt-1.5 break-words text-sm font-bold text-ink">
                    {report.target.href ? (
                      <a href={report.target.href} className="hover:underline" target="_blank" rel="noreferrer">
                        {report.target.label}
                      </a>
                    ) : (
                      report.target.label
                    )}
                  </p>
                  {report.target.deleted && <p className="text-[11px] font-semibold text-rose-600">Already removed</p>}
                  {report.target.context && <p className="text-[11px] text-muted">In: {report.target.context}</p>}
                  {report.details && <p className="mt-1 whitespace-pre-line text-xs text-muted">{report.details}</p>}
                  <p className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-muted">
                    <span>Reported by {report.reporter.displayName}</span>
                    <span>· {timeAgo(report.createdAt)}</span>
                    {report.resolvedBy && <span>· decided by {report.resolvedBy.displayName}</span>}
                    {report.resolutionNote && <span>· “{report.resolutionNote}”</span>}
                  </p>
                </div>
                {report.status === "OPEN" && (
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <Button
                      className="min-h-8 px-2.5 text-[11px]"
                      loading={busyId === report.id}
                      onClick={() => void decide(report.id, { status: "RESOLVED", hideContent: true })}
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden /> Resolve &amp; hide
                    </Button>
                    <Button
                      variant="secondary"
                      className="min-h-8 px-2.5 text-[11px]"
                      disabled={busyId === report.id}
                      onClick={() => void decide(report.id, { status: "RESOLVED" })}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Resolve
                    </Button>
                    <Button
                      variant="ghost"
                      className="min-h-8 px-2.5 text-[11px]"
                      disabled={busyId === report.id}
                      onClick={() => void decide(report.id, { status: "DISMISSED" })}
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden /> Dismiss
                    </Button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
