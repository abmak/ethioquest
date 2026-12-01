import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { memberLabel, notify } from "../lib/notify";

export const experiencesRouter = Router();

const authorSelect = { id: true, username: true, displayName: true, avatarUrl: true } as const;

/** Photos may be an uploaded /uploads path or a full external URL. */
const photoUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => value.startsWith("/uploads/") || /^https?:\/\//.test(value), "Enter a valid photo URL");

const postInput = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(20).max(5000),
  destinationId: z.string().min(1).optional().nullable(),
  destinationName: z.string().trim().min(2).max(120),
  region: z.string().trim().min(2).max(60),
  rating: z.number().int().min(1).max(5).optional().nullable(),
  travelDate: z.string().datetime().optional().nullable(),
  imageUrls: z.array(photoUrl).max(6).default([]),
});

const commentInput = z.object({ body: z.string().trim().min(1).max(1000) });

async function loadPost(id: string) {
  const post = await prisma.experiencePost.findFirst({ where: { id, deletedAt: null } });
  if (!post) throw ApiError.notFound("Experience not found");
  return post;
}

/** Newest-first feed with cursor pagination. `feed` narrows it: latest shows
 * every story, following only the members the viewer follows, and foryou
 * lifts followed authors and the viewer's own region to the top. */
const FEEDS = ["latest", "following", "foryou"] as const;
type Feed = (typeof FEEDS)[number];

/** One round trip for the viewer's like, follow and save state on a page. */
async function viewerState(viewerId: string | undefined, page: { id: string; authorId: string }[]) {
  if (!viewerId || page.length === 0) {
    return { liked: new Set<string>(), followed: new Set<string>(), saved: new Set<string>() };
  }
  const [likes, follows, saves] = await Promise.all([
    prisma.experienceLike.findMany({
      where: { userId: viewerId, postId: { in: page.map((p) => p.id) } },
      select: { postId: true },
    }),
    prisma.follow.findMany({
      where: { followerId: viewerId, followingId: { in: page.map((p) => p.authorId) } },
      select: { followingId: true },
    }),
    prisma.bookmark.findMany({
      where: { userId: viewerId, targetType: "STORY", targetId: { in: page.map((p) => p.id) } },
      select: { targetId: true },
    }),
  ]);
  return {
    liked: new Set(likes.map((l) => l.postId)),
    followed: new Set(follows.map((f) => f.followingId)),
    saved: new Set(saves.map((s) => s.targetId)),
  };
}

/**
 * Personalised order for the home feed: a followed author is worth more than a
 * story from the member's own region, and a story people already react to gets
 * a small lift. The pool is the recent 200 stories, so this stays one query on
 * a busy hub and newest-first breaks every tie.
 */
async function forYouFeed(viewerId: string, limit: number, region?: string) {
  const [me, follows, rows] = await Promise.all([
    prisma.user.findUnique({ where: { id: viewerId }, select: { region: true } }),
    prisma.follow.findMany({ where: { followerId: viewerId }, select: { followingId: true } }),
    prisma.experiencePost.findMany({
      where: { deletedAt: null, ...(region ? { region } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
      include: { author: { select: authorSelect } },
    }),
  ]);
  const following = new Set(follows.map((f) => f.followingId));
  const myRegion = me?.region?.trim().toLowerCase() || null;

  const page = rows
    .map((post) => {
      let score = 0;
      if (following.has(post.authorId)) score += 3;
      if (myRegion && post.region.trim().toLowerCase() === myRegion) score += 2;
      if (post.likeCount + post.commentCount >= 3) score += 1;
      return { post, score };
    })
    .sort(
      (a, b) =>
        b.score - a.score || b.post.createdAt.getTime() - a.post.createdAt.getTime(),
    )
    .slice(0, limit)
    .map((entry) => entry.post);

  const state = await viewerState(viewerId, page);
  return {
    feed: "foryou" as const,
    posts: page.map((p) => ({
      ...p,
      likedByMe: state.liked.has(p.id),
      savedByMe: state.saved.has(p.id),
      author: { ...p.author, followedByMe: state.followed.has(p.authorId) },
    })),
    nextCursor: null,
  };
}

experiencesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 20, 50);
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
    const region = typeof req.query.region === "string" && req.query.region ? req.query.region : undefined;
    const requested = FEEDS.includes(req.query.feed as Feed) ? (req.query.feed as Feed) : "latest";
    const viewerId = req.userId;
    // Both personal feeds need an account; a visitor gets the plain list.
    const feed: Feed = viewerId ? requested : "latest";

    if (feed === "foryou") {
      res.json(await forYouFeed(viewerId!, limit, region));
      return;
    }

    const followedIds =
      feed === "following"
        ? (
            await prisma.follow.findMany({
              where: { followerId: viewerId! },
              select: { followingId: true },
            })
          ).map((f) => f.followingId)
        : undefined;

    const rows = await prisma.experiencePost.findMany({
      where: {
        deletedAt: null,
        ...(region ? { region } : {}),
        ...(followedIds ? { authorId: { in: followedIds } } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { author: { select: authorSelect } },
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const state = await viewerState(viewerId, page);

    res.json({
      feed,
      posts: page.map((p) => ({
        ...p,
        likedByMe: state.liked.has(p.id),
        savedByMe: state.saved.has(p.id),
        author: { ...p.author, followedByMe: state.followed.has(p.authorId) },
      })),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    });
  }),
);

experiencesRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const post = await prisma.experiencePost.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: {
        author: { select: authorSelect },
        comments: {
          where: { deletedAt: null },
          orderBy: { createdAt: "asc" },
          take: 200,
          include: { author: { select: authorSelect } },
        },
      },
    });
    if (!post) throw ApiError.notFound("Experience not found");
    const [likedByMe, followedByMe, savedByMe] = req.userId
      ? await Promise.all([
          prisma.experienceLike.findUnique({
            where: { postId_userId: { postId: post.id, userId: req.userId } },
          }),
          prisma.follow.findUnique({
            where: { followerId_followingId: { followerId: req.userId, followingId: post.authorId } },
          }),
          prisma.bookmark.findUnique({
            where: {
              userId_targetType_targetId: {
                userId: req.userId,
                targetType: "STORY",
                targetId: post.id,
              },
            },
          }),
        ])
      : [null, null, null];
    res.json({
      post: {
        ...post,
        likedByMe: Boolean(likedByMe),
        savedByMe: Boolean(savedByMe),
        author: { ...post.author, followedByMe: Boolean(followedByMe) },
      },
    });
  }),
);

experiencesRouter.post(
  "/",
  requireAuth,
  validate(postInput),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof postInput>;
    const post = await prisma.experiencePost.create({
      data: {
        authorId: req.userId!,
        title: input.title,
        body: input.body,
        destinationId: input.destinationId ?? null,
        destinationName: input.destinationName,
        region: input.region,
        rating: input.rating ?? null,
        travelDate: input.travelDate ? new Date(input.travelDate) : null,
        imageUrls: input.imageUrls,
      },
      include: { author: { select: authorSelect } },
    });
    res.status(201).json({ post });
  }),
);

experiencesRouter.patch(
  "/:id",
  requireAuth,
  validate(postInput.partial()),
  asyncHandler(async (req, res) => {
    const post = await loadPost(req.params.id);
    if (post.authorId !== req.userId) throw ApiError.forbidden();
    const input = req.body as Partial<z.infer<typeof postInput>>;
    const updated = await prisma.experiencePost.update({
      where: { id: post.id },
      data: {
        ...input,
        travelDate: input.travelDate === undefined ? undefined : input.travelDate ? new Date(input.travelDate) : null,
      },
      include: { author: { select: authorSelect } },
    });
    res.json({ post: updated });
  }),
);

experiencesRouter.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const post = await loadPost(req.params.id);
    if (post.authorId !== req.userId && req.userRole !== "ADMIN" && req.userRole !== "MODERATOR") {
      throw ApiError.forbidden();
    }
    await prisma.experiencePost.update({ where: { id: post.id }, data: { deletedAt: new Date() } });
    res.status(204).end();
  }),
);

// Likes: the composite key makes a repeat like a no-op, and the counter moves
// only when a row is actually created or removed.
experiencesRouter.post(
  "/:id/like",
  requireAuth,
  asyncHandler(async (req, res) => {
    const post = await loadPost(req.params.id);
    const created = await prisma.$transaction(async (tx) => {
      const existing = await tx.experienceLike.findUnique({
        where: { postId_userId: { postId: post.id, userId: req.userId! } },
      });
      if (existing) return false;
      await tx.experienceLike.create({ data: { postId: post.id, userId: req.userId! } });
      await tx.experiencePost.update({ where: { id: post.id }, data: { likeCount: { increment: 1 } } });
      return true;
    });
    if (created && post.authorId !== req.userId) {
      const actor = await memberLabel(req.userId!);
      await notify({
        userId: post.authorId,
        actorId: req.userId,
        kind: "LIKE",
        title: `${actor} liked your story`,
        body: post.title,
        link: `/experiences/${post.id}`,
      });
    }
    const fresh = await prisma.experiencePost.findUniqueOrThrow({ where: { id: post.id } });
    res.json({ liked: true, likeCount: fresh.likeCount, changed: created });
  }),
);

experiencesRouter.delete(
  "/:id/like",
  requireAuth,
  asyncHandler(async (req, res) => {
    const post = await loadPost(req.params.id);
    await prisma.$transaction(async (tx) => {
      const removed = await tx.experienceLike.deleteMany({
        where: { postId: post.id, userId: req.userId! },
      });
      if (removed.count > 0) {
        await tx.experiencePost.update({ where: { id: post.id }, data: { likeCount: { decrement: 1 } } });
      }
    });
    const fresh = await prisma.experiencePost.findUniqueOrThrow({ where: { id: post.id } });
    res.json({ liked: false, likeCount: fresh.likeCount });
  }),
);

experiencesRouter.post(
  "/:id/comments",
  requireAuth,
  validate(commentInput),
  asyncHandler(async (req, res) => {
    const post = await loadPost(req.params.id);
    const { body } = req.body as z.infer<typeof commentInput>;
    const comment = await prisma.$transaction(async (tx) => {
      const created = await tx.experienceComment.create({
        data: { postId: post.id, authorId: req.userId!, body },
        include: { author: { select: authorSelect } },
      });
      await tx.experiencePost.update({ where: { id: post.id }, data: { commentCount: { increment: 1 } } });
      return created;
    });
    if (post.authorId !== req.userId) {
      await notify({
        userId: post.authorId,
        actorId: req.userId,
        kind: "COMMENT",
        title: `${comment.author.displayName} commented on your story`,
        body: body.slice(0, 160),
        link: `/experiences/${post.id}`,
      });
    }
    res.status(201).json({ comment });
  }),
);

experiencesRouter.delete(
  "/:id/comments/:commentId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const post = await loadPost(req.params.id);
    const comment = await prisma.experienceComment.findFirst({
      where: { id: req.params.commentId, postId: post.id, deletedAt: null },
    });
    if (!comment) throw ApiError.notFound("Comment not found");
    if (comment.authorId !== req.userId && req.userRole !== "ADMIN" && req.userRole !== "MODERATOR") {
      throw ApiError.forbidden();
    }
    await prisma.$transaction(async (tx) => {
      await tx.experienceComment.update({ where: { id: comment.id }, data: { deletedAt: new Date() } });
      await tx.experiencePost.update({ where: { id: post.id }, data: { commentCount: { decrement: 1 } } });
    });
    res.status(204).end();
  }),
);
