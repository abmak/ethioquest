import { useEffect, useState } from "react";
import { KeyRound, LogIn, LogOut, ShieldAlert } from "lucide-react";
import { Button, Card, EmptyState, PageLoader } from "../components/ui";
import { api, apiError } from "../lib/api";
import { cn, timeAgo } from "../lib/utils";
import { useAuth } from "../store/auth";
import type { AuthEventRow, SecurityResponse, SecurityStaffMember } from "../types";

const EVENT_STYLE: Record<AuthEventRow["kind"], string> = {
  LOGIN: "bg-leaf-100 text-leaf-800 dark:bg-leaf-400/15 dark:text-leaf-300",
  LOGIN_FAILED: "bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
  FORCED_SIGNOUT: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
};

const EVENT_LABEL: Record<AuthEventRow["kind"], string> = {
  LOGIN: "Signed in",
  LOGIN_FAILED: "Failed sign-in",
  FORCED_SIGNOUT: "Sessions ended",
};

/**
 * Staff sign-in security: who can open the console, when they last did, failed
 * attempts against their account, and a way to end every session they hold.
 */
export function SecurityPanel() {
  const { user: me } = useAuth();
  const [data, setData] = useState<SecurityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .get<SecurityResponse>("/api/admin/security")
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const signOutAll = async (member: SecurityStaffMember) => {
    setBusyId(member.id);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/api/admin/security/users/${member.id}/signout`);
      setNotice(`${member.displayName}'s sessions were ended. They must sign in again.`);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(apiError(err, "Could not end those sessions."));
    } finally {
      setBusyId(null);
    }
  };

  if (error && !data) return <p role="alert" className="text-sm text-rose-600">{error}</p>;
  if (!data) return <PageLoader label="Loading the security log…" />;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-gradient-to-br from-leaf-600 to-leaf-700 p-3 text-white">
          <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Staff accounts</p>
          <p className="text-xl font-black tabular-nums">{data.summary.staff}</p>
        </div>
        <div className="rounded-xl bg-gradient-to-br from-leaf-500 to-leaf-600 p-3 text-white">
          <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Signed in 24h</p>
          <p className="text-xl font-black tabular-nums">{data.summary.signedIn24h}</p>
        </div>
        <div className="rounded-xl bg-gradient-to-br from-rose-500 to-rose-600 p-3 text-white">
          <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Failed 24h</p>
          <p className="text-xl font-black tabular-nums">{data.summary.failed24h}</p>
        </div>
      </div>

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

      <Card className="flex flex-col gap-3 p-5">
        <h3 className="flex items-center gap-2 font-semibold">
          <KeyRound className="h-4 w-4 text-leaf-600" aria-hidden /> Staff access
        </h3>
        <p className="text-xs text-muted">
          Ending sessions keeps the account and its role; every device signed in with that account is signed out on
          its next request.
        </p>
        {data.staff.length === 0 ? (
          <EmptyState icon={ShieldAlert} title="No staff accounts" description="Roles with no permissions are members, not staff." />
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {data.staff.map((member) => {
              const isMe = member.id === me?.id;
              return (
                <li key={member.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                      {member.displayName}
                      {isMe && (
                        <span className="rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-800">
                          You
                        </span>
                      )}
                      {member.banned && (
                        <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          Suspended
                        </span>
                      )}
                      {member.failed24h > 0 && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          {`${member.failed24h} failed`}
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted">{`@${member.username} · ${member.email}`}</p>
                    <p className="text-[11px] text-muted">
                      {`${member.roleLabel} · joined ${member.createdAt.slice(0, 10)} · ${
                        member.lastLoginAt ? `last sign-in ${timeAgo(member.lastLoginAt)}` : "never signed in"
                      }`}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    className="min-h-9 shrink-0 px-3 text-xs"
                    disabled={isMe}
                    loading={busyId === member.id}
                    onClick={() => void signOutAll(member)}
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden />
                    {isMe ? "Your session" : "Sign out all devices"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <h3 className="flex items-center gap-2 font-semibold">
          <LogIn className="h-4 w-4 text-leaf-600" aria-hidden /> Recent sign-in activity
        </h3>
        {data.events.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted">No sign-in activity has been recorded yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {data.events.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{event.email}</p>
                  <p className="truncate text-[11px] text-muted">
                    {event.ip || "unknown address"}
                    {event.userAgent ? ` · ${event.userAgent}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", EVENT_STYLE[event.kind])}>
                    {EVENT_LABEL[event.kind] ?? event.kind}
                  </span>
                  <span className="text-muted">{timeAgo(event.createdAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
