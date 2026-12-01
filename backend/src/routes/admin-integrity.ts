import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { requirePermission } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { recordAudit } from "../lib/audit";
import { permissionsForRole } from "../lib/permissions";

/**
 * Quiz integrity desk. Every completed play has a stored investigation report
 * (risk score, level, findings and the per-question interaction record); this
 * router lists them for staff and records the decision they take.
 *
 * Mounted on adminRouter after requireAuth.
 */
export const adminIntegrityRouter = Router();

const statusSchema = z.enum(["OPEN", "CLEARED", "CONFIRMED"]);

const listQuery = z.object({
  level: z.enum(["ALL", "CLEAR", "WATCH", "REVIEW", "HIGH"]).catch("ALL"),
  status: z.enum(["ALL", "OPEN", "CLEARED", "CONFIRMED"]).catch("ALL"),
  day: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  q: z.string().trim().max(120).optional().catch(undefined),
});

function baseWhere(day: string | undefined, q: string | undefined): Prisma.QuizIntegrityReportWhereInput {
  return {
    ...(day ? { day } : {}),
    ...(q
      ? {
          user: {
            is: {
              OR: [
                { displayName: { contains: q, mode: "insensitive" } },
                { username: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        }
      : {}),
  };
}

/**
 * Investigations, worst risk first. The summary counts ignore the level and
 * status filters (but respect the day and search), so the tiles still show the
 * shape of the whole queue while a filter is applied.
 */
adminIntegrityRouter.get(
  "/integrity",
  requirePermission("quiz.integrity"),
  asyncHandler(async (req, res) => {
    const query = listQuery.safeParse(req.query);
    const { level, status, day, q } = query.success ? query.data : { level: "ALL", status: "ALL", day: undefined, q: undefined };
    const where: Prisma.QuizIntegrityReportWhereInput = {
      ...baseWhere(day, q),
      ...(level === "ALL" ? {} : { level }),
      ...(status === "ALL" ? {} : { status }),
    };

    const [reports, byLevel, byStatus] = await Promise.all([
      prisma.quizIntegrityReport.findMany({
        where,
        orderBy: [{ riskScore: "desc" }, { createdAt: "desc" }],
        take: 60,
        include: {
          user: { select: { username: true, displayName: true, email: true, banned: true, region: true } },
          attempt: {
            select: {
              playIndex: true,
              score: true,
              correctCount: true,
              totalQuestions: true,
              durationMs: true,
              completedAt: true,
            },
          },
        },
      }),
      prisma.quizIntegrityReport.groupBy({
        by: ["level"],
        where: baseWhere(day, q),
        _count: { _all: true },
      }),
      prisma.quizIntegrityReport.groupBy({
        by: ["status"],
        where: baseWhere(day, q),
        _count: { _all: true },
      }),
    ]);

    const levels = { CLEAR: 0, WATCH: 0, REVIEW: 0, HIGH: 0 };
    for (const row of byLevel) {
      if (row.level in levels) levels[row.level as keyof typeof levels] = row._count._all;
    }
    const statuses = { OPEN: 0, CLEARED: 0, CONFIRMED: 0 };
    for (const row of byStatus) {
      if (row.status in statuses) statuses[row.status as keyof typeof statuses] = row._count._all;
    }

    res.json({
      filters: { level, status, day: day ?? "", q: q ?? "" },
      summary: {
        total: levels.CLEAR + levels.WATCH + levels.REVIEW + levels.HIGH,
        levels,
        statuses,
        // Plays that deserve a look and have not been decided yet.
        attention: Math.max(0, levels.WATCH + levels.REVIEW + levels.HIGH - statuses.CLEARED - statuses.CONFIRMED),
      },
      entries: reports.map((report) => ({
        attemptId: report.attemptId,
        userId: report.userId,
        day: report.day,
        playIndex: report.attempt.playIndex,
        riskScore: report.riskScore,
        level: report.level,
        status: report.status,
        note: report.note,
        reviewedAt: report.reviewedAt,
        reviewedBy: report.reviewedBy,
        createdAt: report.createdAt,
        score: report.attempt.score,
        correctCount: report.attempt.correctCount,
        totalQuestions: report.attempt.totalQuestions,
        durationMs: report.attempt.durationMs,
        completedAt: report.attempt.completedAt,
        user: report.user,
        reasons: report.reasons,
        interactions: report.interactions,
        signals: report.signals,
      })),
    });
  }),
);

const reviewSchema = z.object({
  status: statusSchema,
  note: z.string().trim().max(500).nullish(),
  /** Ban the member's account as part of the decision. */
  suspendMember: z.boolean().optional(),
  /** Zero the play's points so it drops out of the leaderboard and prizes. */
  voidAttempt: z.boolean().optional(),
});

/**
 * Records the staff decision on one investigation, with two optional actions:
 * suspending the member and voiding the play. Both are audited separately so
 * the trail names the action that was actually taken.
 */
adminIntegrityRouter.patch(
  "/integrity/:attemptId",
  requirePermission("quiz.integrity"),
  validate(reviewSchema),
  asyncHandler(async (req, res) => {
    const report = await prisma.quizIntegrityReport.findUnique({
      where: { attemptId: req.params.attemptId },
      include: {
        user: { select: { id: true, username: true, banned: true } },
        attempt: { select: { id: true, score: true } },
      },
    });
    if (!report) throw ApiError.notFound("Integrity report not found");

    const input = req.body as z.infer<typeof reviewSchema>;
    if ((input.suspendMember || input.voidAttempt) && input.status !== "CONFIRMED") {
      throw ApiError.badRequest("Confirm the finding before suspending the member or voiding the play");
    }
    if (input.suspendMember || input.voidAttempt) {
      const permissions = await permissionsForRole(req.userRole ?? "");
      if (!permissions.includes("members.manage")) {
        throw ApiError.forbidden("Your role cannot suspend members or void plays");
      }
    }
    if (input.suspendMember) {
      if (report.userId === req.userId) throw ApiError.badRequest("You cannot suspend your own account");
    }

    const actor = req.userId
      ? await prisma.user.findUnique({ where: { id: req.userId }, select: { displayName: true } })
      : null;

    await prisma.quizIntegrityReport.update({
      where: { id: report.id },
      data: {
        status: input.status,
        note: input.note?.trim() || null,
        reviewedAt: new Date(),
        reviewedById: req.userId ?? null,
        reviewedBy: actor?.displayName ?? "Staff",
      },
    });

    if (input.suspendMember && !report.user.banned) {
      await prisma.user.update({ where: { id: report.userId }, data: { banned: true } });
      await recordAudit(req, {
        action: "member.suspend",
        targetType: "user",
        targetId: report.userId,
        detail: {
          username: report.user.username,
          reason: "quiz integrity",
          attemptId: report.attemptId,
          riskScore: report.riskScore,
        },
      });
    }

    if (input.voidAttempt && report.attempt.score !== 0) {
      await prisma.quizAttempt.update({
        where: { id: report.attempt.id },
        data: { score: 0, correctCount: 0 },
      });
      await recordAudit(req, {
        action: "attempt.void",
        targetType: "quizAttempt",
        targetId: report.attempt.id,
        detail: { userId: report.userId, fromScore: report.attempt.score, reason: "quiz integrity" },
      });
    }

    await recordAudit(req, {
      action: "integrity.review",
      targetType: "quizIntegrityReport",
      targetId: report.id,
      detail: {
        attemptId: report.attemptId,
        userId: report.userId,
        level: report.level,
        riskScore: report.riskScore,
        status: input.status,
        note: input.note?.trim() || null,
        suspendMember: Boolean(input.suspendMember),
        voidAttempt: Boolean(input.voidAttempt),
      },
    });

    res.json({
      ok: true,
      status: input.status,
      suspended: Boolean(input.suspendMember && !report.user.banned),
      voided: Boolean(input.voidAttempt && report.attempt.score !== 0),
    });
  }),
);

// ---------------------------------------------------------------------------
// Member risk profile
// ---------------------------------------------------------------------------

/**
 * Accounts worth a second look. Each play is investigated on its own, so a
 * member who cheats a little every day can look unremarkable play by play;
 * grouping their reports makes that pattern visible in one place.
 */
adminIntegrityRouter.get(
  "/integrity/members",
  requirePermission("quiz.integrity"),
  asyncHandler(async (_req, res) => {
    const days = 90;
    const since = new Date(Date.now() - days * 86_400_000);

    const groups = await prisma.quizIntegrityReport.groupBy({
      by: ["userId", "level"],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
      _max: { riskScore: true, createdAt: true },
    });

    type Bucket = {
      levels: Record<string, number>;
      maxRisk: number;
      lastAt: Date | null;
      total: number;
    };
    const byUser = new Map<string, Bucket>();
    for (const row of groups) {
      const bucket = byUser.get(row.userId) ?? { levels: {}, maxRisk: 0, lastAt: null, total: 0 };
      bucket.levels[row.level] = (bucket.levels[row.level] ?? 0) + row._count._all;
      bucket.total += row._count._all;
      bucket.maxRisk = Math.max(bucket.maxRisk, row._max.riskScore ?? 0);
      const last = row._max.createdAt;
      if (last && (!bucket.lastAt || last > bucket.lastAt)) bucket.lastAt = last;
      byUser.set(row.userId, bucket);
    }

    const ranked = [...byUser.entries()]
      .map(([userId, bucket]) => ({
        userId,
        ...bucket,
        // Repeat findings weigh more than one bad play: a member with five
        // reviews is a pattern, not a bad afternoon.
        triage:
          (bucket.levels.HIGH ?? 0) * 50 +
          (bucket.levels.REVIEW ?? 0) * 15 +
          (bucket.levels.WATCH ?? 0) * 5 +
          bucket.maxRisk,
      }))
      .filter((row) => (row.levels.HIGH ?? 0) + (row.levels.REVIEW ?? 0) + (row.levels.WATCH ?? 0) > 0)
      .sort((a, b) => b.triage - a.triage)
      .slice(0, 30);

    const users = await prisma.user.findMany({
      where: { id: { in: ranked.map((row) => row.userId) } },
      select: {
        id: true,
        username: true,
        displayName: true,
        email: true,
        region: true,
        banned: true,
        _count: { select: { attempts: true } },
      },
    });
    const byId = new Map(users.map((user) => [user.id, user]));

    res.json({
      days,
      members: ranked.flatMap((row) => {
        const user = byId.get(row.userId);
        if (!user) return [];
        return [
          {
            userId: row.userId,
            triage: row.triage,
            maxRisk: row.maxRisk,
            total: row.total,
            levels: {
              HIGH: row.levels.HIGH ?? 0,
              REVIEW: row.levels.REVIEW ?? 0,
              WATCH: row.levels.WATCH ?? 0,
              CLEAR: row.levels.CLEAR ?? 0,
            },
            lastAt: row.lastAt,
            user: {
              username: user.username,
              displayName: user.displayName,
              email: user.email,
              region: user.region,
              banned: user.banned,
              attempts: user._count.attempts,
            },
          },
        ];
      }),
    });
  }),
);

export { statusSchema };
