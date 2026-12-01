import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";

/**
 * The member's alert feed: follows, likes, comments, messages, prizes and
 * community announcements. Unread counts drive the bell badge.
 */
export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const me = req.userId!;
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: me },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: {
          id: true,
          kind: true,
          title: true,
          body: true,
          link: true,
          readAt: true,
          createdAt: true,
          actor: { select: { username: true, displayName: true, avatarUrl: true } },
        },
      }),
      prisma.notification.count({ where: { userId: me, readAt: null } }),
    ]);
    res.json({ notifications, unreadCount });
  }),
);

notificationsRouter.get(
  "/unread-count",
  asyncHandler(async (req, res) => {
    const count = await prisma.notification.count({
      where: { userId: req.userId!, readAt: null },
    });
    res.json({ count });
  }),
);

const readSchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(100) });

/** Marks the chosen alerts read; ids belonging to other members are ignored. */
notificationsRouter.post(
  "/read",
  validate(readSchema),
  asyncHandler(async (req, res) => {
    const { ids } = req.body as z.infer<typeof readSchema>;
    await prisma.notification.updateMany({
      where: { userId: req.userId!, id: { in: ids }, readAt: null },
      data: { readAt: new Date() },
    });
    res.status(204).end();
  }),
);

notificationsRouter.post(
  "/read-all",
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { userId: req.userId!, readAt: null },
      data: { readAt: new Date() },
    });
    res.status(204).end();
  }),
);
