import { readAuthConfig } from "./auth/config";
import { readAccountEmailConfig } from "./auth/accountEmail";
import { readMailConfig } from "./mail/mailer";
import { refreshCookieOptions } from "./auth/httpSecurity";
import { readLeaderboardConfig } from "./leaderboard/config";
import { readMatchmakingConfig } from "./matchmaking/config";
import { PaymentsConfigurationError, readPaymentsConfig } from "./payments/config";

export class ProductionConfigurationError extends Error {}

export function readObservabilityConfig(env: NodeJS.ProcessEnv = process.env) {
  const logLevel = env.LOG_LEVEL ?? "info";
  if (!["fatal", "error", "warn", "info", "debug", "trace", "silent"].includes(logLevel))
    throw new ProductionConfigurationError(
      "LOG_LEVEL must be fatal, error, warn, info, debug, trace or silent",
    );
  if (env.METRICS_ENABLED !== undefined && !["true", "false"].includes(env.METRICS_ENABLED))
    throw new ProductionConfigurationError("METRICS_ENABLED must be true or false");
  return { logLevel, metricsEnabled: env.METRICS_ENABLED !== "false" };
}

export interface MatchSnapshotConfig {
  interval: number;
}
/** Parse once per server/lifecycle; zero disables periodic checkpoints only. */
export function readMatchSnapshotConfig(env: NodeJS.ProcessEnv = process.env): MatchSnapshotConfig {
  const raw = env.MATCH_SNAPSHOT_INTERVAL;
  if (raw === undefined) return { interval: 20 };
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > 2147483647) {
    throw new ProductionConfigurationError(
      "MATCH_SNAPSHOT_INTERVAL must be a nonnegative integer (0 disables periodic snapshots)",
    );
  }
  return { interval: Number(raw) };
}

/** Mail settings matter only once account email is on; until then the deploy needs none. */
function readAccountEmailOrFail(env: NodeJS.ProcessEnv) {
  try {
    const config = readAccountEmailConfig(env);
    return { ...config, mail: config.enabled ? readMailConfig(env) : undefined };
  } catch (error) {
    throw new ProductionConfigurationError(
      error instanceof Error ? error.message : "Invalid account email configuration",
    );
  }
}

// Only fixed messages and variable names may escape this validator.
export function validateProductionEnvironment(env: NodeJS.ProcessEnv = process.env): void {
  readObservabilityConfig(env);
  readMatchSnapshotConfig(env);
  readLeaderboardConfig(env);
  readMatchmakingConfig(env);
  const accountEmail = readAccountEmailOrFail(env);
  try {
    readPaymentsConfig(env);
  } catch (error) {
    if (error instanceof PaymentsConfigurationError)
      throw new ProductionConfigurationError(error.message);
    throw error;
  }
  if (env.NODE_ENV !== "production") return;

  for (const name of [
    "DATABASE_URL",
    "DIRECT_URL",
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
    "WEB_ORIGIN",
  ]) {
    if (!env[name]?.trim()) {
      throw new ProductionConfigurationError(
        `Missing required production environment variable: ${name}`,
      );
    }
  }

  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    try {
      const url = new URL(env[name]!);
      if (
        !["postgresql:", "postgres:"].includes(url.protocol) ||
        !url.hostname ||
        url.pathname.length < 2
      ) {
        throw new Error();
      }
    } catch {
      throw new ProductionConfigurationError(
        `Invalid production PostgreSQL configuration: ${name}`,
      );
    }
  }

  try {
    const origin = new URL(env.WEB_ORIGIN!);
    if (origin.protocol !== "https:" || origin.origin !== env.WEB_ORIGIN) throw new Error();
  } catch {
    throw new ProductionConfigurationError(
      "WEB_ORIGIN must be an exact HTTPS origin without a path or trailing slash",
    );
  }

  try {
    readAuthConfig(env);
  } catch {
    throw new ProductionConfigurationError(
      "Invalid production auth configuration: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different keys of at least 32 UTF-8 bytes; JWT TTLs must be valid",
    );
  }
  try {
    refreshCookieOptions(env);
  } catch {
    throw new ProductionConfigurationError(
      "Invalid production environment variable: AUTH_COOKIE_SAME_SITE",
    );
  }
  if (accountEmail.enabled && accountEmail.mail?.driver === "log") {
    throw new ProductionConfigurationError(
      "ACCOUNT_EMAIL_ENABLED=true requires a real mailer in production: set BREVO_API_KEY or SMTP_URL (or SMTP_HOST), and MAIL_FROM",
    );
  }
}
