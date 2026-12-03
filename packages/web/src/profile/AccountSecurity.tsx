import { useCallback, useEffect, useState } from "react";
import { accountApi, type TrustedDevice } from "../api/accountApi";
import { authStore } from "../auth/authStore";
import { useI18n } from "../i18n";

/** A short, human label from a user agent: browser and system, never the raw string. */
export function deviceLabel(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : null;
  const system = /Android/.test(userAgent)
    ? "Android"
    : /iPhone|iPad|iPod/.test(userAgent)
      ? "iOS"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : null;
  if (!browser && !system) return null;
  return [browser, system].filter(Boolean).join(" · ");
}

type Load =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; devices: TrustedDevice[] };

/** Profile settings: the browsers trusted for this account, and signing out everywhere. */
export function AccountSecurity() {
  const { t, language } = useI18n();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setLoad({ state: "ready", devices: await accountApi.listDevices() });
    } catch {
      setLoad({ state: "error" });
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const date = (value: string) =>
    new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(value),
    );
  const remove = async (device: TrustedDevice) => {
    setBusy(device.id);
    setError(null);
    try {
      await accountApi.removeDevice(device.id);
      // Forgetting this very browser ends its session too.
      if (device.current) await authStore.getState().logout();
      else await refresh();
    } catch {
      setError(t("auth.errors.fallback"));
    } finally {
      setBusy(null);
    }
  };
  const signOutEverywhere = async () => {
    setBusy("everywhere");
    setError(null);
    try {
      await accountApi.signOutEverywhere();
      await authStore.getState().logout();
    } catch {
      setError(t("auth.errors.fallback"));
      setBusy(null);
    }
  };
  return (
    <section className="account-security" aria-labelledby="account-security-title">
      <h3 id="account-security-title" className="grimoire-kicker">
        {t("profile.security.title")}
      </h3>
      <p className="mb-1 text-sm font-semibold">{t("profile.security.devices")}</p>
      <p className="text-xs text-muted">{t("profile.security.devicesHelp")}</p>
      {load.state === "loading" && <p className="mt-2 text-sm text-muted">{t("common.loading")}</p>}
      {load.state === "error" && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {t("profile.security.loadError")}
        </p>
      )}
      {load.state === "ready" && load.devices.length === 0 && (
        <p className="mt-2 text-sm text-muted">{t("profile.security.empty")}</p>
      )}
      {load.state === "ready" && load.devices.length > 0 && (
        <ul className="account-security__devices">
          {load.devices.map((device) => (
            <li key={device.id} className="account-security__device">
              <span className="account-security__device-name">
                {deviceLabel(device.userAgent) ?? t("profile.security.unknownDevice")}
                {device.current && (
                  <span className="account-security__current">{t("profile.security.current")}</span>
                )}
              </span>
              <span className="account-security__seen text-xs text-muted">
                {t("profile.security.lastSeen", { date: date(device.lastSeenAt) })}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm account-security__remove"
                disabled={busy !== null}
                aria-label={`${t("profile.security.remove")}: ${deviceLabel(device.userAgent) ?? t("profile.security.unknownDevice")}`}
                onClick={() => void remove(device)}
              >
                {t("profile.security.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="account-security__everywhere">
        {!confirming ? (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy !== null}
              onClick={() => setConfirming(true)}
            >
              {t("profile.security.signOutAll")}
            </button>
            <p className="text-xs text-muted">{t("profile.security.signOutAllHelp")}</p>
          </>
        ) : (
          <div role="group" aria-label={t("profile.security.signOutAll")}>
            <p className="text-sm">{t("profile.security.signOutAllConfirm")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busy !== null}
                onClick={() => void signOutEverywhere()}
              >
                {t("profile.security.signOutAll")}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy !== null}
                onClick={() => setConfirming(false)}
              >
                {t("common.cancel")}
              </button>
            </div>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
