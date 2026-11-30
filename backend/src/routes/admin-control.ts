import { randomUUID } from "node:crypto";
import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z, type ZodTypeAny } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { requirePermission } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { recordAudit } from "../lib/audit";

/**
 * Member control, the quiz question pool and content moderation. Mounted on
 * adminRouter after requireAuth, so every route still names its capability.
 */
export const adminControlRouter = Router();

/**
 * Query strings are read-only in Express 4, so filters are parsed here rather
 * than through the body middleware.
 */
function parseQuery<T extends ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw ApiError.badRequest("Please check the filters and try again.");
  return result.data;
}

// ---------------------------------------------------------------------------
// One member in full
// ---------------------------------------------------------------------------

/** Profile, activity counters and the recent trail for a single member. */
adminControlRouter.get(
  "/users/:id",
  requirePermission("members.view"),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        role: true,
        region: true,
        bio: true,
        avatarUrl: true,
        banned: true,
        createdAt: true,
        updatedAt: true,
        passwordChangedAt: true,
        _count: {
          select: {
            experiences: true,
            experienceComments: true,
            attempts: true,
            quizPayments: true,
            followers: true,
            following: true,
            messagesSent: true,
          },
        },
      },
    });
    if (!user) throw ApiError.notFound("User not found");

    const [attempts, payments, stories, score, paid, lastAttempt] = await Promise.all([
      prisma.quizAttempt.findMany({
        where: { userId: user.id },
        orderBy: { startedAt: "desc" },
        take: 12,
        select: {
          id: true,
          day: true,
          playIndex: true,
          score: true,
          correctCount: true,
          totalQuestions: true,
          completedAt: true,
          paid: true,
        },
      }),
      prisma.quizPayment.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 12,
        select: { id: true, day: true, amountEtb: true, method: true, reference: true, status: true, createdAt: true },
      }),
      prisma.experiencePost.findMany({
        where: { authorId: user.id },
        orderBy: { createdAt: "desc" },
        take: 12,
        select: { id: true, title: true, likeCount: true, commentCount: true, createdAt: true, deletedAt: true },
      }),
      prisma.quizAttempt.aggregate({
        where: { userId: user.id, completedAt: { not: null } },
        _max: { score: true },
        _sum: { score: true },
        _count: { _all: true },
      }),
      prisma.quizPayment.aggregate({
        where: { userId: user.id, status: "CONFIRMED" },
        _sum: { amountEtb: true },
        _count: { _all: true },
      }),
      prisma.quizAttempt.findFirst({
        where: { userId: user.id, completedAt: { not: null } },
        orderBy: { completedAt: "desc" },
        select: { completedAt: true },
      }),
    ]);

    const { _count, ...profile } = user;
    res.json({
      user: {
        ...profile,
        stories: _count.experiences,
        comments: _count.experienceComments,
        attempts: _count.attempts,
        payments: _count.quizPayments,
        followers: _count.followers,
        following: _count.following,
        messagesSent: _count.messagesSent,
      },
      stats: {
        bestScore: score._max.score ?? 0,
        totalPoints: score._sum.score ?? 0,
        completedPlays: score._count._all,
        paidEtb: paid._sum.amountEtb ?? 0,
        paidRetries: paid._count._all,
        lastPlayAt: lastAttempt?.completedAt ?? null,
      },
      attempts,
      payments,
      stories,
    });
  }),
);

const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(24)
    .regex(/^[a-z0-9_]+$/, "Use letters, numbers and underscores")
    .optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  region: z.string().trim().max(80).nullish(),
  bio: z.string().trim().max(600).nullish(),
});

/** Corrects a member's identity fields; role and suspension have their own routes. */
adminControlRouter.patch(
  "/users/:id",
  requirePermission("members.manage"),
  validate(profileSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof profileSchema>;
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw ApiError.notFound("User not found");

    if (input.email && input.email !== user.email) {
      const clash = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
      if (clash) throw ApiError.conflict("Another account already uses that email");
    }
    if (input.username && input.username !== user.username) {
      const clash = await prisma.user.findUnique({ where: { username: input.username }, select: { id: true } });
      if (clash) throw ApiError.conflict("That username is taken");
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
        ...(input.username === undefined ? {} : { username: input.username }),
        ...(input.email === undefined ? {} : { email: input.email }),
        ...(input.region === undefined ? {} : { region: input.region || null }),
        ...(input.bio === undefined ? {} : { bio: input.bio || null }),
      },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        role: true,
        region: true,
        banned: true,
        avatarUrl: true,
        createdAt: true,
      },
    });
    await recordAudit(req, {
      action: "member.update",
      targetType: "user",
      targetId: user.id,
      detail: { fields: Object.keys(input) },
    });
    res.json({ user: updated });
  }),
);

const passwordSchema = z.object({ password: z.string().min(8).max(128) });

/**
 * Sets a temporary password for a member. Bumping passwordChangedAt signs the
 * member out everywhere, so the new password is required on the next request.
 */
adminControlRouter.post(
  "/users/:id/password",
  requirePermission("members.manage"),
  validate(passwordSchema),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, username: true } });
    if (!user) throw ApiError.notFound("User not found");
    const { password } = req.body as z.infer<typeof passwordSchema>;

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(password, 12), passwordChangedAt: new Date() },
    });
    await recordAudit(req, {
      action: "member.password",
      targetType: "user",
      targetId: user.id,
      detail: { username: user.username },
    });
    res.json({ ok: true });
  }),
);

/** Removes an account and, by cascade, its plays, payments, stories and chats. */
adminControlRouter.delete(
  "/users/:id",
  requirePermission("members.manage"),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw ApiError.notFound("User not found");
    if (user.id === req.userId) throw ApiError.badRequest("You cannot delete your own account");
    if (user.role === "ADMIN") {
      const admins = await prisma.user.count({ where: { role: "ADMIN" } });
      if (admins <= 1) throw ApiError.badRequest("The last administrator cannot be deleted");
    }

    await recordAudit(req, {
      action: "member.delete",
      targetType: "user",
      targetId: user.id,
      detail: { email: user.email, username: user.username, role: user.role },
    });
    await prisma.user.delete({ where: { id: user.id } });
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Quiz question pool
// ---------------------------------------------------------------------------

const questionTypes = ["CHOICE", "TRUE_FALSE", "MATCHING", "IMAGE"] as const;
const difficultyLevels = ["EASY", "MEDIUM", "HARD"] as const;

const questionListQuery = z.object({
  q: z.string().trim().max(120).optional(),
  type: z.enum(questionTypes).optional(),
  category: z.string().trim().max(60).optional(),
  active: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).max(5000).default(1),
  pageSize: z.coerce.number().int().min(10).max(50).default(20),
});

/**
 * A page of the question bank with the filters staff actually need. The pool is
 * large, so this always pages with skip/take instead of loading it all.
 */
adminControlRouter.get(
  "/questions",
  requirePermission("quiz.questions"),
  asyncHandler(async (req, res) => {
    const { q, type, category, active, page, pageSize } = parseQuery(questionListQuery, req.query);

    const where: Prisma.QuizQuestionWhereInput = {
      ...(type ? { type } : {}),
      ...(category ? { category } : {}),
      ...(active ? { active: active === "true" } : {}),
      ...(q
        ? {
            OR: [
              { prompt: { contains: q, mode: "insensitive" } },
              { category: { contains: q, mode: "insensitive" } },
              { key: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [total, items, activeCount, byType, categories] = await Promise.all([
      prisma.quizQuestion.count({ where }),
      prisma.quizQuestion.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          key: true,
          type: true,
          prompt: true,
          category: true,
          difficulty: true,
          options: true,
          correctIndex: true,
          matchPairs: true,
          matchOptions: true,
          imageUrl: true,
          explanation: true,
          region: true,
          active: true,
          createdAt: true,
        },
      }),
      prisma.quizQuestion.count({ where: { active: true } }),
      prisma.quizQuestion.groupBy({ by: ["type"], _count: { _all: true } }),
      prisma.quizQuestion.findMany({ distinct: ["category"], select: { category: true }, orderBy: { category: "asc" } }),
    ]);

    res.json({
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      summary: { active: activeCount, types: byType.map((row) => ({ type: row.type, count: row._count._all })) },
      categories: categories.map((row) => row.category),
      questions: items,
    });
  }),
);

const questionCreateSchema = z.object({
  type: z.enum(["CHOICE", "TRUE_FALSE"]),
  prompt: z.string().trim().min(8).max(600),
  category: z.string().trim().min(2).max(60),
  difficulty: z.enum(difficultyLevels).default("MEDIUM"),
  options: z.array(z.string().trim().min(1).max(200)).min(2).max(6),
  correctIndex: z.coerce.number().int().min(0).max(5),
  explanation: z.string().trim().max(1000).optional().nullable(),
  region: z.string().trim().max(60).optional().nullable(),
});

function keyFor(prompt: string): string {
  const base = prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "question"}-${randomUUID().slice(0, 8)}`;
}

/** Adds a hand-written choice or true/false question to the live pool. */
adminControlRouter.post(
  "/questions",
  requirePermission("quiz.questions"),
  validate(questionCreateSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof questionCreateSchema>;
    if (input.correctIndex >= input.options.length) throw ApiError.badRequest("Pick which option is correct");
    const unique = new Set(input.options.map((option) => option.toLowerCase()));
    if (unique.size !== input.options.length) throw ApiError.badRequest("Options must be different from each other");

    const question = await prisma.quizQuestion.create({
      data: {
        key: keyFor(input.prompt),
        type: input.type,
        prompt: input.prompt,
        category: input.category,
        difficulty: input.difficulty,
        options: input.options,
        correctIndex: input.correctIndex,
        explanation: input.explanation?.trim() || null,
        region: input.region?.trim() || null,
        source: "CURATED",
        active: true,
      },
    });
    await recordAudit(req, {
      action: "question.create",
      targetType: "question",
      targetId: question.id,
      detail: { prompt: question.prompt, category: question.category, type: question.type },
    });
    res.status(201).json({ question });
  }),
);

const questionUpdateSchema = z.object({
  prompt: z.string().trim().min(8).max(600).optional(),
  category: z.string().trim().min(2).max(60).optional(),
  difficulty: z.enum(difficultyLevels).optional(),
  options: z.array(z.string().trim().min(1).max(200)).min(2).max(6).optional(),
  correctIndex: z.coerce.number().int().min(0).max(5).optional(),
  explanation: z.string().trim().max(1000).nullish(),
  region: z.string().trim().max(60).nullish(),
  active: z.boolean().optional(),
});

/**
 * Edits a question in place. Matching questions keep their pair data; only
 * their status, difficulty, category and wording can change here.
 */
adminControlRouter.patch(
  "/questions/:id",
  requirePermission("quiz.questions"),
  validate(questionUpdateSchema),
  asyncHandler(async (req, res) => {
    const question = await prisma.quizQuestion.findUnique({ where: { id: req.params.id } });
    if (!question) throw ApiError.notFound("Question not found");
    const input = req.body as z.infer<typeof questionUpdateSchema>;

    const editableShape = question.type === "CHOICE" || question.type === "TRUE_FALSE";
    if (!editableShape && (input.options || input.correctIndex !== undefined)) {
      throw ApiError.badRequest("This question's answer options are managed as a matching set and cannot be edited here");
    }

    const options = input.options ?? question.options;
    const correctIndex = input.correctIndex ?? question.correctIndex ?? 0;
    if (input.options && correctIndex >= options.length) {
      throw ApiError.badRequest("The correct option must exist in the option list");
    }
    if (input.options && new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
      throw ApiError.badRequest("Options must be different from each other");
    }

    const updated = await prisma.quizQuestion.update({
      where: { id: question.id },
      data: {
        ...(input.prompt === undefined ? {} : { prompt: input.prompt }),
        ...(input.category === undefined ? {} : { category: input.category }),
        ...(input.difficulty === undefined ? {} : { difficulty: input.difficulty }),
        ...(input.active === undefined ? {} : { active: input.active }),
        ...(input.explanation === undefined ? {} : { explanation: input.explanation || null }),
        ...(input.region === undefined ? {} : { region: input.region || null }),
        ...(input.options === undefined ? {} : { options: input.options }),
        ...(input.correctIndex === undefined ? {} : { correctIndex: input.correctIndex }),
      },
    });
    await recordAudit(req, {
      action: "question.update",
      targetType: "question",
      targetId: updated.id,
      detail: { fields: Object.keys(input), active: updated.active, prompt: updated.prompt },
    });
    res.json({ question: updated });
  }),
);

// ---------------------------------------------------------------------------
// Stories and comments
// ---------------------------------------------------------------------------

const contentQuery = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["all", "visible", "hidden"]).default("all"),
});

/** Recent stories for moderation, hidden ones included. */
adminControlRouter.get(
  "/stories",
  requirePermission("content.moderate"),
  asyncHandler(async (req, res) => {
    const { q, status } = parseQuery(contentQuery, req.query);
    const where: Prisma.ExperiencePostWhereInput = {
      ...(status === "visible" ? { deletedAt: null } : {}),
      ...(status === "hidden" ? { deletedAt: { not: null } } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { destinationName: { contains: q, mode: "insensitive" } },
              { author: { is: { username: { contains: q, mode: "insensitive" } } } },
              { author: { is: { displayName: { contains: q, mode: "insensitive" } } } },
            ],
          }
        : {}),
    };

    const [stories, hidden] = await Promise.all([
      prisma.experiencePost.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 60,
        select: {
          id: true,
          title: true,
          body: true,
          region: true,
          destinationName: true,
          likeCount: true,
          commentCount: true,
          createdAt: true,
          deletedAt: true,
          imageUrls: true,
          author: { select: { id: true, username: true, displayName: true } },
        },
      }),
      prisma.experiencePost.count({ where: { deletedAt: { not: null } } }),
    ]);

    res.json({
      hiddenCount: hidden,
      stories: stories.map(({ body, imageUrls, ...story }) => ({
        ...story,
        excerpt: body.length > 180 ? `${body.slice(0, 180)}…` : body,
        photo: imageUrls[0] ?? null,
      })),
    });
  }),
);

/** Hides a story from the feed or puts it back. */
adminControlRouter.patch(
  "/stories/:id/visibility",
  requirePermission("content.moderate"),
  validate(z.object({ hidden: z.boolean() })),
  asyncHandler(async (req, res) => {
    const story = await prisma.experiencePost.findUnique({ where: { id: req.params.id } });
    if (!story) throw ApiError.notFound("Story not found");
    const { hidden } = req.body as { hidden: boolean };

    const updated = await prisma.experiencePost.update({
      where: { id: story.id },
      data: { deletedAt: hidden ? (story.deletedAt ?? new Date()) : null },
      select: { id: true, title: true, deletedAt: true },
    });
    await recordAudit(req, {
      action: hidden ? "story.hide" : "story.restore",
      targetType: "experience",
      targetId: story.id,
      detail: { title: story.title, authorId: story.authorId },
    });
    res.json({ story: updated });
  }),
);

/** Recent comments across every story, newest first. */
adminControlRouter.get(
  "/comments",
  requirePermission("content.moderate"),
  asyncHandler(async (req, res) => {
    const { q } = parseQuery(z.object({ q: z.string().trim().max(120).optional() }), req.query);
    const where: Prisma.ExperienceCommentWhereInput = q
      ? {
          OR: [
            { body: { contains: q, mode: "insensitive" } },
            { author: { is: { username: { contains: q, mode: "insensitive" } } } },
            { post: { is: { title: { contains: q, mode: "insensitive" } } } },
          ],
        }
      : {};

    const comments = await prisma.experienceComment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        body: true,
        createdAt: true,
        deletedAt: true,
        author: { select: { id: true, username: true, displayName: true } },
        post: { select: { id: true, title: true, deletedAt: true } },
      },
    });
    res.json({ comments });
  }),
);

/** Hides or restores a comment and keeps the story's counter honest. */
adminControlRouter.patch(
  "/comments/:id/visibility",
  requirePermission("content.moderate"),
  validate(z.object({ hidden: z.boolean() })),
  asyncHandler(async (req, res) => {
    const comment = await prisma.experienceComment.findUnique({ where: { id: req.params.id } });
    if (!comment) throw ApiError.notFound("Comment not found");
    const { hidden } = req.body as { hidden: boolean };
    const wasHidden = Boolean(comment.deletedAt);
    if (wasHidden === hidden) {
      res.json({ comment: { id: comment.id, body: comment.body, deletedAt: comment.deletedAt } });
      return;
    }

    const [updated] = await prisma.$transaction([
      prisma.experienceComment.update({
        where: { id: comment.id },
        data: { deletedAt: hidden ? new Date() : null },
        select: { id: true, body: true, deletedAt: true },
      }),
      prisma.experiencePost.update({
        where: { id: comment.postId },
        data: { commentCount: { increment: hidden ? -1 : 1 } },
        select: { id: true },
      }),
    ]);
    await recordAudit(req, {
      action: hidden ? "comment.hide" : "comment.restore",
      targetType: "comment",
      targetId: comment.id,
      detail: { postId: comment.postId, authorId: comment.authorId },
    });
    res.json({ comment: updated });
  }),
);
