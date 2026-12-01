import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { writeLimiter } from "../lib/rate-limit";
import { clearAuthCookies, setAuthCookies } from "../lib/cookies";
import { recordAuthEvent } from "../lib/audit-events";
import { userPayload } from "./auth";

/**
 * Self-service account settings for the signed-in member: profile details, a
 * password change and account deletion. Staff editing another member is a
 * separate, audited path in the admin console.
 */
export const accountRouter = Router();

accountRouter.use(requireAuth);

/** The member's own record, as the header and forms need it. */
accountRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) throw ApiError.unauthorized();
    res.json({ user: await userPayload(user) });
  }),
);

const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, "Use letters, numbers and underscores only")
    .optional(),
  bio: z.string().trim().max(500).optional().nullable(),
  region: z.string().trim().max(60).optional().nullable(),
  avatarUrl: z
    .string()
    .trim()
    .max(2000)
    .refine(
      (value) => value === "" || value.startsWith("/uploads/") || /^https?:\/\//.test(value),
      "Enter a valid photo URL",
    )
    .optional()
    .nullable(),
});

/** Edits the signed-in member's public profile. */
accountRouter.patch(
  "/profile",
  writeLimiter,
  validate(profileSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof profileSchema>;
    if (Object.keys(input).length === 0) throw ApiError.badRequest("Nothing to change");

    if (input.username) {
      const taken = await prisma.user.findFirst({
        where: { username: input.username, id: { not: req.userId! } },
        select: { id: true },
      });
      if (taken) throw ApiError.conflict("That username is taken");
    }

    const user = await prisma.user.update({
      where: { id: req.userId! },
      data: {
        ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
        ...(input.username === undefined ? {} : { username: input.username }),
        ...(input.bio === undefined ? {} : { bio: input.bio || null }),
        ...(input.region === undefined ? {} : { region: input.region || null }),
        ...(input.avatarUrl === undefined ? {} : { avatarUrl: input.avatarUrl || null }),
      },
    });
    res.json({ user: await userPayload(user) });
  }),
);

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

/**
 * Changes the password after checking the current one. Other devices are
 * signed out by the epoch bump, while this browser receives a fresh token so
 * the member is not thrown out mid-session.
 */
accountRouter.post(
  "/password",
  writeLimiter,
  validate(passwordSchema),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body as z.infer<typeof passwordSchema>;
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) throw ApiError.unauthorized();

    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) throw ApiError.badRequest("Your current password is not correct");
    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      throw ApiError.badRequest("Choose a password you have not used here");
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        sessionEpoch: { increment: 1 },
      },
    });
    await recordAuthEvent(req, { userId: user.id, email: user.email, kind: "PASSWORD_CHANGED" });

    setAuthCookies(res, updated);
    res.json({ ok: true, user: await userPayload(updated) });
  }),
);

const deleteSchema = z.object({ password: z.string().min(1).max(128) });

/**
 * Removes the account and everything tied to it (plays, stories, messages,
 * notifications). The password confirms the intent; the last administrator is
 * kept so the console cannot lock itself out.
 */
accountRouter.delete(
  "/",
  validate(deleteSchema),
  asyncHandler(async (req, res) => {
    const { password } = req.body as z.infer<typeof deleteSchema>;
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) throw ApiError.unauthorized();

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw ApiError.badRequest("Your password is not correct");

    if (user.role === "ADMIN") {
      const admins = await prisma.user.count({ where: { role: "ADMIN" } });
      if (admins <= 1) {
        throw ApiError.badRequest("You are the only administrator. Promote another account first.");
      }
    }

    await prisma.user.delete({ where: { id: user.id } });
    clearAuthCookies(res);
    res.status(204).end();
  }),
);
