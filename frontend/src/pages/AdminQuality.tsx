import { useEffect, useState } from "react";
import { Gauge, RotateCcw, Search, ShieldOff } from "lucide-react";
import { Button, Card, EmptyState, PageLoader } from "../components/ui";
import { api, apiError } from "../lib/api";
import { cn } from "../lib/utils";
import type { QuestionQualityResponse, QuestionQualityRow } from "../types";

const FIELD =
  "min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10";

const VERDICT_STYLE: Record<QuestionQualityRow["verdict"], { label: string; chip: string }> = {
  BALANCED: { label: "Good spread", chip: "bg-leaf-100 text-leaf-800 dark:bg-leaf-400/15 dark:text-leaf-300" },
  TOO_EASY: { label: "Too easy", chip: "bg-brand-50 text-brand-700 dark:bg-brand-400/15 dark:text-brand-300" },
  TOO_HARD: { label: "Too hard", chip: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300" },
};

/**
 * How the question bank actually performs. A question everyone gets right adds
 * no signal to the leaderboard; one nobody gets right is usually broken. Both
 * can be retired here without leaving the console.
 */
export function QuestionQualityPanel() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<QuestionQualityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .get<QuestionQualityResponse>("/api/admin/question-quality", { params: { days } })
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [days, reloadKey]);

  const toggleActive = async (row: QuestionQualityRow) => {
    setBusyId(row.id);
    setError(null);
    try {
      await api.patch(`/api/admin/questions/${row.id}`, { active: !row.active });
      setData((current) =>
        current
          ? {
              ...current,
              questions: current.questions.map((item) =>
                item.id === row.id ? { ...item, active: !item.active } : item,
              ),
            }
          : current,
      );
    } catch (err) {
      setError(apiError(err, "Could not change that question."));
    } finally {
      setBusyId(null);
    }
  };

  const filtered = (data?.questions ?? []).filter((row) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return row.prompt.toLowerCase().includes(q) || row.category.toLowerCase().includes(q);
  });

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <Gauge className="h-4 w-4 text-leaf-600" aria-hidden /> Question quality
          </h3>
          <p className="mt-0.5 max-w-2xl text-xs text-muted">
            Accuracy for each question served in the window. A question above 95% gives no signal; below 25% is
            usually broken or unfair. Retiring one keeps it out of future plays without deleting it.
          </p>
        </div>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted">
          Window
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className={cn(FIELD, "min-h-9 w-auto")}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </label>
      </div>

      {data && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-gradient-to-br from-leaf-600 to-leaf-700 p-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Bank</p>
            <p className="text-xl font-black tabular-nums">{data.summary.bankTotal.toLocaleString()}</p>
            <p className="text-[10px] text-white/75">{`${data.summary.bankActive.toLocaleString()} active`}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-leaf-500 to-leaf-600 p-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Served</p>
            <p className="text-xl font-black tabular-nums">{data.summary.servedQuestions.toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 p-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Too easy</p>
            <p className="text-xl font-black tabular-nums">{data.summary.tooEasy}</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 p-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Too hard</p>
            <p className="text-xl font-black tabular-nums">{data.summary.tooHard}</p>
          </div>
        </div>
      )}

      <label className="relative block">
        <span className="sr-only">Search questions</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by prompt or category"
          className={cn(FIELD, "pl-9")}
        />
      </label>

      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
          {error}
        </p>
      )}
      {!data && !error && <PageLoader label="Reading the answer record…" />}

      {data && data.questions.length === 0 && (
        <EmptyState
          icon={Gauge}
          title="No served questions in this window"
          description="Quality appears once members start playing with these questions."
        />
      )}

      {data && data.questions.length > 0 && (
        <ul className="flex flex-col gap-2">
          {filtered.map((row) => {
            const style = VERDICT_STYLE[row.verdict];
            return (
              <li key={row.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{row.prompt}</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {`${row.category} · ${row.difficulty.toLowerCase()} · ${row.type.toLowerCase()} · served ${row.served}×`}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", style.chip)}>
                      {style.label}
                    </span>
                    <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] font-black tabular-nums text-ink">
                      {`${row.accuracy}% right`}
                    </span>
                    {!row.active && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-400/15 dark:text-slate-300">
                        Retired
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                    <span
                      className={cn(
                        "block h-full rounded-full bg-gradient-to-r",
                        row.accuracy >= 80
                          ? "from-leaf-400 to-leaf-600"
                          : row.accuracy >= 40
                            ? "from-amber-400 to-amber-500"
                            : "from-rose-500 to-rose-600",
                      )}
                      style={{ width: `${Math.max(3, row.accuracy)}%` }}
                    />
                  </span>
                  <Button
                    variant="secondary"
                    className="min-h-8 shrink-0 px-2.5 text-[11px]"
                    loading={busyId === row.id}
                    onClick={() => void toggleActive(row)}
                  >
                    {row.active ? (
                      <>
                        <ShieldOff className="h-3.5 w-3.5" aria-hidden /> Retire
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Restore
                      </>
                    )}
                  </Button>
                </div>
              </li>
            );
          })}
          {filtered.length === 0 && (
            <li className="py-4 text-center text-sm text-muted">No question matches that search.</li>
          )}
        </ul>
      )}
    </Card>
  );
}
