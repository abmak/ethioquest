import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { requirePermission } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { recordAudit } from "../lib/audit";

/**
 * Staff queue for member reports. Mounted on adminRouter, so requireAuth has
 * already run and each route names the capability it needs.
 */
export const adminReportsRouter = Router();

const queueQuery = z.object({
  status: z.enum(["OPEN", "RESOLVED", "DISMISSED", "ALL"]).default("OPEN"),
});

/** Reports with enough context about the reported item to decide in one screen. */
adminReportsRouter.get(
  "/reports",
  requirePermission("content.moderate"),
  asyncHandler(async (req, res) => {
    const { status } = queueQuery.parse(req.query);
    const reports = await prisma.contentReport.findMany({
      where: status === "ALL" ? {} : { status },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        reporter: { select: { id: true, username: true, displayName: true } },
        resolvedBy: { select: { id: true, displayName: true } },
      },
    });

    const storyIds = reports.filter((r) => r.targetType === "STORY").map((r) => r.targetId);
    const commentIds = reports.filter((r) => r.targetType === "COMMENT").map((r) => r.targetId);
    const memberIds = reports.filter((r) => r.targetType === "MEMBER").map((r) => r.targetId);

    const [stories, comments, members, counts] = await Promise.all([
      storyIds.length
        ? prisma.experiencePost.findMany({
            where: { id: { in: storyIds } },
            select: {
              id: true,
              title: true,
              deletedAt: true,
              author: { select: { username: true, displayName: true } },
            },
          })
        : Promise.resolve([]),
      commentIds.length
        ? prisma.experienceComment.findMany({
            where: { id: { in: commentIds } },
            select: {
              id: true,
              body: true,
              deletedAt: true,
              postId: true,
              post: { select: { title: true } },
              author: { select: { username: true, displayName: true } },
            },
          })
        : Promise.resolve([]),
      memberIds.length
        ? prisma.user.findMany({
            where: { id: { in: memberIds } },
            select: { id: true, username: true, displayName: true, banned: true },
          })
        : Promise.resolve([]),
      prisma.contentReport.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);

    const storyById = new Map(stories.map((row) => [row.id, row]));
    const commentById = new Map(comments.map((row) => [row.id, row]));
    const memberById = new Map(members.map((row) => [row.id, row]));

    res.json({
      reports: reports.map((report) => {
        const story = storyById.get(report.targetId);
        const comment = commentById.get(report.targetId);
        const member = memberById.get(report.targetId);
        const target =
          report.targetType === "STORY"
            ? {
                label: story ? story.title : "Story removed",
                author: story?.author ?? null,
                href: `/experiences/${report.targetId}`,
                deleted: Boolean(story?.deletedAt) || !story,
              }
            : report.targetType === "COMMENT"
              ? {
                  label: comment ? comment.body.slice(0, 180) : "Comment removed",
                  author: comment?.author ?? null,
                  href: comment ? `/experiences/${comment.postId}` : null,
                  deleted: Boolean(comment?.deletedAt) || !comment,
                  context: comment?.post.title ?? null,
                }
              : {
                  label: member ? member.displayName : "Member removed",
                  author: member ? { username: member.username, displayName: member.displayName } : null,
                  href: member ? `/u/${member.username}` : null,
                  deleted: !member,
                  context: member?.banned ? "Suspended" : null,
                };
        return { ...report, target };
      }),
      summary: {
        open: counts.find((row) => row.status === "OPEN")?._count._all ?? 0,
        resolved: counts.find((row) => row.status === "RESOLVED")?._count._all ?? 0,
        dismissed: counts.find((row) => row.status === "DISMISSED")?._count._all ?? 0,
      },
    });
  }),
);

const decisionSchema = z.object({
  status: z.enum(["RESOLVED", "DISMISSED"]),
  note: z.string().trim().max(500).optional().nullable(),
  hideContent: z.boolean().optional().default(false),
});

/**
 * Decides one report. Resolving with hideContent also hides the reported story
 * or comment, and every decision is written to the audit trail.
 */
adminReportsRouter.patch(
  "/reports/:id",
  requirePermission("content.moderate"),
  validate(decisionSchema),
  asyncHandler(async (req, res) => {
    const report = await prisma.contentReport.findUnique({ where: { id: req.params.id } });
    if (!report) throw ApiError.notFound("Report not found");
    const { status, note, hideContent } = req.body as z.infer<typeof decisionSchema>;

    let hidden = false;
    if (hideContent && status === "RESOLVED") {
      if (report.targetType === "STORY") {
        const result = await prisma.experiencePost.updateMany({
          where: { id: report.targetId, deletedAt: null },
          data: { deletedAt: new Date() },
        });
        hidden = result.count > 0;
      } else if (report.targetType === "COMMENT") {
        const result = await prisma.experienceComment.updateMany({
          where: { id: report.targetId, deletedAt: null },
          data: { deletedAt: new Date() },
        });
        hidden = result.count > 0;
        if (hidden) {
          const comment = await prisma.experienceComment.findUnique({
            where: { id: report.targetId },
            select: { postId: true },
          });
          if (comment) {
            await prisma.experiencePost.update({
              where: { id: comment.postId },
              data: { commentCount: { decrement: 1 } },
            });
          }
        }
      } else {
        const result = await prisma.user.updateMany({
          where: { id: report.targetId, banned: false },
          data: { banned: true, sessionEpoch: { increment: 1 } },
        });
        hidden = result.count > 0;
      }
    }

    const updated = await prisma.contentReport.update({
      where: { id: report.id },
      data: {
        status,
        resolutionNote: note?.trim() || null,
        resolvedById: req.userId ?? null,
        resolvedAt: new Date(),
      },
    });

    await recordAudit(req, {
      action: status === "RESOLVED" ? "report.resolve" : "report.dismiss",
      targetType: "report",
      targetId: report.id,
      detail: {
        targetType: report.targetType,
        targetId: report.targetId,
        reason: report.reason,
        hidden,
      } as Prisma.InputJsonValue,
    });

    res.json({ report: updated, hidden });
  }),
);
