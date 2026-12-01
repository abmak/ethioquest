import webpush from "web-push";
import { env } from "../config/env";
import { prisma } from "./prisma";
import { logger } from "./logger";

/**
 * In-app alerts, mirrored to Web Push when a VAPID key pair is configured.
 * Creating a notification must never fail the action that caused it, so both
 * helpers swallow and log their own errors.
 */
export const pushConfigured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

if (pushConfigured) {
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
}

export type NotificationKind = "FOLLOW" | "LIKE" | "COMMENT" | "MESSAGE" | "PRIZE" | "SYSTEM";

export interface NotificationInput {
  userId: string;
  actorId?: string | null;
  kind: NotificationKind;
  title: string;
  body?: string | null;
  link?: string | null;
}

interface PushPayload {
  title: string;
  body: string;
  url: string;
}

/** Sends one payload to every subscription a set of members has. */
export async function sendPushToUsers(userIds: string[], payload: PushPayload): Promise<number> {
  if (!pushConfigured || userIds.length === 0) return 0;
  try {
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId: { in: userIds } },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    if (subscriptions.length === 0) return 0;

    const stale: string[] = [];
    let sent = 0;
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            JSON.stringify(payload),
          );
          sent += 1;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          // The browser unsubscribed or expired: drop the row quietly.
          if (status === 404 || status === 410) stale.push(subscription.id);
        }
      }),
    );

    if (stale.length > 0) {
      await prisma.pushSubscription.deleteMany({ where: { id: { in: stale } } });
    }
    if (stale.length > 0 || sent > 0) {
      await prisma.pushSubscription
        .updateMany({ where: { endpoint: { in: subscriptions.map((s) => s.endpoint) } }, data: { lastUsedAt: new Date() } })
        .catch(() => undefined);
    }
    return sent;
  } catch (error) {
    logger.warn(`Push delivery failed: ${(error as Error).message}`);
    return 0;
  }
}

export async function notify(input: NotificationInput): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        userId: input.userId,
        actorId: input.actorId ?? null,
        kind: input.kind,
        title: input.title,
        body: input.body ?? null,
        link: input.link ?? null,
      },
    });
    await sendPushToUsers([input.userId], {
      title: input.title,
      body: input.body ?? "",
      url: input.link ?? "/",
    });
  } catch (error) {
    logger.warn(`Notification failed: ${(error as Error).message}`);
  }
}

/**
 * One message to many members, e.g. an announcement. All rows share the same
 * title and body, so a single payload is pushed to every recipient.
 */
export async function notifyMany(inputs: NotificationInput[]): Promise<void> {
  if (inputs.length === 0) return;
  try {
    await prisma.notification.createMany({
      data: inputs.map((input) => ({
        userId: input.userId,
        actorId: input.actorId ?? null,
        kind: input.kind,
        title: input.title,
        body: input.body ?? null,
        link: input.link ?? null,
      })),
    });
    const first = inputs[0];
    await sendPushToUsers(
      [...new Set(inputs.map((input) => input.userId))],
      { title: first.title, body: first.body ?? "", url: first.link ?? "/" },
    );
  } catch (error) {
    logger.warn(`Bulk notification failed: ${(error as Error).message}`);
  }
}

/** Display name for notification copy, falling back to the username. */
export async function memberLabel(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { displayName: true, username: true },
  });
  return user?.displayName || user?.username || "Someone";
}
