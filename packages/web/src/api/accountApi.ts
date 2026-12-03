import { authClient } from "../auth/authStore";
import { API_BASE } from "./config";
import { ApiError, createApiClient, isRecord } from "./client";
import { parseAccountCredentials, parseDeviceApproval, parseLoginResult } from "./authApi";
import type { LoginVerification } from "../auth/types";

/** Password reset, new-device codes and trusted devices (server: ACCOUNT_EMAIL_ENABLED). */
const client = createApiClient(API_BASE);
const nothing = () => undefined;

export interface TrustedDevice {
  id: string;
  userAgent: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  trustedAt: string;
  current: boolean;
}

function devices(value: unknown): TrustedDevice[] {
  if (!isRecord(value) || !Array.isArray(value.devices)) throw new ApiError("INVALID_RESPONSE");
  return value.devices.map((device: unknown) => {
    if (
      !isRecord(device) ||
      typeof device.id !== "string" ||
      typeof device.lastSeenAt !== "string" ||
      typeof device.current !== "boolean"
    )
      throw new ApiError("INVALID_RESPONSE");
    return device as unknown as TrustedDevice;
  });
}

const post = (path: string, body: unknown) => ({
  method: "POST",
  body: JSON.stringify(body),
  path,
});

let features: Promise<boolean> | null = null;

export const accountApi = {
  /** Whether "Forgot password?" and device codes exist on this server; asked once per page load. */
  emailFlows(): Promise<boolean> {
    features ??= client
      .request("/api/auth/features", (value) => isRecord(value) && value.emailFlows === true)
      .catch(() => {
        features = null;
        return false;
      });
    return features;
  },
  verifyLoginCode(challengeId: string, code: string) {
    const { path, ...options } = post("/api/auth/login/verify", { challengeId, code });
    return client.request(path, parseAccountCredentials, options);
  },
  /** The sign-up code: confirms the email and signs in. */
  verifyEmailCode(challengeId: string, code: string) {
    const { path, ...options } = post("/api/auth/register/verify", { challengeId, code });
    return client.request(path, parseAccountCredentials, options);
  },
  resendEmailCode(challengeId: string): Promise<LoginVerification> {
    const { path, ...options } = post("/api/auth/register/resend", { challengeId });
    return client.request(path, (value) => {
      const result = parseLoginResult(value);
      if (!("emailVerification" in result)) throw new ApiError("INVALID_RESPONSE");
      return result.emailVerification;
    }, options);
  },
  verifyLoginLink(token: string) {
    const { path, ...options } = post("/api/auth/login/verify-link", { token });
    return client.request(path, parseDeviceApproval, options);
  },
  requestPasswordReset(email: string) {
    const { path, ...options } = post("/api/auth/password/forgot", { email });
    return client.request(path, nothing, options);
  },
  resetPassword(token: string, password: string) {
    const { path, ...options } = post("/api/auth/password/reset", { token, password });
    return client.request(path, nothing, options);
  },
  listDevices() {
    return authClient.request("/api/auth/devices", devices);
  },
  removeDevice(id: string) {
    return authClient.request(`/api/auth/devices/${encodeURIComponent(id)}`, nothing, {
      method: "DELETE",
    });
  },
  signOutEverywhere() {
    return authClient.request("/api/auth/sessions/revoke-all", nothing, { method: "POST" });
  },
};

/** The #token=… fragment of an emailed link; fragments never reach servers or referrers. */
export function readFragmentToken(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.hash.slice(1)).get("token");
}

/** Drops the token from the address bar so it does not stay in history. */
export function clearFragmentToken(): void {
  if (typeof window === "undefined" || !window.location.hash) return;
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}`,
  );
}
