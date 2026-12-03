import type { Translate } from "../i18n";
import { ApiError, validationFields } from "../api/client";

export function authErrorMessage(error: unknown, t: Translate): string {
  const code = error instanceof ApiError ? error.code : "UNKNOWN";
  const keys: Record<string, string> = {
    INVALID_CREDENTIALS: "invalidCredentials",
    EMAIL_ALREADY_REGISTERED: "emailTaken",
    USERNAME_ALREADY_TAKEN: "usernameTaken",
    INVALID_REQUEST: "invalidRequest",
    VALIDATION_ERROR: "invalidRequest",
    ACCOUNT_BLOCKED: "accountBlocked",
    RATE_LIMITED: "rateLimited",
    NETWORK_ERROR: "unavailable",
    DATABASE_UNAVAILABLE: "unavailable",
    AUTH_UNAVAILABLE: "unavailable",
    LOGOUT_FAILED: "logoutFailed",
    REQUEST_IN_PROGRESS: "inProgress",
    MAIL_UNAVAILABLE: "mailUnavailable",
    // Account email steps keep their own wording next to the step.
    INVALID_VERIFICATION_CODE: "device.invalidCode",
    VERIFICATION_EXPIRED: "device.expired",
    INVALID_RESET_TOKEN: "reset.invalid",
    EMAIL_UNDELIVERABLE: "fieldErrors.emailUndeliverable",
    PASSWORD_TOO_COMMON: "fieldErrors.passwordTooCommon",
    PASSWORD_MATCHES_IDENTITY: "fieldErrors.passwordMatchesIdentity",
    PASSWORD_TOO_SIMPLE: "fieldErrors.passwordTooSimple",
  };
  const key = keys[code] ?? "fallback";
  return t(key.includes(".") ? `auth.${key}` : `auth.errors.${key}`);
}

export type AuthField = "email" | "username" | "password" | "confirmation";

const fieldOfCode: Record<string, AuthField> = {
  EMAIL_ALREADY_REGISTERED: "email",
  EMAIL_UNDELIVERABLE: "email",
  USERNAME_ALREADY_TAKEN: "username",
  PASSWORD_TOO_COMMON: "password",
  PASSWORD_MATCHES_IDENTITY: "password",
  PASSWORD_TOO_SIMPLE: "password",
};

/** The field a sign-up refusal belongs to, with its message; null for form-wide errors. */
export function authFieldError(
  error: unknown,
  t: Translate,
): { field: AuthField; message: string } | null {
  if (!(error instanceof ApiError)) return null;
  const field = fieldOfCode[error.code];
  if (field) return { field, message: authErrorMessage(error, t) };
  const invalid = validationFields(error);
  for (const name of ["email", "username", "password"] as const) {
    const issue = invalid.find((entry) => entry.path === name);
    if (!issue) continue;
    const tooLong = /maximum/.test(issue.message);
    const key =
      name === "password"
        ? tooLong
          ? "passwordTooLong"
          : "passwordTooShort"
        : name === "email"
          ? "emailInvalid"
          : "usernameInvalid";
    return { field: name, message: t(`auth.fieldErrors.${key}`) };
  }
  return null;
}
