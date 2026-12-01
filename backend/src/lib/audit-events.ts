import type { Request } from "express";
import { prisma } from "./prisma";
import { logger } from "./logger";

/**
 * Sign-in history writes shared by the auth and account routes. A logging
 * failure never blocks the action that caused it.
 */
export type AuthEventKind =
  | "LOGIN"
  | "LOGIN_FAILED"
  | "FORCED_SIGNOUT"
  | "PASSWORD_RESET"
  | "PASSWORD_CHANGED";

export async function recordAuthEvent(
  req: Pick<Request, "ip" | "headers">,
  entry: { userId?: string | null; email: string; kind: AuthEventKind },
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
