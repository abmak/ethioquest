import { useEffect, useState, type FormEvent } from "react";
import { Save, Settings2 } from "lucide-react";
import { Button, Card, PageLoader } from "../components/ui";
import { api, apiError } from "../lib/api";
import type { AppSettings } from "../types";

const FIELD =
  "min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10";

const NUMBER_FIELDS: {
  key: keyof Pick<AppSettings, "quizQuestionsPerDay" | "quizTimeLimitSeconds" | "quizPlaysPerDay" | "quizRetryPriceEtb">;
  label: string;
  hint: string;
  min: number;
  max: number;
}[] = [
  {
    key: "quizQuestionsPerDay",
    label: "Questions per play",
    hint: "5–20. Applies to plays started after saving.",
    min: 5,
    max: 20,
  },
  {
    key: "quizTimeLimitSeconds",
    label: "Time limit (seconds)",
    hint: "30–600. A play submitted after this is scored zero.",
    min: 30,
    max: 600,
  },
  { key: "quizPlaysPerDay", label: "Plays per day", hint: "1–20. One free, the rest are paid retries.", min: 1, max: 20 },
  { key: "quizRetryPriceEtb", label: "Retry price (ETB)", hint: "0–100. Shown to members before a retry.", min: 0, max: 100 },
];

/** Quiz limits and the public service message, changed without a redeploy. */
export function SettingsPanel() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [draft, setDraft] = useState<AppSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ settings: AppSettings }>("/api/admin/settings")
      .then((res) => {
        if (cancelled) return;
        setSettings(res.data.settings);
        setDraft(res.data.settings);
      })
      .catch((err) => {
        if (!cancelled) setError(apiError(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.put<{ settings: AppSettings }>("/api/admin/settings", draft);
      setSettings(res.data.settings);
      setDraft(res.data.settings);
      setNotice("Settings saved. The quiz uses them from the next play.");
    } catch (err) {
      setError(apiError(err, "Could not save the settings."));
    } finally {
      setSaving(false);
    }
  };

  if (error && !draft) return <p role="alert" className="text-sm text-rose-600">{error}</p>;
  if (!draft || !settings) return <PageLoader label="Loading settings…" />;

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div>
        <h3 className="flex items-center gap-2 font-semibold">
          <Settings2 className="h-4 w-4 text-leaf-600" aria-hidden /> App settings
        </h3>
        <p className="mt-0.5 max-w-2xl text-xs text-muted">
          These change the live service immediately. Existing plays keep the questions and time limit they started
          with; every change is written to the audit log.
        </p>
      </div>

      <form onSubmit={(event) => void save(event)} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {NUMBER_FIELDS.map((field) => (
            <label key={field.key} className="flex flex-col gap-1 text-xs font-semibold text-muted">
              {field.label}
              <input
                type="number"
                min={field.min}
                max={field.max}
                required
                value={draft[field.key]}
                onChange={(e) => setDraft({ ...draft, [field.key]: Number(e.target.value) })}
                className={FIELD}
              />
              <span className="text-[11px] font-normal text-muted">{field.hint}</span>
            </label>
          ))}
        </div>

        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Service message
          <textarea
            rows={2}
            maxLength={240}
            value={draft.maintenanceMessage}
            onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })}
            placeholder="Empty hides the banner. e.g. The quiz is paused tonight from 22:00 to 23:00."
            className={`${FIELD} min-h-16 py-2`}
          />
          <span className="text-[11px] font-normal text-muted">
            Shown to every signed-in member above the page until they hide it.
          </span>
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Support email
          <input
            type="email"
            maxLength={120}
            value={draft.supportEmail}
            onChange={(e) => setDraft({ ...draft, supportEmail: e.target.value })}
            placeholder="support@example.com"
            className={FIELD}
          />
        </label>

        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        {notice && <p role="status" className="text-sm font-medium text-leaf-700 dark:text-leaf-300">{notice}</p>}

        <Button type="submit" loading={saving} className="self-start">
          <Save className="h-4 w-4" aria-hidden /> Save settings
        </Button>
      </form>
    </Card>
  );
}
