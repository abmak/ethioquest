import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BellRing, Bookmark, Camera, KeyRound, MailCheck, ShieldAlert, Trash2, UserRound } from "lucide-react";
import { Button, Card, SectionHeading } from "../components/ui";
import { SavedItems } from "../components/SavedItems";
import { api, apiError } from "../lib/api";
import { toast } from "../lib/toast";
import { useAuth } from "../store/auth";
import type { UploadedPhoto } from "../types";
import { Avatar } from "./Social";

const FIELD =
  "min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-leaf-400 focus:ring-4 focus:ring-leaf-400/10";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(normalized);
  // Backed by a plain ArrayBuffer so it matches the Push API's BufferSource type.
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

/**
 * Self-service account settings: profile, avatar, password, email
 * confirmation, browser notifications and account deletion.
 */
export function AccountPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState({
    displayName: user?.displayName ?? "",
    username: user?.username ?? "",
    bio: user?.bio ?? "",
    region: user?.region ?? "",
  });
  const [profileBusy, setProfileBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [verifyLink, setVerifyLink] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [pushConfigured, setPushConfigured] = useState<boolean | null>(null);

  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [tab, setTab] = useState<"settings" | "saved">("settings");

  useEffect(() => {
    if (!user) return;
    setProfile({
      displayName: user.displayName,
      username: user.username,
      bio: user.bio ?? "",
      region: user.region ?? "",
    });
  }, [user]);

  useEffect(() => {
    api
      .get<{ configured: boolean }>("/api/push/key")
      .then((res) => setPushConfigured(res.data.configured))
      .catch(() => setPushConfigured(false));
  }, []);

  if (!user) return null;

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileBusy(true);
    setProfileMsg(null);
    setProfileError(null);
    try {
      await api.patch("/api/account/profile", {
        displayName: profile.displayName.trim(),
        username: profile.username.trim(),
        bio: profile.bio.trim(),
        region: profile.region.trim(),
      });
      await refresh();
      setProfileMsg("Profile saved.");
      toast.success("Profile saved");
    } catch (err) {
      setProfileError(apiError(err, "Could not save your profile."));
    } finally {
      setProfileBusy(false);
    }
  };

  const uploadAvatar = async (file: File) => {
    setAvatarBusy(true);
    setProfileMsg(null);
    setProfileError(null);
    try {
      const form = new FormData();
      form.append("files", file);
      const upload = await api.post<{ photos: UploadedPhoto[] }>("/api/media", form);
      const url = upload.data.photos[0]?.url;
      if (!url) throw new Error("The photo could not be stored.");
      await api.patch("/api/account/profile", { avatarUrl: url });
      await refresh();
      setProfileMsg("Profile photo updated.");
      toast.success("Profile photo updated");
    } catch (err) {
      setProfileError(apiError(err, "That photo could not be uploaded."));
    } finally {
      setAvatarBusy(false);
    }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordMsg(null);
    setPasswordError(null);
    if (passwords.newPassword !== passwords.confirm) {
      setPasswordError("The new passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    try {
      await api.post("/api/account/password", {
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords({ currentPassword: "", newPassword: "", confirm: "" });
      setPasswordMsg("Password changed. Other devices have been signed out.");
    } catch (err) {
      setPasswordError(apiError(err, "Could not change your password."));
    } finally {
      setPasswordBusy(false);
    }
  };

  const resendVerification = async () => {
    setVerifyBusy(true);
    setVerifyMsg(null);
    setVerifyLink(null);
    try {
      const res = await api.post<{ delivered: boolean; devVerifyUrl?: string }>("/api/auth/email-verification");
      setVerifyMsg(
        res.data.delivered
          ? "Confirmation sent. Check your inbox."
          : "Email is not set up on this server, so the link is shown below.",
      );
      if (res.data.devVerifyUrl) setVerifyLink(res.data.devVerifyUrl);
    } catch (err) {
      setVerifyMsg(apiError(err, "Could not send the confirmation email."));
    } finally {
      setVerifyBusy(false);
    }
  };

  const enablePush = async () => {
    setPushBusy(true);
    setPushMsg(null);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setPushMsg("This browser does not support push notifications.");
        return;
      }
      const key = await api.get<{ configured: boolean; publicKey: string | null }>("/api/push/key");
      if (!key.data.configured || !key.data.publicKey) {
        setPushMsg("Push notifications are not configured on this server yet.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushMsg("Notifications were not allowed in this browser.");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key.data.publicKey),
        }));
      const json = subscription.toJSON();
      const keys = json.keys;
      if (!json.endpoint || !keys?.p256dh || !keys.auth) {
        throw new Error("The browser returned an incomplete subscription.");
      }
      await api.post("/api/push/subscribe", { endpoint: json.endpoint, keys });
      const test = await api.post<{ sent: number }>("/api/push/test");
      setPushMsg(
        test.data.sent > 0
          ? "Notifications are on. A test alert was sent."
          : "Subscription saved, but the test alert did not reach this browser.",
      );
    } catch (err) {
      setPushMsg(apiError(err, "Could not enable push notifications."));
    } finally {
      setPushBusy(false);
    }
  };

  const deleteAccount = async (event: FormEvent) => {
    event.preventDefault();
    setDeleteError(null);
    if (deleteConfirm.trim().toUpperCase() !== "DELETE") {
      setDeleteError('Type DELETE to confirm.');
      return;
    }
    setDeleteBusy(true);
    try {
      await api.delete("/api/account", { data: { password: deletePassword } });
      useAuth.setState({ user: null, status: "ready" });
      navigate("/login", { replace: true });
    } catch (err) {
      setDeleteError(apiError(err, "Could not delete your account."));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <SectionHeading
        title="Your account"
        description="Change how you appear in the community, keep your sign-in safe, and choose what reaches you."
      />

      <div role="tablist" aria-label="Account sections" className="flex gap-1 rounded-2xl border border-line bg-surface p-1">
        {([
          { value: "settings", label: "Settings", icon: UserRound },
          { value: "saved", label: "Saved", icon: Bookmark },
        ] as const).map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
              tab === value
                ? "bg-gradient-to-br from-leaf-300 to-leaf-500 text-leaf-950 shadow"
                : "text-muted hover:bg-raised hover:text-ink"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
          </button>
        ))}
      </div>

      {tab === "saved" && <SavedItems />}

      <div style={{ display: tab === "saved" ? "none" : "contents" }} aria-hidden={tab === "saved"}>
      <Card className="flex flex-col gap-4 p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <UserRound className="h-4 w-4 text-leaf-600" aria-hidden /> Profile
        </h2>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={user.displayName} src={user.avatarUrl} size="xl" />
          <div className="flex flex-col gap-1">
            <Button
              variant="secondary"
              className="min-h-9 px-3 text-xs"
              loading={avatarBusy}
              onClick={() => fileRef.current?.click()}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden /> Change photo
            </Button>
            <p className="text-[11px] text-muted">JPEG, PNG, WebP, GIF or AVIF.</p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void uploadAvatar(file);
            }}
          />
        </div>

        <form onSubmit={saveProfile} className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Display name
            <input
              required
              maxLength={60}
              value={profile.displayName}
              onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Username
            <input
              required
              minLength={3}
              maxLength={24}
              value={profile.username}
              onChange={(e) => setProfile({ ...profile, username: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Region
            <input
              maxLength={60}
              value={profile.region}
              onChange={(e) => setProfile({ ...profile, region: e.target.value })}
              placeholder="e.g. Amhara"
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted sm:col-span-2">
            Bio
            <textarea
              maxLength={500}
              rows={3}
              value={profile.bio}
              onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
              placeholder="A line about you and the places you love."
              className={`${FIELD} min-h-20 py-2`}
            />
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" loading={profileBusy}>
              Save profile
            </Button>
          </div>
        </form>
        {profileMsg && <p className="rounded-xl bg-leaf-50 px-3 py-2 text-sm font-medium text-leaf-800">{profileMsg}</p>}
        {profileError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{profileError}</p>}
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <MailCheck className="h-4 w-4 text-leaf-600" aria-hidden /> Email
        </h2>
        <p className="text-sm text-muted">
          {user.email}{" "}
          {user.emailVerified ? (
            <span className="font-semibold text-leaf-700 dark:text-leaf-300">· confirmed</span>
          ) : (
            <span className="font-semibold text-rose-600">· not confirmed</span>
          )}
        </p>
        {!user.emailVerified && (
          <>
            <p className="text-xs text-muted">
              Confirming your address lets us send password resets and prize notices to the right inbox.
            </p>
            <Button variant="secondary" className="self-start" loading={verifyBusy} onClick={() => void resendVerification()}>
              Send confirmation link
            </Button>
          </>
        )}
        {verifyMsg && <p className="rounded-xl bg-raised px-3 py-2 text-xs font-medium text-ink">{verifyMsg}</p>}
        {verifyLink && (
          <Link to={verifyLink.replace(/^https?:\/\/[^/]+/, "")} className="break-all text-xs font-semibold text-leaf-700 underline dark:text-leaf-300">
            {verifyLink}
          </Link>
        )}
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <KeyRound className="h-4 w-4 text-leaf-600" aria-hidden /> Password
        </h2>
        <form onSubmit={changePassword} className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Current password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={passwords.currentPassword}
              onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            New password
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={passwords.newPassword}
              onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Confirm new password
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={passwords.confirm}
              onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
              className={FIELD}
            />
          </label>
          <div className="sm:col-span-3">
            <Button type="submit" loading={passwordBusy}>
              Update password
            </Button>
          </div>
        </form>
        {passwordMsg && <p className="rounded-xl bg-leaf-50 px-3 py-2 text-sm font-medium text-leaf-800">{passwordMsg}</p>}
        {passwordError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{passwordError}</p>}
        <p className="text-xs text-muted">
          Forgot it instead?{" "}
          <Link to="/forgot-password" className="font-semibold text-leaf-700 hover:underline dark:text-leaf-300">
            Reset by email
          </Link>
          .
        </p>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <BellRing className="h-4 w-4 text-leaf-600" aria-hidden /> Browser notifications
        </h2>
        <p className="text-xs text-muted">
          Get quiz results, messages and community announcements even when this tab is closed. The bell in the header
          always shows them here too.
        </p>
        <Button
          variant="secondary"
          className="self-start"
          loading={pushBusy}
          disabled={pushConfigured === false}
          onClick={() => void enablePush()}
        >
          <BellRing className="h-4 w-4" aria-hidden />
          {pushConfigured === false ? "Not configured on this server" : "Enable notifications"}
        </Button>
        {pushMsg && <p className="rounded-xl bg-raised px-3 py-2 text-xs font-medium text-ink">{pushMsg}</p>}
      </Card>

      <Card className="flex flex-col gap-3 border-rose-200 p-5 dark:border-rose-500/30">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold text-rose-700 dark:text-rose-300">
          <ShieldAlert className="h-4 w-4" aria-hidden /> Delete account
        </h2>
        <p className="text-xs text-muted">
          This removes your profile, plays, stories, messages and notifications. It cannot be undone.
        </p>
        <form onSubmit={deleteAccount} className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Type DELETE
            <input
              required
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder="DELETE"
              className={FIELD}
            />
          </label>
          <div className="flex items-end">
            <Button type="submit" variant="danger" loading={deleteBusy}>
              <Trash2 className="h-4 w-4" aria-hidden /> Delete account
            </Button>
          </div>
        </form>
        {deleteError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{deleteError}</p>}
      </Card>
      </div>
    </div>
  );
}
