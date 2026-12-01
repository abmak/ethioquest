import { prisma } from "./prisma";

/**
 * Operator settings the console can change without a redeploy. Values live in
 * the AppSetting key/value table; a missing or unparseable row falls back to
 * the default, so a fresh install behaves exactly as it did before.
 */
export interface AppSettings {
  /** How many questions one daily play asks. */
  quizQuestionsPerDay: number;
  /** Seconds a member has to finish a play. */
  quizTimeLimitSeconds: number;
  /** Free play plus paid retries allowed in one day. */
  quizPlaysPerDay: number;
  /** Price of one paid retry, in ETB. */
  quizRetryPriceEtb: number;
  /** Shown to every member as a banner. Empty hides it. */
  maintenanceMessage: string;
  /** Address shown in member-facing support copy. */
  supportEmail: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  quizQuestionsPerDay: 10,
  quizTimeLimitSeconds: 150,
  quizPlaysPerDay: 10,
  quizRetryPriceEtb: 3,
  maintenanceMessage: "",
  supportEmail: "",
};

/** The stored key for each setting, kept explicit so old rows keep working. */
const SETTING_KEYS: Record<keyof AppSettings, string> = {
  quizQuestionsPerDay: "quiz.questionsPerDay",
  quizTimeLimitSeconds: "quiz.timeLimitSeconds",
  quizPlaysPerDay: "quiz.playsPerDay",
  quizRetryPriceEtb: "quiz.retryPriceEtb",
  maintenanceMessage: "app.maintenanceMessage",
  supportEmail: "app.supportEmail",
};

interface Bounds {
  min: number;
  max: number;
}

const NUMBER_BOUNDS: Partial<Record<keyof AppSettings, Bounds>> = {
  quizQuestionsPerDay: { min: 5, max: 20 },
  quizTimeLimitSeconds: { min: 30, max: 600 },
  quizPlaysPerDay: { min: 1, max: 20 },
  quizRetryPriceEtb: { min: 0, max: 100 },
};

const TEXT_LIMITS: Partial<Record<keyof AppSettings, number>> = {
  maintenanceMessage: 240,
  supportEmail: 120,
};

/** Clamps and coerces one incoming value, or throws for an unusable one. */
export function sanitizeSetting<K extends keyof AppSettings>(key: K, value: unknown): AppSettings[K] {
  const bounds = NUMBER_BOUNDS[key];
  if (bounds) {
    const number = Number(value);
    if (!Number.isFinite(number)) throw new Error(`${key} must be a number`);
    const rounded = Math.round(number);
    return Math.min(bounds.max, Math.max(bounds.min, rounded)) as AppSettings[K];
  }
  if (typeof value !== "string") throw new Error(`${key} must be text`);
  const limit = TEXT_LIMITS[key] ?? 200;
  return value.trim().slice(0, limit) as AppSettings[K];
}

/** Every setting, with defaults filled in for anything not stored yet. */
export async function getAppSettings(): Promise<AppSettings> {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: Object.values(SETTING_KEYS) } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const settings = { ...DEFAULT_SETTINGS };

  for (const key of Object.keys(SETTING_KEYS) as Array<keyof AppSettings>) {
    const stored = byKey.get(SETTING_KEYS[key]);
    if (stored === undefined) continue;
    try {
      (settings as unknown as Record<string, string | number>)[key] = sanitizeSetting(key, stored);
    } catch {
      // A malformed row keeps the default instead of breaking the quiz.
    }
  }
  return settings;
}

/** Writes one or more settings, returning the merged result. */
export async function saveAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const writes = (Object.keys(patch) as Array<keyof AppSettings>).map((key) => {
    const value = sanitizeSetting(key, patch[key]);
    return prisma.appSetting.upsert({
      where: { key: SETTING_KEYS[key] },
      create: { key: SETTING_KEYS[key], value: String(value) },
      update: { value: String(value) },
    });
  });
  await prisma.$transaction(writes);
  return getAppSettings();
}
