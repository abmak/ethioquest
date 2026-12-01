import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";

export const bookmarksRouter = Router();

const TARGET_TYPES = ["STORY", "DESTINATION"] as const;
type TargetType = (typeof TARGET_TYPES)[number];

const saveInput = z.object({
  targetType: z.enum(TARGET_TYPES),
  targetId: z.string().min(1).max(60),
});

/**
 * A stale id must not enter the reading list: the target has to still exist
 * (and a story has to be visible) at the moment it is saved.
 */
async function targetExists(targetType: TargetType, targetId: string) {
  if (targetType === "STORY") {
    const post = await prisma.experiencePost.findFirst({
      where: { id: targetId, deletedAt: null },
      select: { id: true },
    });
    return Boolean(post);
  }
  const destination = await prisma.destination.findUnique({
    where: { id: targetId },
    select: { id: true },
  });
  return Boolean(destination);
}

/**
 * The member's reading list, newest save first. Targets are hydrated here so
 * the client can render both kinds from one response, and rows whose target
 * was deleted in the meantime are left out.
 */
bookmarksRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const type = TARGET_TYPES.includes(req.query.targetType as TargetType)
      ? (req.query.targetType as TargetType)
      : undefined;

    const rows = await prisma.bookmark.findMany({
      where: { userId: req.userId!, ...(type ? { targetType: type } : {}) },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    const storyIds = rows.filter((row) => row.targetType === "STORY").map((row) => row.targetId);
    const destinationIds = rows
      .filter((row) => row.targetType === "DESTINATION")
      .map((row) => row.targetId);

    const [stories, destinations] = await Promise.all([
      storyIds.length
        ? prisma.experiencePost.findMany({
            where: { id: { in: storyIds }, deletedAt: null },
            select: {
              id: true,
              title: true,
              body: true,
              region: true,
              destinationName: true,
              imageUrls: true,
              likeCount: true,
              commentCount: true,
              createdAt: true,
              author: { select: { username: true, displayName: true, avatarUrl: true } },
            },
          })
        : Promise.resolve([]),
      destinationIds.length
        ? prisma.destination.findMany({
            where: { id: { in: destinationIds } },
            select: {
              id: true,
              slug: true,
              name: true,
              region: true,
              category: true,
              tagline: true,
              imageUrl: true,
              rating: true,
              reviewCount: true,
              durationDays: true,
              budgetLevel: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const savedAt = new Map(rows.map((row) => [`${row.targetType}:${row.targetId}`, row.createdAt]));
    const storyById = new Map(stories.map((post) => [post.id, post]));
    const destinationById = new Map(destinations.map((destination) => [destination.id, destination]));

    res.json({
      stories: storyIds
        .map((id) => {
          const post = storyById.get(id);
          if (!post) return null;
          return {
            id: post.id,
            title: post.title,
            excerpt: post.body.slice(0, 180),
            region: post.region,
            destinationName: post.destinationName,
            photo: post.imageUrls[0] ?? null,
            likeCount: post.likeCount,
            commentCount: post.commentCount,
            createdAt: post.createdAt,
            author: post.author,
            savedAt: savedAt.get(`STORY:${id}`) ?? post.createdAt,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
      destinations: destinationIds
        .map((id) => {
          const destination = destinationById.get(id);
          if (!destination) return null;
          return { ...destination, savedAt: savedAt.get(`DESTINATION:${id}`) ?? new Date(0) };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
    });
  }),
);

bookmarksRouter.post(
  "/",
  requireAuth,
  validate(saveInput),
  asyncHandler(async (req, res) => {
    const { targetType, targetId } = req.body as z.infer<typeof saveInput>;
    if (!(await targetExists(targetType, targetId))) {
      throw ApiError.notFound("That item is no longer available");
    }
    await prisma.bookmark.upsert({
      where: { userId_targetType_targetId: { userId: req.userId!, targetType, targetId } },
      create: { userId: req.userId!, targetType, targetId },
      update: {},
    });
    res.json({ saved: true });
  }),
);

bookmarksRouter.delete(
  "/:targetType/:targetId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const targetType = req.params.targetType as TargetType;
    if (!TARGET_TYPES.includes(targetType)) throw ApiError.badRequest("Unknown saved item type");
    await prisma.bookmark.deleteMany({
      where: { userId: req.userId!, targetType, targetId: req.params.targetId },
    });
    res.json({ saved: false });
  }),
);
