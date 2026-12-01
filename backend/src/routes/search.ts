import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requireAuth } from "../middleware/auth";

/**
 * One search across the three things a member looks for: places to visit,
 * community stories and other members. Each group is capped, so the page stays
 * one round trip.
 */
export const searchRouter = Router();

const querySchema = z.object({ q: z.string().trim().min(1).max(80) });

searchRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      res.json({ query: "", destinations: [], stories: [], people: [] });
      return;
    }
    const q = parsed.data.q;
    const contains = { contains: q, mode: "insensitive" as const };

    const [destinations, stories, people] = await Promise.all([
      prisma.destination.findMany({
        where: { OR: [{ name: contains }, { region: contains }, { city: contains }, { tagline: contains }] },
        orderBy: [{ featured: "desc" }, { rating: "desc" }],
        take: 6,
        select: {
          id: true,
          slug: true,
          name: true,
          region: true,
          category: true,
          tagline: true,
          imageUrl: true,
        },
      }),
      prisma.experiencePost.findMany({
        where: {
          deletedAt: null,
          OR: [{ title: contains }, { body: contains }, { destinationName: contains }],
        },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: {
          id: true,
          title: true,
          destinationName: true,
          region: true,
          imageUrls: true,
          createdAt: true,
          author: { select: { username: true, displayName: true, avatarUrl: true } },
        },
      }),
      prisma.user.findMany({
        where: {
          banned: false,
          OR: [{ username: contains }, { displayName: contains }, { region: contains }],
        },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: { id: true, username: true, displayName: true, avatarUrl: true, region: true, bio: true },
      }),
    ]);

    res.json({ query: q, destinations, stories, people });
  }),
);
