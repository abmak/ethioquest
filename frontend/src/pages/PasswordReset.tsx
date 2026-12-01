import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, KeyRound, MailCheck, XCircle } from "lucide-react";
import { BrandLockup } from "../components/Brand";
import { Button } from "../components/ui";
import { api, apiError } from "../lib/api";

const FIELD =
  "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink outline-none transition focus:border-leaf-400 focus:ring-4 focus:ring-leaf-400/10";

/** Shared frame for the public account-recovery pages. */
function RecoveryShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-canvas px-4 py-10">
      <Link to="/login" aria-label="Ethio Quest home">
        <BrandLockup size="md" />
      </Link>
      <div className="w-full max-w-sm rounded-3xl border border-line bg-surface p-6 shadow-soft">
        <h1 className="font-display text-2xl font-extrabold text-ink">{title}</h1>
        <p className="mt-1 text-sm text-muted">{subtitle}</p>
        <div className="mt-4">{children}</div>
      </div>
      <Link to="/login" className="text-sm font-semibold text-leaf-700 hover:underline dark:text-leaf-300">
        Back to sign in
      </Link>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ devResetUrl?: string }>("/api/auth/forgot-password", { email: email.trim() });
      setSent(true);
      if (res.data.devResetUrl) setDevLink(res.data.devResetUrl);
    } catch (err) {
      setError(apiError(err, "Could not start the reset."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <RecoveryShell
      title="Reset your password"
      subtitle="Enter the email on your account and we will send a link that works once."
    >
      {sent ? (
        <div className="flex flex-col gap-3 text-sm text-ink">
          <p className="flex items-start gap-2 rounded-xl bg-leaf-50 px-3 py-2 font-medium text-leaf-800">
            <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            If that address has an account, a reset link is on its way. It expires in one hour.
          </p>
          {devLink && (
            <p className="text-xs text-muted">
              Email is not configured here, so use this link:{" "}
              <Link to={devLink.replace(/^https?:\/\/[^/]+/, "")} className="break-all font-semibold text-leaf-700 underline">
                {devLink}
              </Link>
            </p>
          )}
          <Link to="/login" className="text-sm font-semibold text-leaf-700 hover:underline dark:text-leaf-300">
            Return to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={FIELD}
              placeholder="you@example.com"
            />
          </label>
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <Button type="submit" loading={busy} className="w-full">
            <KeyRound className="h-4 w-4" aria-hidden /> Send reset link
          </Button>
        </form>
      )}
    </RecoveryShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/auth/reset-password", { token, password });
      setDone(true);
      window.setTimeout(() => navigate("/login", { replace: true }), 1800);
    } catch (err) {
      setError(apiError(err, "Could not reset the password."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <RecoveryShell title="Choose a new password" subtitle="Setting it signs out every other device.">
      {!token ? (
        <p className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          This link has no reset token. Request a new one from the sign-in page.
        </p>
      ) : done ? (
        <p className="flex items-start gap-2 rounded-xl bg-leaf-50 px-3 py-2 text-sm font-medium text-leaf-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Password updated. Taking you to sign in…
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            New password
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            Confirm new password
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={FIELD}
            />
          </label>
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <Button type="submit" loading={busy} className="w-full">
            Save new password
          </Button>
        </form>
      )}
    </RecoveryShell>
  );
}

type VerifyState = "checking" | "ok" | "error" | "missing";

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<VerifyState>(token ? "checking" : "missing");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) return;
    let active = true;
    api
      .post("/api/auth/verify-email", { token })
      .then(() => {
        if (active) setState("ok");
      })
      .catch((err) => {
        if (!active) return;
        setState("error");
        setMessage(apiError(err, "This confirmation link is invalid or has expired."));
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <RecoveryShell
      title="Confirm your email"
      subtitle="This verifies that the address on your account belongs to you."
    >
      {state === "checking" && <p className="text-sm text-muted">Checking your link…</p>}
      {state === "ok" && (
        <p className="flex items-start gap-2 rounded-xl bg-leaf-50 px-3 py-2 text-sm font-medium text-leaf-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Email confirmed. You can close this page.
        </p>
      )}
      {state === "error" && (
        <p className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {message}
        </p>
      )}
      {state === "missing" && (
        <p className="rounded-xl bg-raised px-3 py-2 text-sm text-muted">
          Open the confirmation link from your email, or send a new one from{" "}
          <Link to="/account" className="font-semibold text-leaf-700 hover:underline dark:text-leaf-300">
            your account
          </Link>
          .
        </p>
      )}
    </RecoveryShell>
  );
}
