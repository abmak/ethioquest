import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { pushConfigured, sendPushToUsers } from "../lib/notify";

/**
 * Web Push subscriptions. The browser asks for the public key, subscribes, and
 * posts the subscription here; alerts are delivered by the notification helper.
 */
export const pushRouter = Router();

pushRouter.use(requireAuth);

pushRouter.get(
  "/key",
  asyncHandler(async (_req, res) => {
    res.json({ configured: pushConfigured, publicKey: pushConfigured ? env.VAPID_PUBLIC_KEY : null });
  }),
);

const subscribeSchema = z.object({
  endpoint: z.string().trim().url().max(2000),
  keys: z.object({
    p256dh: z.string().trim().min(20).max(400),
    auth: z.string().trim().min(8).max(200),
  }),
});

pushRouter.post(
  "/subscribe",
  validate(subscribeSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof subscribeSchema>;
    const agent = req.headers["user-agent"];

    const subscription = await prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: {
        userId: req.userId!,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        userAgent: typeof agent === "string" ? agent.slice(0, 240) : null,
      },
      update: {
        userId: req.userId!,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
      },
      select: { id: true, createdAt: true },
    });
    res.status(201).json({ subscription });
  }),
);

pushRouter.delete(
  "/subscribe",
  validate(z.object({ endpoint: z.string().trim().url().max(2000) })),
  asyncHandler(async (req, res) => {
    const { endpoint } = req.body as { endpoint: string };
    await prisma.pushSubscription.deleteMany({ where: { userId: req.userId!, endpoint } });
    res.status(204).end();
  }),
);

/** Sends one alert to the signed-in member's browsers, to prove push works. */
pushRouter.post(
  "/test",
  asyncHandler(async (req, res) => {
    const sent = await sendPushToUsers([req.userId!], {
      title: "Notifications are on",
      body: "You will get quiz, message and community alerts here.",
      url: "/account",
    });
    res.json({ sent, configured: pushConfigured });
  }),
);
