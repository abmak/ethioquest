import { env, isProduction } from "../config/env";
import { logger } from "./logger";

/**
 * Transactional email through Resend's HTTP API. Nothing in the app depends on
 * a provider being configured: without a key the message is logged in
 * development (so reset links are testable) and skipped in production.
 */
export const emailConfigured = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

export interface EmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Returns true when the provider accepted the message. Never throws. */
export async function sendEmail({ to, subject, text, html }: EmailInput): Promise<boolean> {
  if (!emailConfigured) {
    if (isProduction) {
      logger.warn(`Email not configured; skipped "${subject}" to ${to}.`);
    } else {
      logger.info(`[email:dev] to=${to} subject=${subject}\n${text}`);
    }
    return false;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [to],
        subject,
        text,
        ...(html ? { html } : {}),
      }),
    });
    if (!response.ok) {
      logger.warn(`Email provider rejected "${subject}" to ${to}: HTTP ${response.status}`);
      return false;
    }
    return true;
  } catch (error) {
    logger.warn(`Email send failed for "${subject}": ${(error as Error).message}`);
    return false;
  }
}
