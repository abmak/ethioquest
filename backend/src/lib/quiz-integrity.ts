import type { Prisma } from "@prisma/client";

/**
 * Quiz integrity monitoring.
 *
 * Every completed play is investigated and stored as a report: how fast each
 * answer came in compared with the time needed to read the question, whether
 * the member left the challenge, pasted text or kept changing an answer, and
 * how the play compares with that member's own history. The result is a
 * 0-100 risk score, a level staff can filter on and the human-readable reasons
 * behind it, so an administrator can review a play and act on it.
 *
 * The client-reported part of the evidence is optional and treated as a
 * corroborating hint: a member can always withhold it, so the speed and history
 * checks are computed only from data the server already holds.
 */

export const INTEGRITY_LEVELS = ["CLEAR", "WATCH", "REVIEW", "HIGH"] as const;
export type IntegrityLevel = (typeof INTEGRITY_LEVELS)[number];

export interface RawInteraction {
  questionId: string;
  /** Milliseconds spent on the question. */
  ms?: number;
  /** How many times an option was picked or changed on this question. */
  changes?: number;
  /** Time the tab was hidden while this question was on screen. */
  hiddenMs?: number;
}

export interface RawTelemetry {
  focusLostCount?: number;
  focusLostMs?: number;
  pasteCount?: number;
  copyCount?: number;
  interactions?: RawInteraction[];
}

export interface IntegrityQuestion {
  id: string;
  prompt: string;
  type: string;
  correct: boolean;
}

export interface HistoryPlay {
  score: number;
  correctCount: number;
  totalQuestions: number;
  durationMs: number | null;
  completedAt: Date | null;
}

export interface IntegrityReason {
  code: string;
  label: string;
  detail: string;
  weight: number;
}

export interface IntegrityInteraction {
  questionId: string;
  prompt: string;
  ms: number | null;
  expectedMs: number;
  changes: number;
  hiddenMs: number;
  correct: boolean;
  flags: string[];
}

export interface IntegrityResult {
  score: number;
  level: IntegrityLevel;
  reasons: IntegrityReason[];
  interactions: IntegrityInteraction[];
}

/** Roughly 250 words a minute plus a moment to decide. */
function expectedAnswerMs(prompt: string, type: string): number {
  const words = prompt.trim().split(/\s+/).filter(Boolean).length;
  const base = words * 240 + 1200;
  // A matching question asks the member to pair several names.
  return type === "MATCHING" ? base + 4500 : base;
}

function levelFor(score: number): IntegrityLevel {
  if (score >= 70) return "HIGH";
  if (score >= 40) return "REVIEW";
  if (score >= 20) return "WATCH";
  return "CLEAR";
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = average(values);
  return Math.sqrt(average(values.map((value) => (value - mean) ** 2)));
}

/**
 * Scores one completed play. Deterministic: the same play and history always
 * give the same report, so a report saved at submit time matches what a staff
 * member would see if it were recomputed.
 */
export function assessQuizAttempt(input: {
  questions: IntegrityQuestion[];
  durationMs: number;
  score: number;
  telemetry?: RawTelemetry;
  history?: HistoryPlay[];
}): IntegrityResult {
  const { questions, durationMs, score, telemetry = {}, history = [] } = input;
  const total = Math.max(1, questions.length);
  const accuracy = (questions.filter((question) => question.correct).length / total) * 100;
  const reasons: IntegrityReason[] = [];

  const byId = new Map((telemetry.interactions ?? []).map((row) => [row.questionId, row]));
  const interactions: IntegrityInteraction[] = questions.map((question) => {
    const raw = byId.get(question.id);
    const expected = expectedAnswerMs(question.prompt, question.type);
    const ms = typeof raw?.ms === "number" ? Math.max(0, Math.min(raw.ms, 3_600_000)) : null;
    const hiddenMs = typeof raw?.hiddenMs === "number" ? Math.max(0, Math.min(raw.hiddenMs, 3_600_000)) : 0;
    const changes = typeof raw?.changes === "number" ? Math.max(0, Math.min(raw.changes, 1000)) : 0;
    const flags: string[] = [];
    if (question.correct && ms !== null && ms < expected * 0.45) flags.push("SUPERHUMAN");
    if (hiddenMs >= 2000) flags.push("LEFT_APP");
    if (changes >= 4) flags.push("CHURN");
    return { questionId: question.id, prompt: question.prompt, ms, expectedMs: expected, changes, hiddenMs, correct: question.correct, flags };
  });

  const timed = interactions.filter((row) => row.ms !== null) as Array<IntegrityInteraction & { ms: number }>;
  const avgMs = durationMs / total;

  // 1. Correct answers that landed faster than the question can be read.
  const superhuman = interactions.filter(
    (row) => row.correct && row.ms !== null && row.ms < row.expectedMs * 0.45,
  );
  if (superhuman.length >= 2) {
    const weight = Math.min(24, superhuman.length * 6);
    reasons.push({
      code: "SUPERHUMAN_SPEED",
      label: "Answers faster than reading",
      detail: `${superhuman.length} of ${total} correct answers were chosen in under half the time needed to read the question.`,
      weight,
    });
  }

  // 2. A near-perfect play finished very quickly as a whole.
  if (score >= 90 && avgMs < 4500) {
    reasons.push({
      code: "FAST_PERFECT",
      label: "Perfect play, minimal time",
      detail: `Scored ${score}/100 with an average of ${(avgMs / 1000).toFixed(1)}s per question.`,
      weight: 14,
    });
  }

  // 3. Leaving the challenge while it runs — the usual way to ask an AI tool.
  const focusLostCount = Math.max(0, Math.min(telemetry.focusLostCount ?? 0, 500));
  const focusLostMs = Math.max(0, Math.min(telemetry.focusLostMs ?? 0, 3_600_000));
  if (focusLostCount > 0) {
    const weight = Math.min(16, 6 + Math.floor(focusLostMs / 5000) * 2);
    reasons.push({
      code: "LEFT_CHALLENGE",
      label: "Left the challenge",
      detail: `The challenge screen lost focus ${focusLostCount} time${focusLostCount === 1 ? "" : "s"} for ${(focusLostMs / 1000).toFixed(0)}s in total.`,
      weight,
    });
  }

  // 4. Pasting or copying text mid-play is not part of answering.
  const pasteCount = Math.max(0, Math.min(telemetry.pasteCount ?? 0, 500));
  const copyCount = Math.max(0, Math.min(telemetry.copyCount ?? 0, 500));
  if (pasteCount > 0) {
    reasons.push({
      code: "PASTE",
      label: "Text pasted during play",
      detail: `${pasteCount} paste event${pasteCount === 1 ? " was" : "s were"} recorded while the challenge was running.`,
      weight: Math.min(22, 14 + (pasteCount - 1) * 3),
    });
  }
  if (copyCount > 0) {
    reasons.push({
      code: "COPY",
      label: "Question copied",
      detail: `${copyCount} copy event${copyCount === 1 ? " was" : "s were"} recorded while the challenge was running.`,
      weight: Math.min(12, 8 + (copyCount - 1) * 2),
    });
  }

  // 5. Repeatedly changing a correct answer hints at a second source giving it.
  const churn = interactions.filter((row) => row.correct && row.changes >= 4);
  if (churn.length > 0) {
    reasons.push({
      code: "ANSWER_CHURN",
      label: "Correct answer changed repeatedly",
      detail: `${churn.length} correct answer${churn.length === 1 ? " was" : "s were"} changed four or more times before being locked in.`,
      weight: Math.min(9, churn.length * 3),
    });
  }

  // 6. Machine-like pacing: every question answered in almost the same time.
  if (timed.length >= 6) {
    const spread = standardDeviation(timed.map((row) => row.ms));
    const mean = average(timed.map((row) => row.ms));
    if (spread < 700 && mean < 12_000) {
      reasons.push({
        code: "UNIFORM_PACING",
        label: "Uniform answer timing",
        detail: `All ${timed.length} timed answers took within ${Math.round(spread)}ms of each other (mean ${(mean / 1000).toFixed(1)}s).`,
        weight: 8,
      });
    }
  }

  // 7. A jump far above the member's own normal accuracy.
  const previous = history.filter((play) => play.completedAt);
  if (previous.length >= 3) {
    const priorAccuracy =
      previous.reduce((sum, play) => sum + play.correctCount / Math.max(1, play.totalQuestions), 0) / previous.length * 100;
    const priorScore = average(previous.map((play) => play.score));
    if (accuracy >= 85 && priorAccuracy <= 55 && score >= 80) {
      reasons.push({
        code: "ACCURACY_JUMP",
        label: "Sudden jump in accuracy",
        detail: `This play scored ${score}/100 (${Math.round(accuracy)}% correct) while this member's previous plays averaged ${Math.round(priorAccuracy)}% correct (${Math.round(priorScore)} points).`,
        weight: 12,
      });
    }
  }

  // 8. Several perfect plays in the last week, a retry pattern used to farm prizes.
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const perfectRecently = previous.filter(
    (play) => play.score >= 90 && (play.completedAt?.getTime() ?? 0) >= weekAgo,
  ).length;
  if (score >= 90 && perfectRecently >= 2) {
    reasons.push({
      code: "REPEAT_PERFECT",
      label: "Repeated perfect plays",
      detail: `${perfectRecently} other plays in the last seven days also scored 90 or more.`,
      weight: 8,
    });
  }

  const rawScore = reasons.reduce((sum, reason) => sum + reason.weight, 0);
  const riskScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  return {
    score: riskScore,
    level: levelFor(riskScore),
    reasons: reasons.sort((a, b) => b.weight - a.weight),
    interactions,
  };
}

/** JSON-safe payload for the report's raw evidence column. */
export function sanitizedTelemetry(telemetry: RawTelemetry | undefined): Prisma.InputJsonValue {
  return {
    focusLostCount: Math.max(0, Math.min(telemetry?.focusLostCount ?? 0, 500)),
    focusLostMs: Math.max(0, Math.min(telemetry?.focusLostMs ?? 0, 3_600_000)),
    pasteCount: Math.max(0, Math.min(telemetry?.pasteCount ?? 0, 500)),
    copyCount: Math.max(0, Math.min(telemetry?.copyCount ?? 0, 500)),
    interactions: (telemetry?.interactions ?? []).slice(0, 20).map((row) => ({
      questionId: row.questionId,
      ms: Math.max(0, Math.min(row.ms ?? 0, 3_600_000)),
      changes: Math.max(0, Math.min(row.changes ?? 0, 1000)),
      hiddenMs: Math.max(0, Math.min(row.hiddenMs ?? 0, 3_600_000)),
    })),
  };
}
