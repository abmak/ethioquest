import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { appUrl, env, isProduction } from "../config/env";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { ApiError } from "../lib/errors";
import { authLimiter } from "../lib/rate-limit";
import { clearAuthCookies, setAuthCookies } from "../lib/cookies";
import { requireAuth } from "../middleware/auth";
import { permissionsForRole } from "../lib/permissions";
import { validate } from "../middleware/validate";
import { logger } from "../lib/logger";
import { sendEmail, emailConfigured } from "../lib/email";
import { createToken, hashToken } from "../lib/tokens";

export const authRouter = Router();

/**
 * Records a sign-in attempt for the security panel. A logging failure never
 * blocks the sign-in itself.
 */
async function recordAuthEvent(
  req: { ip?: string; headers: Record<string, unknown> },
  entry: {
    userId?: string | null;
    email: string;
    kind: "LOGIN" | "LOGIN_FAILED" | "FORCED_SIGNOUT" | "PASSWORD_RESET" | "PASSWORD_CHANGED";
  },
): Promise<void> {
  try {
    const agent = req.headers["user-agent"];
    await prisma.authEvent.create({
      data: {
        userId: entry.userId ?? null,
        email: entry.email,
        kind: entry.kind,
        ip: req.ip ? String(req.ip).slice(0, 60) : null,
        userAgent: typeof agent === "string" ? agent.slice(0, 240) : null,
      },
    });
  } catch (error) {
    logger.warn(`Auth event failed for ${entry.kind}: ${(error as Error).message}`);
  }
}

const adminEmails = new Set(
  env.ADMIN_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
);

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, "Use letters, numbers and underscores only"),
  displayName: z.string().trim().min(1).max(60),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

const publicUser = (u: {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: string;
  region: string | null;
  bio: string | null;
  avatarUrl?: string | null;
  emailVerifiedAt?: Date | null;
}) => ({
  id: u.id,
  email: u.email,
  username: u.username,
  displayName: u.displayName,
  role: u.role,
  region: u.region,
  bio: u.bio,
  avatarUrl: u.avatarUrl ?? null,
  emailVerified: Boolean(u.emailVerifiedAt),
});

/**
 * The session user plus their role's capabilities, so the console can hide the
 * surfaces the API would refuse anyway.
 */
export const userPayload = async (u: Parameters<typeof publicUser>[0]) => ({
  ...publicUser(u),
  permissions: await permissionsForRole(u.role),
});

/** Creates a fresh verification link; older unused links stay valid until they expire. */
async function issueVerificationEmail(user: {
  id: string;
  email: string;
  displayName: string;
}): Promise<{ link: string; delivered: boolean }> {
  const { raw, hash } = createToken();
  await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash: hash,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  const link = `${appUrl}/verify-email?token=${raw}`;
  const delivered = await sendEmail({
    to: user.email,
    subject: "Confirm your Ethio Quest email",
    text: `Hi ${user.displayName},\n\nConfirm your email address by opening this link:\n${link}\n\nThe link expires in 24 hours. If you did not create this account, ignore this message.`,
  });
  return { link, delivered };
}

authRouter.post(
  "/register",
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { email, username, displayName, password } = req.body as z.infer<typeof registerSchema>;

    const clash = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true },
    });
    if (clash) {
      throw ApiError.conflict(
        clash.email === email
          ? "An account with this email already exists"
          : "That username is taken",
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: {
        email,
        username,
        displayName,
        passwordHash,
        role: adminEmails.has(email) ? "ADMIN" : "USER",
      },
    });
    // Bootstrap admins are pre-trusted; everyone else confirms their address.
    if (!adminEmails.has(email)) {
      const verification = await issueVerificationEmail(user).catch(() => null);
      if (verification && !verification.delivered && !isProduction && !emailConfigured) {
        logger.info(`Verification link for ${email}: ${verification.link}`);
      }
    } else {
      await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    }

    setAuthCookies(res, user);
    res.status(201).json({ user: await userPayload(user) });
  }),
);

authRouter.post(
  "/login",
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;
    const user = await prisma.user.findUnique({ where: { email } });

    // Same message for unknown email and wrong password, so accounts can't be probed.
    const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !ok) {
      await recordAuthEvent(req, { userId: user?.id, email, kind: "LOGIN_FAILED" });
      throw ApiError.unauthorized("Email or password is incorrect");
    }
    if (user.banned) {
      await recordAuthEvent(req, { userId: user.id, email, kind: "LOGIN_FAILED" });
      throw ApiError.forbidden("This account has been suspended");
    }

    await recordAuthEvent(req, { userId: user.id, email, kind: "LOGIN" });
    setAuthCookies(res, user);
    res.json({ user: await userPayload(user) });
  }),
);

authRouter.post("/logout", (_req, res) => {
  clearAuthCookies(res);
  res.status(204).end();
});

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!user) throw ApiError.unauthorized();
    res.json({ user: await userPayload(user) });
  }),
);

// ---------------------------------------------------------------------------
// Password recovery
// ---------------------------------------------------------------------------

const forgotSchema = z.object({ email: z.string().trim().toLowerCase().email() });

/**
 * Starts a reset. The response is identical whether or not the address exists,
 * so this cannot be used to enumerate accounts.
 */
authRouter.post(
  "/forgot-password",
  authLimiter,
  validate(forgotSchema),
  asyncHandler(async (req, res) => {
    const { email } = req.body as z.infer<typeof forgotSchema>;
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, displayName: true, banned: true },
    });

    let devResetUrl: string | undefined;
    if (user && !user.banned) {
      const { raw, hash } = createToken();
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hash,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
      const link = `${appUrl}/reset-password?token=${raw}`;
      const delivered = await sendEmail({
        to: user.email,
        subject: "Reset your Ethio Quest password",
        text: `Hi ${user.displayName},\n\nReset your password by opening this link:\n${link}\n\nThe link works once and expires in one hour. If you did not ask for this, you can ignore this message — your password is unchanged.`,
      });
      if (!delivered && !isProduction && !emailConfigured) {
        devResetUrl = link;
      }
    }

    res.status(202).json({ ok: true, ...(devResetUrl ? { devResetUrl } : {}) });
  }),
);

const resetSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z.string().min(8).max(128),
});

/** Consumes a reset link, sets the new password and ends every existing session. */
authRouter.post(
  "/reset-password",
  authLimiter,
  validate(resetSchema),
  asyncHandler(async (req, res) => {
    const { token, password } = req.body as z.infer<typeof resetSchema>;
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { id: true, email: true, banned: true } } },
    });

    if (!record || record.usedAt || record.expiresAt < new Date() || !record.user) {
      throw ApiError.badRequest("This reset link is invalid or has expired. Request a new one.");
    }
    if (record.user.banned) throw ApiError.forbidden("This account is suspended");

    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.user.id },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          // Ends every device's session; the member signs in again.
          sessionEpoch: { increment: 1 },
        },
      }),
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.passwordResetToken.deleteMany({
        where: { userId: record.user.id, id: { not: record.id } },
      }),
    ]);

    await recordAuthEvent(req, {
      userId: record.user.id,
      email: record.user.email,
      kind: "PASSWORD_RESET",
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------------------
// Email verification
// ---------------------------------------------------------------------------

const verifySchema = z.object({ token: z.string().trim().min(20).max(200) });

authRouter.post(
  "/verify-email",
  authLimiter,
  validate(verifySchema),
  asyncHandler(async (req, res) => {
    const { token } = req.body as z.infer<typeof verifySchema>;
    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    // Opening the link twice (a refresh, or React StrictMode in development)
    // should still report success once the address is confirmed.
    if (record?.usedAt) {
      const user = await prisma.user.findUnique({
        where: { id: record.userId },
        select: { emailVerifiedAt: true },
      });
      if (user?.emailVerifiedAt) {
        res.json({ ok: true });
        return;
      }
    }
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw ApiError.badRequest("This confirmation link is invalid or has expired.");
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: new Date() },
      }),
      prisma.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.emailVerificationToken.deleteMany({
        where: { userId: record.userId, id: { not: record.id } },
      }),
    ]);
    res.json({ ok: true });
  }),
);

/** Sends a new confirmation link to the signed-in member. */
authRouter.post(
  "/email-verification",
  authLimiter,
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.userId! },
      select: { id: true, email: true, displayName: true, emailVerifiedAt: true },
    });
    if (!user) throw ApiError.unauthorized();
    if (user.emailVerifiedAt) throw ApiError.badRequest("Your email is already confirmed.");

    const { link, delivered } = await issueVerificationEmail(user);
    res.status(202).json({
      ok: true,
      delivered,
      ...(!delivered && !isProduction && !emailConfigured ? { devVerifyUrl: link } : {}),
    });
  }),
);
