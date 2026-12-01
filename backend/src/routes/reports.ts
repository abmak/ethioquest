import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { writeLimiter } from "../lib/rate-limit";

/**
 * Member-facing content reports. Staff review them in the console's Reports
 * tab, where hiding a reported story or comment is one decision.
 */
export const reportsRouter = Router();

const reportSchema = z.object({
  targetType: z.enum(["STORY", "COMMENT", "MEMBER"]),
  targetId: z.string().trim().min(1).max(200),
  reason: z.enum(["SPAM", "HARASSMENT", "MISINFORMATION", "INAPPROPRIATE", "OTHER"]),
  details: z.string().trim().max(500).optional().nullable(),
});

reportsRouter.post(
  "/",
  requireAuth,
  writeLimiter,
  validate(reportSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof reportSchema>;
    const me = req.userId!;

    let authorId: string | null = null;
    if (input.targetType === "STORY") {
      const story = await prisma.experiencePost.findFirst({
        where: { id: input.targetId, deletedAt: null },
        select: { authorId: true },
      });
      if (!story) throw ApiError.notFound("That story no longer exists");
      authorId = story.authorId;
    } else if (input.targetType === "COMMENT") {
      const comment = await prisma.experienceComment.findFirst({
        where: { id: input.targetId, deletedAt: null },
        select: { authorId: true },
      });
      if (!comment) throw ApiError.notFound("That comment no longer exists");
      authorId = comment.authorId;
    } else {
      const member = await prisma.user.findUnique({
        where: { id: input.targetId },
        select: { id: true },
      });
      if (!member) throw ApiError.notFound("That member no longer exists");
      authorId = member.id;
    }

    if (authorId === me) throw ApiError.badRequest("You cannot report your own content");

    const duplicate = await prisma.contentReport.findFirst({
      where: { reporterId: me, targetType: input.targetType, targetId: input.targetId, status: "OPEN" },
      select: { id: true },
    });
    if (duplicate) throw ApiError.conflict("You have already reported this. Our team is reviewing it.");

    const report = await prisma.contentReport.create({
      data: {
        reporterId: me,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details?.trim() || null,
      },
      select: { id: true, status: true, createdAt: true },
    });
    res.status(201).json({ report });
  }),
);
