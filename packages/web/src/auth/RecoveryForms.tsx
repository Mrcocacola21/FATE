import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { accountApi, clearFragmentToken, readFragmentToken } from "../api/accountApi";
import { validationFields } from "../api/client";
import { useI18n } from "../i18n";
import { endAppLoading, gatherApp } from "./appLoading";
import { useAuthStore } from "./authStore";
import { prepareCoverOpening } from "./coverOpening";
import { authErrorMessage } from "./errorMessage";
import { safeReturnTo } from "./safeReturnTo";

/** The cover's heading block, shared by every account-email step. */
function CoverHeading({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <p className="section-kicker">{t("auth.brand")}</p>
      <h1 className="mt-2 text-2xl font-bold">{title}</h1>
      {children && <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">{children}</p>}
    </>
  );
}

function FormError({ text }: { text: string | null }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (text) ref.current?.focus();
  }, [text]);
  if (!text) return null;
  return (
    <p
      ref={ref}
      tabIndex={-1}
      id="auth-form-error"
      role="alert"
      className="text-sm text-red-700 dark:text-red-300"
    >
      {text}
    </p>
  );
}

function BackToSignIn() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const destination = safeReturnTo(params.get("returnTo"));
  const query = new URLSearchParams({ returnTo: destination });
  return (
    <p className="mt-5 text-center text-sm text-stone-600 dark:text-stone-300">
      <Link className="font-semibold underline" to={`/login?${query.toString()}`}>
        {t("auth.forgot.back")}
      </Link>
    </p>
  );
}

/** "Forgot password?": always the same answer, whether or not the address has an account. */
export function ForgotPasswordForm() {
  const { t } = useI18n();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    if (!email) {
      setError(t("auth.errors.required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await accountApi.requestPasswordReset(email);
      setSent(true);
    } catch (failure) {
      setError(authErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };
  if (sent)
    return (
      <>
        <CoverHeading title={t("auth.forgot.sentTitle")}>{t("auth.forgot.sent")}</CoverHeading>
        <BackToSignIn />
      </>
    );
  return (
    <>
      <CoverHeading title={t("auth.forgot.title")}>{t("auth.forgot.description")}</CoverHeading>
      <form
        onSubmit={(event) => void submit(event)}
        className="mt-6 grid gap-4"
        aria-label={t("auth.forgot.title")}
        aria-busy={busy}
      >
        <label className="grid gap-1.5 text-sm font-semibold" htmlFor="auth-email">
          {t("auth.email")}
          <input
            id="auth-email"
            name="email"
            className="field-control"
            type="email"
            autoComplete="email"
            required
            maxLength={320}
            disabled={busy}
          />
        </label>
        <FormError text={error} />
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? t("common.loading") : t("auth.forgot.submit")}
        </button>
      </form>
      <BackToSignIn />
    </>
  );
}

/** The page the emailed reset link opens: the token comes in the #fragment. */
export function ResetPasswordForm() {
  const { t } = useI18n();
  const [token] = useState(readFragmentToken);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(!token);
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  useEffect(clearFragmentToken, []);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !token) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    if (!password) {
      setError(t("auth.errors.required"));
      return;
    }
    if (password !== fields.get("confirmation")) {
      setError(t("auth.errors.passwordMismatch"));
      return;
    }
    setBusy(true);
    setError(null);
    setInvalidFields([]);
    try {
      await accountApi.resetPassword(token, password);
      setDone(true);
    } catch (failure) {
      if ((failure as { code?: string }).code === "INVALID_RESET_TOKEN") setInvalid(true);
      setInvalidFields(validationFields(failure).map((field) => field.path));
      setError(authErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };
  if (done)
    return (
      <>
        <CoverHeading title={t("auth.reset.doneTitle")}>{t("auth.reset.done")}</CoverHeading>
        <BackToSignIn />
      </>
    );
  if (invalid)
    return (
      <>
        <CoverHeading title={t("auth.reset.title")}>{t("auth.reset.invalid")}</CoverHeading>
        <p className="mt-6">
          <Link className="btn btn-primary w-full" to="/forgot-password">
            {t("auth.reset.requestNew")}
          </Link>
        </p>
        <BackToSignIn />
      </>
    );
  return (
    <>
      <CoverHeading title={t("auth.reset.title")}>{t("auth.reset.description")}</CoverHeading>
      <form
        onSubmit={(event) => void submit(event)}
        className="mt-6 grid gap-4"
        aria-label={t("auth.reset.title")}
        aria-busy={busy}
      >
        <label className="grid gap-1.5 text-sm font-semibold" htmlFor="auth-password">
          {t("auth.reset.newPassword")}
          <input
            id="auth-password"
            name="password"
            aria-invalid={invalidFields.includes("password")}
            className="field-control"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            disabled={busy}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold" htmlFor="auth-confirmation">
          {t("auth.confirmPassword")}
          <input
            id="auth-confirmation"
            name="confirmation"
            className="field-control"
            type="password"
            autoComplete="new-password"
            required
            maxLength={128}
            disabled={busy}
          />
        </label>
        <FormError text={error} />
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? t("common.loading") : t("auth.reset.submit")}
        </button>
      </form>
    </>
  );
}

/**
 * The page the emailed sign-in link opens. In the browser that asked to sign in it signs in and
 * the cover opens; anywhere else it only confirms the device.
 */
export function VerifyDeviceForm() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const completeSignIn = useAuthStore((state) => state.completeSignIn);
  const [token] = useState(readFragmentToken);
  const [state, setState] = useState<"working" | "approved" | "expired">(
    token ? "working" : "expired",
  );
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    clearFragmentToken();
    if (!token || started.current) return;
    started.current = true;
    void (async () => {
      try {
        const outcome = await accountApi.verifyLoginLink(token);
        if ("approved" in outcome) {
          setState("approved");
          return;
        }
        await completeSignIn(async () => outcome);
        await gatherApp();
        prepareCoverOpening().play();
        endAppLoading();
        void navigate("/", { replace: true });
      } catch (failure) {
        endAppLoading();
        const code = (failure as { code?: string }).code;
        setState("expired");
        if (code !== "VERIFICATION_EXPIRED") setError(authErrorMessage(failure, t));
      }
    })();
  }, [token, completeSignIn, navigate, t]);
  if (state === "approved")
    return (
      <>
        <CoverHeading title={t("auth.device.approvedTitle")}>
          {t("auth.device.approved")}
        </CoverHeading>
        <BackToSignIn />
      </>
    );
  if (state === "expired")
    return (
      <>
        <CoverHeading title={t("auth.device.linkTitle")}>
          {error ?? t("auth.device.linkExpired")}
        </CoverHeading>
        <BackToSignIn />
      </>
    );
  return (
    <CoverHeading title={t("auth.device.linkTitle")}>
      <span role="status">{t("auth.device.linkWorking")}</span>
    </CoverHeading>
  );
}
