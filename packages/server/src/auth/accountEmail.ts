import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { CookieSerializeOptions } from "@fastify/cookie";
import { refreshCookieOptions } from "./httpSecurity";

/** Password reset by email and new-device codes. Off unless ACCOUNT_EMAIL_ENABLED=true. */
export interface AccountEmailConfig {
  enabled: boolean;
}

export class AccountEmailConfigurationError extends Error {}

export function readAccountEmailConfig(env: NodeJS.ProcessEnv = process.env): AccountEmailConfig {
  const raw = env.ACCOUNT_EMAIL_ENABLED;
  if (raw !== undefined && raw !== "true" && raw !== "false")
    throw new AccountEmailConfigurationError("ACCOUNT_EMAIL_ENABLED must be true or false");
  return { enabled: raw === "true" };
}

export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
export const LOGIN_CHALLENGE_TTL_MS = 15 * 60 * 1000;
export const LOGIN_CHALLENGE_MAX_ATTEMPTS = 5;
/** Per account: emails sent in the throttle window before further requests are dropped quietly. */
export const PASSWORD_RESET_EMAILS_PER_WINDOW = 3;
export const LOGIN_CHALLENGES_PER_WINDOW = 5;
export const EMAIL_THROTTLE_WINDOW_MS = 15 * 60 * 1000;
export const EMAIL_CODE_TTL_MS = 15 * 60 * 1000;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
export const EMAIL_CODES_PER_WINDOW = 5;
/** A new code is sent at most this often; signing in again inside it reuses the open code. */
export const EMAIL_CODE_RESEND_COOLDOWN_MS = 60 * 1000;

export const DEVICE_COOKIE = "fate_device";
/** Browsers cap cookie lifetimes at 400 days. */
export const DEVICE_COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

export function deviceCookieOptions(env: NodeJS.ProcessEnv = process.env): CookieSerializeOptions {
  return { ...refreshCookieOptions(env), maxAge: DEVICE_COOKIE_MAX_AGE_SECONDS };
}

/** 256-bit url-safe random value for device ids, reset links and login links. */
export function newSecretToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isWellFormedSecretToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function hashSecretToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function newLoginCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** Six digits are too few for a plain hash; the code is keyed by a server secret and the challenge. */
export function hashLoginCode(secret: string, challengeId: string, code: string): string {
  return createHmac("sha256", secret).update(`login-code:${challengeId}:${code}`).digest("hex");
}

export function hashEmailCode(secret: string, codeId: string, code: string): string {
  return createHmac("sha256", secret).update(`email-code:${codeId}:${code}`).digest("hex");
}

export function equalHexDigests(first: string, second: string): boolean {
  const a = Buffer.from(first, "hex");
  const b = Buffer.from(second, "hex");
  return a.length === 32 && b.length === 32 && timingSafeEqual(a, b);
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  const visible = local.slice(0, Math.min(2, Math.max(1, local.length - 1)));
  return `${visible}${"*".repeat(Math.max(1, Math.min(6, local.length - visible.length)))}@${domain}`;
}

export function userAgentOf(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return null;
  // Control characters are dropped; the label is display-only.
  const clean = [...value]
    .filter((char) => char.charCodeAt(0) >= 0x20 && char.charCodeAt(0) !== 0x7f)
    .join("")
    .trim();
  return clean ? clean.slice(0, 400) : null;
}
