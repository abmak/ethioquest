import { useEffect, useState } from "react";
import { Activity, BarChart3, MapPin, TrendingUp } from "lucide-react";
import { Card, PageLoader } from "../components/ui";
import { Sparkline } from "../components/Sparkline";
import { api, apiError } from "../lib/api";
import type { AnalyticsResponse } from "../types";

const TILES: { key: keyof AnalyticsResponse["summary"]; label: string; suffix?: string }[] = [
  { key: "totalMembers", label: "Members" },
  { key: "activeToday", label: "Played today" },
  { key: "active7d", label: "Active 7d" },
  { key: "active30d", label: "Active 30d" },
  { key: "newMembers30d", label: "New 30d" },
  { key: "plays28d", label: "Plays 28d" },
  { key: "completionRate", label: "Played once", suffix: "%" },
];

/** Growth, the play funnel and how many members come back. */
export function AnalyticsPanel() {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<AnalyticsResponse>("/api/admin/analytics")
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p role="alert" className="text-sm text-rose-600">{error}</p>;
  if (!data) return <PageLoader label="Reading the numbers…" />;

  const maxSignup = Math.max(1, ...data.signups.map((day) => day.count));
  // Two real series back the KPI tiles: the cumulative member curve and the
  // daily sign-ups behind it. Tiles without a series stay unadorned.
  const signupSeries = data.signups.map((day) => day.count);
  const memberSeries = signupSeries.reduce<number[]>((acc, count) => {
    const previous = acc.length > 0 ? acc[acc.length - 1] : Math.max(0, data.summary.totalMembers - signupSeries.reduce((sum, n) => sum + n, 0));
    acc.push(previous + count);
    return acc;
  }, []);
  const funnelTop = Math.max(1, ...data.funnel.map((step) => step.count));
  const maxRegion = Math.max(1, ...data.regions.map((row) => row.count));

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4 p-5">
        <h3 className="flex items-center gap-2 font-semibold">
          <BarChart3 className="h-4 w-4 text-leaf-600" aria-hidden /> Growth and activity
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {TILES.map((tile) => (
            <div key={tile.key} className="rounded-xl border border-line bg-raised/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{tile.label}</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">
                {data.summary[tile.key].toLocaleString()}
                {tile.suffix ?? ""}
              </p>
              {tile.key === "totalMembers" && <Sparkline points={memberSeries} className="mt-1.5" />}
              {tile.key === "newMembers30d" && (
                <Sparkline points={signupSeries} className="mt-1.5" stroke="#d9a30f" />
              )}
            </div>
          ))}
        </div>

        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink">
            <TrendingUp className="h-3.5 w-3.5 text-leaf-600" aria-hidden /> New members, last 28 days
          </p>
          <div className="flex h-32 items-end gap-1">
            {data.signups.map((day) => (
              <div key={day.day} className="flex h-full flex-1 flex-col justify-end gap-1" title={`${day.day}: ${day.count}`}>
                <div
                  className="w-full rounded-t bg-gradient-to-t from-leaf-600 to-leaf-400"
                  style={{ height: `${Math.max(3, (day.count / maxSignup) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-muted">
            <span>{data.signups[0]?.day.slice(5)}</span>
            <span>{data.signups[data.signups.length - 1]?.day.slice(5)}</span>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <Activity className="h-4 w-4 text-leaf-600" aria-hidden /> Play funnel
          </h3>
          <ul className="flex flex-col gap-2.5">
            {data.funnel.map((step) => (
              <li key={step.step} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-medium">{step.step}</span>
                  <span className="text-xs font-bold tabular-nums text-muted">
                    {step.count.toLocaleString()}
                    <span className="ml-1 font-medium">
                      {`· ${Math.round((step.count / funnelTop) * 100)}%`}
                    </span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-raised">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-leaf-500 to-leaf-700"
                    style={{ width: `${Math.max(3, (step.count / funnelTop) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted">
            Each bar counts members, not plays. The drop from joined to first play is where the challenge loses people.
          </p>
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <TrendingUp className="h-4 w-4 text-leaf-600" aria-hidden /> Retention
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {(["d1", "d7", "d30"] as const).map((key) => {
              const row = data.retention[key];
              const label = key === "d1" ? "Day 1" : key === "d7" ? "Day 7" : "Day 30";
              return (
                <div key={key} className="rounded-xl bg-gradient-to-br from-leaf-600 to-leaf-700 p-3 text-white">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">{label}</p>
                  <p className="text-xl font-black tabular-nums">{row.rate}%</p>
                  <p className="text-[10px] text-white/75">{`${row.returned}/${row.eligible} returned`}</p>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-muted">
            A member counts as returned when they play again on or after that day. Only members whose first play is
            old enough are counted.
          </p>

          <h4 className="mt-1 flex items-center gap-2 text-xs font-bold text-ink">
            <MapPin className="h-3.5 w-3.5 text-leaf-600" aria-hidden /> Members by region
          </h4>
          <ul className="flex flex-col gap-1.5">
            {data.regions.length === 0 && <li className="text-xs text-muted">No regions recorded yet.</li>}
            {data.regions.map((row) => (
              <li key={row.region} className="flex items-center gap-2 text-xs">
                <span className="w-24 shrink-0 truncate font-medium text-ink">{row.region}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                  <span
                    className="block h-full rounded-full bg-gradient-to-r from-leaf-500 to-leaf-600"
                    style={{ width: `${Math.max(4, (row.count / maxRegion) * 100)}%` }}
                  />
                </span>
                <span className="w-10 shrink-0 text-right tabular-nums text-muted">{row.count}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
