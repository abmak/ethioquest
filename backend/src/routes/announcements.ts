import { Router } from "express";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requireAuth } from "../middleware/auth";
import { permissionsForRole } from "../lib/permissions";
import { getAppSettings } from "../lib/settings";

/**
 * What a signed-in member sees from the community team: the newest
 * announcements for their audience and any service message. Read receipts are
 * per member, so dismissing one hides it only for them.
 */
export const announcementsRouter = Router();

announcementsRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.userId! },
      select: { role: true, region: true },
    });
    if (!user) {
      res.json({ announcements: [], maintenanceMessage: "" });
      return;
    }

    const isStaff = (await permissionsForRole(user.role)).length > 0;
    const audiences = ["EVERYONE", isStaff ? "STAFF" : "MEMBERS"];
    if (user.region) audiences.push("REGION");

    const [announcements, settings] = await Promise.all([
      prisma.announcement.findMany({
        where: {
          OR: audiences.map((audience) =>
            audience === "REGION"
              ? { audience, region: user.region ?? "" }
              : { audience },
          ),
        },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { reads: { where: { userId: req.userId! }, select: { userId: true } } },
      }),
      getAppSettings(),
    ]);

    res.json({
      maintenanceMessage: settings.maintenanceMessage,
      announcements: announcements.map(({ reads, ...row }) => ({ ...row, read: reads.length > 0 })),
    });
  }),
);

announcementsRouter.post(
  "/:id/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    const announcement = await prisma.announcement.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    });
    if (!announcement) {
      res.status(204).end();
      return;
    }
    await prisma.announcementRead
      .upsert({
        where: { announcementId_userId: { announcementId: announcement.id, userId: req.userId! } },
        create: { announcementId: announcement.id, userId: req.userId! },
        update: {},
      })
      .catch(() => undefined);
    res.status(204).end();
  }),
);
