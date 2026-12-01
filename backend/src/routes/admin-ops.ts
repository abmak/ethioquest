import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { requirePermission } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { recordAudit } from "../lib/audit";
import { roleExists } from "../lib/permissions";
import { getAppSettings, saveAppSettings, type AppSettings } from "../lib/settings";
import { notifyMany } from "../lib/notify";

/**
 * Operator surfaces added after the first console release: announcements,
 * app settings, staff sign-in security, growth analytics, question quality and
 * bulk member operations. Mounted on adminRouter, so every route still names
 * the capability it needs.
 */
export const adminOpsRouter = Router();

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

const announcementSchema = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(2000),
  audience: z.enum(["EVERYONE", "MEMBERS", "STAFF", "REGION"]).default("EVERYONE"),
  region: z.string().trim().max(60).optional().nullable(),
});

/** Every announcement with how many members have dismissed it. */
adminOpsRouter.get(
  "/announcements",
  requirePermission("announcements.manage"),
  asyncHandler(async (_req, res) => {
    const [announcements, reads] = await Promise.all([
      prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      prisma.announcementRead.groupBy({ by: ["announcementId"], _count: { _all: true } }),
    ]);
    const readBy = new Map(reads.map((row) => [row.announcementId, row._count._all]));
    res.json({
      announcements: announcements.map((row) => ({ ...row, readCount: readBy.get(row.id) ?? 0 })),
    });
  }),
);

/** Publishes one message. It appears in-app for its audience on the next load. */
adminOpsRouter.post(
  "/announcements",
  requirePermission("announcements.manage"),
  validate(announcementSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof announcementSchema>;
    if (input.audience === "REGION" && !input.region) {
      throw ApiError.badRequest("Choose the region this announcement is for");
    }
    const author = req.userId
      ? await prisma.user.findUnique({ where: { id: req.userId }, select: { displayName: true } })
      : null;

    const announcement = await prisma.announcement.create({
      data: {
        title: input.title,
        body: input.body,
        audience: input.audience,
        region: input.audience === "REGION" ? input.region ?? null : null,
        createdById: req.userId ?? null,
        createdByName: author?.displayName ?? "Staff",
      },
    });
    // Alert the announcement's audience in the bell (and by push, when set up).
    const staffRoles = await prisma.role.findMany({
      where: { permissions: { isEmpty: false }, name: { not: "USER" } },
      select: { name: true },
    });
    const staffRoleNames = staffRoles.map((role) => role.name);
    const recipients = await prisma.user.findMany({
      where: {
        banned: false,
        ...(input.audience === "STAFF"
          ? { role: { in: staffRoleNames } }
          : input.audience === "MEMBERS"
            ? { role: { notIn: staffRoleNames } }
            : input.audience === "REGION"
              ? { region: input.region ?? "" }
              : {}),
      },
      select: { id: true },
      take: 1000,
    });
    await notifyMany(
      recipients.map((recipient) => ({
        userId: recipient.id,
        actorId: req.userId ?? null,
        kind: "SYSTEM" as const,
        title: `Announcement: ${announcement.title}`,
        body: announcement.body.slice(0, 180),
        link: "/quiz",
      })),
    );

    await recordAudit(req, {
      action: "announcement.publish",
      targetType: "announcement",
      targetId: announcement.id,
      detail: { title: announcement.title, audience: announcement.audience, region: announcement.region },
    });
    res.status(201).json({ announcement });
  }),
);

adminOpsRouter.delete(
  "/announcements/:id",
  requirePermission("announcements.manage"),
  asyncHandler(async (req, res) => {
    const announcement = await prisma.announcement.findUnique({ where: { id: req.params.id } });
    if (!announcement) throw ApiError.notFound("Announcement not found");

    await prisma.announcement.delete({ where: { id: announcement.id } });
    await recordAudit(req, {
      action: "announcement.delete",
      targetType: "announcement",
      targetId: announcement.id,
      detail: { title: announcement.title },
    });
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// App settings
// ---------------------------------------------------------------------------

adminOpsRouter.get(
  "/settings",
  requirePermission("settings.manage"),
  asyncHandler(async (_req, res) => {
    res.json({ settings: await getAppSettings() });
  }),
);

const settingsSchema = z
  .object({
    quizQuestionsPerDay: z.number().int().min(5).max(20).optional(),
    quizTimeLimitSeconds: z.number().int().min(30).max(600).optional(),
    quizPlaysPerDay: z.number().int().min(1).max(20).optional(),
    quizRetryPriceEtb: z.number().int().min(0).max(100).optional(),
    maintenanceMessage: z.string().trim().max(240).optional(),
    supportEmail: z.string().trim().max(120).optional(),
  })
  .strict();

/** Changes quiz limits, the retry price and the service message. */
adminOpsRouter.put(
  "/settings",
  requirePermission("settings.manage"),
  validate(settingsSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as Partial<AppSettings>;
    if (Object.keys(input).length === 0) throw ApiError.badRequest("Nothing to change");

    const before = await getAppSettings();
    const settings = await saveAppSettings(input);
    await recordAudit(req, {
      action: "settings.update",
      targetType: "settings",
      detail: { before, after: settings } as unknown as Prisma.InputJsonValue,
    });
    res.json({ settings });
  }),
);

// ---------------------------------------------------------------------------
// Staff sign-in security
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

/** Staff accounts with their last sign-in, recent failures and session state. */
adminOpsRouter.get(
  "/security",
  requirePermission("security.manage"),
  asyncHandler(async (_req, res) => {
    const roles = await prisma.role.findMany({
      // The built-in member role never counts as staff, even if a legacy row
      // still carries old capability keys.
      where: { permissions: { isEmpty: false }, name: { not: "USER" } },
      select: { name: true, label: true },
    });
    const roleNames = roles.map((role) => role.name);
    const since = new Date(Date.now() - DAY_MS);

    const [staff, logins, failures, events] = await Promise.all([
      prisma.user.findMany({
        where: { role: { in: roleNames } },
        select: {
          id: true,
          email: true,
          username: true,
          displayName: true,
          role: true,
          banned: true,
          sessionEpoch: true,
          createdAt: true,
        },
        orderBy: { displayName: "asc" },
      }),
      prisma.authEvent.findMany({
        where: { kind: "LOGIN" },
        orderBy: { createdAt: "desc" },
        take: 300,
        select: { userId: true, email: true, createdAt: true },
      }),
      prisma.authEvent.findMany({
        where: { kind: "LOGIN_FAILED", createdAt: { gte: since } },
        select: { email: true },
      }),
      prisma.authEvent.findMany({ orderBy: { createdAt: "desc" }, take: 60 }),
    ]);

    const roleLabel = new Map(roles.map((role) => [role.name, role.label]));
    const lastLogin = new Map<string, Date>();
    for (const login of logins) {
      if (login.userId && !lastLogin.has(login.userId)) lastLogin.set(login.userId, login.createdAt);
    }
    const failedByEmail = new Map<string, number>();
    for (const failure of failures) {
      failedByEmail.set(failure.email, (failedByEmail.get(failure.email) ?? 0) + 1);
    }

    res.json({
      staff: staff.map((member) => ({
        ...member,
        roleLabel: roleLabel.get(member.role) ?? member.role,
        lastLoginAt: lastLogin.get(member.id) ?? null,
        failed24h: failedByEmail.get(member.email) ?? 0,
      })),
      events,
      summary: {
        staff: staff.length,
        failed24h: failures.length,
        signedIn24h: logins.filter((login) => login.createdAt >= since).length,
      },
    });
  }),
);

/** Ends every session a staff account has by bumping its epoch. */
adminOpsRouter.post(
  "/security/users/:id/signout",
  requirePermission("security.manage"),
  asyncHandler(async (req, res) => {
    if (req.params.id === req.userId) {
      throw ApiError.badRequest("Use Sign out in the header to end your own session");
    }
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, email: true, displayName: true, sessionEpoch: true },
    });
    if (!user) throw ApiError.notFound("Member not found");

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { sessionEpoch: { increment: 1 } },
      select: { sessionEpoch: true },
    });
    await prisma.authEvent
      .create({
        data: {
          userId: user.id,
          email: user.email,
          kind: "FORCED_SIGNOUT",
          ip: req.ip ? String(req.ip).slice(0, 60) : null,
          userAgent: "staff console",
        },
      })
      .catch(() => undefined);
    await recordAudit(req, {
      action: "security.signout",
      targetType: "user",
      targetId: user.id,
      detail: { displayName: user.displayName, sessions: updated.sessionEpoch },
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------------------
// Growth, funnel and retention
// ---------------------------------------------------------------------------

const EAT = "Africa/Addis_Ababa";

function eatDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: EAT,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS);
}

/** Counts and rates for staff: daily growth, the play funnel and retention. */
adminOpsRouter.get(
  "/analytics",
  requirePermission("analytics.view"),
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const since28 = new Date(now.getTime() - 28 * DAY_MS);
    const today = eatDay(now);

    const [totalMembers, newMembers, plays, playCounts, recentSignups, regions] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: since28 } } }),
      prisma.quizAttempt.findMany({
        where: { completedAt: { not: null } },
        select: { userId: true, day: true },
        orderBy: { completedAt: "desc" },
        take: 20_000,
      }),
      prisma.quizAttempt.groupBy({
        by: ["userId"],
        where: { completedAt: { not: null } },
        _count: { _all: true },
      }),
      prisma.user.findMany({ where: { createdAt: { gte: since28 } }, select: { createdAt: true } }),
      prisma.user.groupBy({ by: ["region"], _count: { _all: true } }),
    ]);

    const activeWithin = (days: number) => {
      const cutoff = eatDay(new Date(now.getTime() - days * DAY_MS));
      return new Set(plays.filter((play) => play.day >= cutoff).map((play) => play.userId)).size;
    };

    const signupByDay = new Map<string, number>();
    for (const member of recentSignups) {
      const day = eatDay(member.createdAt);
      signupByDay.set(day, (signupByDay.get(day) ?? 0) + 1);
    }
    const signups: { day: string; count: number }[] = [];
    for (let offset = 27; offset >= 0; offset -= 1) {
      const day = eatDay(new Date(now.getTime() - offset * DAY_MS));
      signups.push({ day, count: signupByDay.get(day) ?? 0 });
    }

    // A member's first play day, then whether they came back on or after day N.
    const daysByUser = new Map<string, Set<string>>();
    for (const play of plays) {
      const set = daysByUser.get(play.userId) ?? new Set<string>();
      set.add(play.day);
      daysByUser.set(play.userId, set);
    }
    const retentionFor = (n: number) => {
      let eligible = 0;
      let returned = 0;
      for (const days of daysByUser.values()) {
        const first = [...days].sort()[0];
        if (!first || daysBetween(first, today) < n) continue;
        eligible += 1;
        if ([...days].some((day) => daysBetween(first, day) >= n)) returned += 1;
      }
      return { eligible, returned, rate: eligible === 0 ? 0 : Math.round((returned / eligible) * 100) };
    };

    const withOne = playCounts.length;
    const withTwo = playCounts.filter((row) => row._count._all >= 2).length;
    const withFive = playCounts.filter((row) => row._count._all >= 5).length;

    res.json({
      summary: {
        totalMembers,
        newMembers30d: newMembers,
        activeToday: activeWithin(0),
        active7d: activeWithin(6),
        active30d: activeWithin(29),
        plays28d: plays.filter((play) => play.day >= eatDay(since28)).length,
        completionRate: totalMembers === 0 ? 0 : Math.round((withOne / totalMembers) * 100),
      },
      signups,
      funnel: [
        { step: "Joined", count: totalMembers },
        { step: "First play", count: withOne },
        { step: "Second play", count: withTwo },
        { step: "Five plays", count: withFive },
      ],
      retention: { d1: retentionFor(1), d7: retentionFor(7), d30: retentionFor(30) },
      regions: regions
        .map((row) => ({ region: row.region || "Unknown", count: row._count._all }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
    });
  }),
);

// ---------------------------------------------------------------------------
// Question quality
// ---------------------------------------------------------------------------

const qualityQuery = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
  limit: z.coerce.number().int().min(10).max(60).default(30),
});

/**
 * Per-question service and accuracy over the recent window. A question almost
 * everyone gets right gives no signal; one almost nobody gets right is either
 * broken or unfair. Both are worth a look before they keep appearing.
 */
adminOpsRouter.get(
  "/question-quality",
  requirePermission("quiz.questions"),
  asyncHandler(async (req, res) => {
    const { days, limit } = qualityQuery.parse(req.query);
    const since = new Date(Date.now() - days * DAY_MS);

    const [attempts, bankTotal, bankActive] = await Promise.all([
      prisma.quizAttempt.findMany({
        where: { completedAt: { gte: since } },
        select: { answers: true },
        orderBy: { completedAt: "desc" },
        take: 3000,
      }),
      prisma.quizQuestion.count(),
      prisma.quizQuestion.count({ where: { active: true } }),
    ]);

    type Stat = { served: number; correct: number };
    const stats = new Map<string, Stat>();
    for (const attempt of attempts) {
      const rows = Array.isArray(attempt.answers)
        ? (attempt.answers as Array<{ questionId?: string; correct?: boolean }>)
        : [];
      for (const row of rows) {
        if (!row.questionId) continue;
        const stat = stats.get(row.questionId) ?? { served: 0, correct: 0 };
        stat.served += 1;
        if (row.correct) stat.correct += 1;
        stats.set(row.questionId, stat);
      }
    }

    const ranked = [...stats.entries()].sort((a, b) => b[1].served - a[1].served).slice(0, limit);
    const questions = await prisma.quizQuestion.findMany({
      where: { id: { in: ranked.map(([id]) => id) } },
      select: {
        id: true,
        key: true,
        prompt: true,
        category: true,
        difficulty: true,
        type: true,
        active: true,
      },
    });
    const byId = new Map(questions.map((question) => [question.id, question]));

    const rows = ranked.flatMap(([id, stat]) => {
      const question = byId.get(id);
      if (!question) return [];
      const accuracy = Math.round((stat.correct / stat.served) * 100);
      const verdict =
        accuracy >= 95 && stat.served >= 10
          ? "TOO_EASY"
          : accuracy <= 25 && stat.served >= 10
            ? "TOO_HARD"
            : "BALANCED";
      return [{ ...question, served: stat.served, correct: stat.correct, accuracy, verdict }];
    });

    const totalServed = rows.reduce((sum, row) => sum + row.served, 0);
    const totalCorrect = rows.reduce((sum, row) => sum + row.correct, 0);
    res.json({
      days,
      summary: {
        bankTotal,
        bankActive,
        servedQuestions: stats.size,
        answers: totalServed,
        accuracy: totalServed === 0 ? 0 : Math.round((totalCorrect / totalServed) * 100),
        tooEasy: rows.filter((row) => row.verdict === "TOO_EASY").length,
        tooHard: rows.filter((row) => row.verdict === "TOO_HARD").length,
      },
      questions: rows,
    });
  }),
);

// ---------------------------------------------------------------------------
// Bulk members and CSV export
// ---------------------------------------------------------------------------

const bulkSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
  action: z.enum(["suspend", "restore", "role"]),
  role: z.string().trim().min(1).max(40).optional(),
});

/** Applies one decision to a selection of members. The caller is never changed. */
adminOpsRouter.patch(
  "/users/bulk",
  requirePermission("members.manage"),
  validate(bulkSchema),
  asyncHandler(async (req, res) => {
    const { ids, action, role } = req.body as z.infer<typeof bulkSchema>;
    if (action === "role") {
      if (!role) throw ApiError.badRequest("Choose the role to assign");
      if (!(await roleExists(role))) throw ApiError.badRequest("That role does not exist");
    }

    const targets = ids.filter((id) => id !== req.userId);
    if (targets.length === 0) throw ApiError.badRequest("Choose at least one other member");

    const where = { id: { in: targets } };
    if (action === "role") {
      await prisma.user.updateMany({ where, data: { role: role! } });
    } else {
      await prisma.user.updateMany({ where, data: { banned: action === "suspend" } });
    }
    await recordAudit(req, {
      action: `member.bulk_${action}`,
      targetType: "user",
      detail: { count: targets.length, ids: targets.slice(0, 100), role: role ?? null },
    });
    res.json({ updated: targets.length });
  }),
);

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The current member filter as a CSV file, matching what the console shows. */
adminOpsRouter.get(
  "/users/export",
  requirePermission("members.view"),
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const filter = ["all", "banned", "staff"].includes(String(req.query.filter))
      ? String(req.query.filter)
      : "all";

    const where: Prisma.UserWhereInput = {
      ...(filter === "banned" ? { banned: true } : {}),
      ...(filter === "staff" ? { role: { not: "USER" } } : {}),
      ...(q
        ? {
            OR: [
              { displayName: { contains: q, mode: "insensitive" } },
              { username: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5000,
      select: {
        id: true,
        displayName: true,
        username: true,
        email: true,
        role: true,
        region: true,
        banned: true,
        createdAt: true,
        _count: { select: { attempts: true, experiences: true, followers: true } },
      },
    });

    const header = [
      "id",
      "displayName",
      "username",
      "email",
      "role",
      "region",
      "suspended",
      "joined",
      "quizPlays",
      "stories",
      "followers",
    ];
    const lines = [header.join(",")];
    for (const user of users) {
      lines.push(
        [
          user.id,
          user.displayName,
          user.username,
          user.email,
          user.role,
          user.region ?? "",
          user.banned ? "yes" : "no",
          user.createdAt.toISOString().slice(0, 10),
          user._count.attempts,
          user._count.experiences,
          user._count.followers,
        ]
          .map(csvCell)
          .join(","),
      );
    }

    res
      .type("text/csv")
      .setHeader("Content-Disposition", 'attachment; filename="members.csv"')
      .send(lines.join("\n"));
  }),
);
