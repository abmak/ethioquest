import crypto from "node:crypto";

/**
 * Single-use secrets for password resets and email verification. The raw value
 * travels only in the email link; the database keeps its SHA-256 hash, so a
 * leaked table row cannot be replayed.
 */
export function createToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(32).toString("hex");
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}
