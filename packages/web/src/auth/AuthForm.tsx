import { validationFields } from "../api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { getLanguage, useI18n } from "../i18n";
import { getTheme } from "../theme";
import { useAuthStore } from "./authStore";
import { endAppLoading, gatherApp } from "./appLoading";
import { prepareCoverOpening } from "./coverOpening";
import { authErrorMessage, authFieldError, type AuthField } from "./errorMessage";
import { safeReturnTo } from "./safeReturnTo";
import { SessionStatus } from "./SessionStatus";
import type { PendingVerification } from "./types";
import { ApiError } from "../api/client";
import { accountApi } from "../api/accountApi";
import { useEmailFlows } from "./useEmailFlows";

export function AuthForm({ kind }: { kind: "login" | "register" }) {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const destination = safeReturnTo(params.get("returnTo"));
  const {
    status,
    login,
    register,
    logout,
    completeSignIn,
    operation,
    error: sessionError,
  } = useAuthStore((state) => state);
  const emailFlows = useEmailFlows();
  // The password was right (or the account was just created), and the cover now asks for the
  // emailed code: for a new browser, or to confirm the account's email.
  const [verification, setVerification] = useState<PendingVerification | null>(null);
  // A sign-up refusal that belongs to one field is shown under that field.
  const [fieldError, setFieldError] = useState<{ field: AuthField; message: string } | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const remembered = useRef<{ email: string; password: string } | null>(null);
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);
  // Signed in, the book stays shut while it gathers the first pages (the seal's ring fills).
  const [holding, setHolding] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const isRegister = kind === "register";
  const busy = submitting || operation !== null;
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  useEffect(() => {
    if (fieldError && typeof document !== "undefined")
      document.getElementById(`auth-${fieldError.field}`)?.focus();
  }, [fieldError]);
  if (status === "initializing") return <SessionStatus />;
  if (status === "authenticated" && !holding) return <Navigate replace to={destination} />;
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending.current || operation !== null) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    const username = String(fields.get("username") ?? "");
    setFieldError(null);
    if (!email.trim() || !password || (isRegister && !username.trim())) {
      setError(t("auth.errors.required"));
      return;
    }
    if (isRegister) {
      const local = localFieldError(email, username, password, fields.get("confirmation"));
      if (local) {
        setError(null);
        setFieldError({ field: local.field, message: t(local.key) });
        return;
      }
    }
    remembered.current = { email, password };
    if (
      await signIn(() =>
        isRegister
          ? register({
              email,
              username,
              password,
              preferredLanguage: getLanguage(),
              preferredTheme: getTheme(),
            })
          : login({ email, password }),
      )
    )
      form.reset();
  };
  /** Runs one sign-in request; the ring fills as the first pages arrive, then the cover opens. */
  const signIn = async (
    request: () => Promise<PendingVerification | null | void>,
  ): Promise<boolean> => {
    pending.current = true;
    setSubmitting(true);
    setError(null);
    setFieldError(null);
    setNotice(null);
    setInvalidFields([]);
    setHolding(true);
    try {
      const next = await request();
      if (next) {
        endAppLoading();
        setHolding(false);
        setVerification(next);
        return true;
      }
      await gatherApp();
      prepareCoverOpening().play();
      endAppLoading();
      setHolding(false);
      return true;
    } catch (failure) {
      endAppLoading();
      setHolding(false);
      const onField = isRegister && !verification ? authFieldError(failure, t) : null;
      if (onField) {
        setFieldError(onField);
        return false;
      }
      setInvalidFields([...new Set(validationFields(failure).map((field) => field.path))]);
      setError(
        verification?.purpose === "email" &&
          failure instanceof ApiError &&
          failure.code === "RATE_LIMITED"
          ? t("auth.verifyEmail.resendWait")
          : authErrorMessage(failure, t),
      );
      return false;
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  };
  const submitCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending.current || operation !== null || !verification) return;
    const code = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) {
      setError(t("auth.device.invalidCode"));
      return;
    }
    const { challengeId, purpose } = verification;
    await signIn(() =>
      completeSignIn(() =>
        purpose === "email"
          ? accountApi.verifyEmailCode(challengeId, code)
          : accountApi.verifyLoginCode(challengeId, code),
      ),
    );
  };
  /** The sign-up code again: a new email, at most once a minute. */
  const resendEmailCode = async () => {
    if (!verification || pending.current || operation !== null) return;
    const { challengeId } = verification;
    const sent = await signIn(async () => {
      const next = await accountApi.resendEmailCode(challengeId);
      return { ...next, purpose: "email" as const };
    });
    if (sent) setNotice(t("auth.device.resent"));
  };
  /** Signs in again with the same password: a new code, or straight in once the link was used. */
  const retry = async (resend: boolean) => {
    const credentials = remembered.current;
    if (!credentials || pending.current || operation !== null) return;
    const before = verification?.challengeId;
    await signIn(() => login(credentials));
    if (resend || before) setNotice(t("auth.device.resent"));
  };
  const step = verification?.purpose === "email" ? "verifyEmail" : "device";
  if (verification && status !== "authenticated")
    return (
      <>
        <p className="section-kicker">{t("auth.brand")}</p>
        <h1 className="mt-2 text-2xl font-bold">{t(`auth.${step}.title`)}</h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
          {t(`auth.${step}.description`, { email: verification.email })}
        </p>
        <form
          onSubmit={(event) => void submitCode(event)}
          className="mt-6 grid gap-4"
          aria-label={t(`auth.${step}.title`)}
          aria-busy={busy}
          key={verification.challengeId}
        >
          <label className="grid gap-1.5 text-sm font-semibold" htmlFor="auth-code">
            {t("auth.device.code")}
            <input
              id="auth-code"
              name="code"
              className="field-control auth-code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              autoFocus
              disabled={busy}
            />
          </label>
          {error && (
            <p
              ref={errorRef}
              tabIndex={-1}
              id="auth-form-error"
              role="alert"
              className="text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}
          {notice && !error && (
            <p role="status" className="text-sm text-stone-600 dark:text-stone-300">
              {notice}
            </p>
          )}
          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy ? t("common.loading") : t(`auth.${step}.submit`)}
          </button>
        </form>
        <div className="auth-cover__aside mt-5 text-sm text-stone-600 dark:text-stone-300">
          <button
            type="button"
            className="font-semibold underline"
            disabled={busy}
            onClick={() => void (step === "verifyEmail" ? resendEmailCode() : retry(true))}
          >
            {t("auth.device.resend")}
          </button>
          {step === "device" && (
            <button
              type="button"
              className="font-semibold underline"
              disabled={busy}
              onClick={() => void retry(false)}
            >
              {t("auth.device.linkUsed")}
            </button>
          )}
          <button
            type="button"
            className="underline"
            disabled={busy}
            onClick={() => {
              setVerification(null);
              setError(null);
              setNotice(null);
              remembered.current = null;
            }}
          >
            {t(step === "verifyEmail" ? "auth.verifyEmail.back" : "auth.device.back")}
          </button>
        </div>
      </>
    );
  const alternate = isRegister ? "login" : "register";
  const invalid = (name: AuthField) =>
    invalidFields.includes(name) || fieldError?.field === name;
  const fieldMessage = (name: AuthField) =>
    fieldError?.field === name ? (
      <span
        id={`auth-${name}-error`}
        role="alert"
        className="auth-field-error text-sm font-normal text-red-700 dark:text-red-300"
      >
        {fieldError.message}
      </span>
    ) : null;
  const describedBy = (name: AuthField, help?: string) =>
    [help, fieldError?.field === name ? `auth-${name}-error` : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <>
      <p className="section-kicker">{t("auth.brand")}</p>
      <h1 className="mt-2 text-2xl font-bold">{t(`auth.${kind}`)}</h1>
      <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
        {t(`auth.${kind}Description`)}
      </p>
      {status === "unavailable" && (
        <div className="mt-4 text-sm">
          <SessionStatus />
        </div>
      )}
      {sessionError?.code === "LOGOUT_FAILED" && (
        <div role="alert" className="mt-4 text-sm">
          {authErrorMessage(sessionError, t)}{" "}
          <button className="underline" disabled={busy} onClick={() => void logout()}>
            {t("auth.retryLogout")}
          </button>
        </div>
      )}
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="mt-6 grid gap-4"
        aria-label={t(`auth.${kind}`)}
        aria-busy={busy}
        // Sign-up checks its fields itself and explains each refusal under the field.
        noValidate={isRegister}
      >
        {isRegister && (
          <div className="grid gap-1.5 text-sm font-semibold">
            <label htmlFor="auth-username">{t("auth.username")}</label>
            <input
              id="auth-username"
              name="username"
              aria-invalid={invalid("username")}
              className="field-control"
              autoComplete="username"
              required
              minLength={3}
              maxLength={32}
              pattern={"[A-Za-z0-9_\\-]+"}
              aria-describedby={describedBy("username", "auth-username-help")}
              disabled={busy}
            />
            {fieldMessage("username") ?? (
              <span
                id="auth-username-help"
                className="field-help text-xs font-normal text-stone-600 dark:text-stone-300"
              >
                {t("auth.usernameHelp")}
              </span>
            )}
          </div>
        )}
        <label className="grid gap-1.5 text-sm font-semibold" htmlFor="auth-email">
          {t("auth.email")}
          <input
            id="auth-email"
            name="email"
            aria-invalid={invalid("email")}
            aria-describedby={describedBy("email")}
            className="field-control"
            type="email"
            autoComplete="email"
            required
            maxLength={320}
            disabled={busy}
          />
          {fieldMessage("email")}
        </label>
        <label className="grid gap-1.5 text-sm font-semibold" htmlFor="auth-password">
          {t("auth.password")}
          <input
            id="auth-password"
            name="password"
            aria-invalid={invalid("password")}
            aria-describedby={describedBy("password")}
            className="field-control"
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            required
            minLength={isRegister ? 8 : undefined}
            maxLength={128}
            disabled={busy}
          />
          {fieldMessage("password")}
        </label>
        {!isRegister && emailFlows && (
          <Link
            className="auth-cover__forgot text-sm underline"
            to={`/forgot-password?returnTo=${encodeURIComponent(destination)}`}
          >
            {t("auth.forgotLink")}
          </Link>
        )}
        {isRegister && (
          <label className="grid gap-1.5 text-sm font-semibold" htmlFor="auth-confirmation">
            {t("auth.confirmPassword")}
            <input
              id="auth-confirmation"
              name="confirmation"
              aria-invalid={invalid("confirmation")}
              aria-describedby={describedBy("confirmation")}
              className="field-control"
              type="password"
              autoComplete="new-password"
              required
              maxLength={128}
              disabled={busy}
            />
            {fieldMessage("confirmation")}
          </label>
        )}
        {error && (
          <p
            ref={errorRef}
            tabIndex={-1}
            id="auth-form-error"
            role="alert"
            className="text-sm text-red-700 dark:text-red-300"
          >
            {error}
            {invalidFields.length > 0 &&
              ` (${invalidFields.map((field) => t(`auth.${field}`)).join(", ")})`}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary w-full"
          disabled={busy}
          aria-describedby={error ? "auth-form-error" : undefined}
        >
          {busy ? t("common.loading") : t(`auth.${kind}`)}
        </button>
      </form>
      <p className="mt-5 text-sm text-stone-600 dark:text-stone-300">
        {t(`auth.${alternate}Prompt`)}{" "}
        <Link
          className="font-semibold underline"
          to={`/${alternate}?returnTo=${encodeURIComponent(destination)}`}
        >
          {t(`auth.${alternate}`)}
        </Link>
      </p>
    </>
  );
}

/** Checks the sign-up form can answer by itself, in the order the fields appear. */
function localFieldError(
  email: string,
  username: string,
  password: string,
  confirmation: FormDataEntryValue | null,
): { field: AuthField; key: string } | null {
  const handle = username.trim();
  if (handle.length < 3 || handle.length > 32 || !/^[A-Za-z0-9_-]+$/.test(handle))
    return { field: "username", key: "auth.fieldErrors.usernameInvalid" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    return { field: "email", key: "auth.fieldErrors.emailInvalid" };
  if (password.length < 8) return { field: "password", key: "auth.fieldErrors.passwordTooShort" };
  if (password.length > 128) return { field: "password", key: "auth.fieldErrors.passwordTooLong" };
  if (password !== confirmation)
    return { field: "confirmation", key: "auth.errors.passwordMismatch" };
  return null;
}
