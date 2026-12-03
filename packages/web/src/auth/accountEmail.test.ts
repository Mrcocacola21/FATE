import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, createApiClient } from "../api/client";
import { createAuthApi, parseDeviceApproval, parseLoginResult } from "../api/authApi";
import { createAuthenticatedClient } from "../api/authenticatedClient";
import { deviceLabel } from "../profile/AccountSecurity";
import { translate } from "../i18n";
import { createAuthStore } from "./createAuthStore";
import { authErrorMessage, authFieldError } from "./errorMessage";
import type { AuthApi, AuthUser } from "./types";

const user: AuthUser = {
  id: "u1",
  email: "player@example.test",
  role: "USER",
  username: "Player",
  displayName: null,
  avatarUrl: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};
const credentials = { user, accessToken: "access", accessTokenExpiresIn: 900 };
const verification = { challengeId: "c1", email: "pl****@example.test", expiresIn: 900 };
const immediate = <T>(operation: () => Promise<T>) => operation();

function api(overrides: Partial<AuthApi> = {}): AuthApi {
  return {
    login: async () => credentials,
    register: async () => credentials,
    refresh: async () => ({ accessToken: "r", accessTokenExpiresIn: 900 }),
    getMe: async () => user,
    logout: async () => undefined,
    ...overrides,
  };
}

test("login responses: credentials or an emailed-code step, nothing else", () => {
  assert.deepEqual(parseLoginResult(credentials), credentials);
  assert.deepEqual(parseLoginResult({ verification }), { verification });
  assert.throws(() => parseLoginResult({ verification: { challengeId: 1 } }), ApiError);
  assert.deepEqual(parseLoginResult({ emailVerification: verification }), {
    emailVerification: verification,
  });
  assert.throws(() => parseLoginResult({ emailVerification: {} }), ApiError);
  assert.deepEqual(parseDeviceApproval({ approved: true }), { approved: true });
  assert.deepEqual(parseDeviceApproval(credentials), credentials);
  assert.throws(() => parseDeviceApproval({ approved: false }), ApiError);
});

test("a new device does not sign in until the code is confirmed", async () => {
  const store = createAuthStore(api({ login: async () => ({ verification }) }), immediate);
  assert.deepEqual(
    await store.getState().login({ email: user.email, password: "password" }),
    { ...verification, purpose: "device" },
  );
  assert.notEqual(store.getState().status, "authenticated");
  assert.equal(store.getState().accessToken, null);
  assert.equal(store.getState().operation, null);
  await store.getState().completeSignIn(async () => credentials);
  assert.equal(store.getState().status, "authenticated");
  assert.equal(store.getState().accessToken, "access");
  // A trusted device goes straight in, as before.
  const trusted = createAuthStore(api(), immediate);
  assert.equal(await trusted.getState().login({ email: user.email, password: "password" }), null);
  assert.equal(trusted.getState().status, "authenticated");
});

test("the real client sends the device step to the store unchanged", async () => {
  const client = createApiClient(
    "http://api.test",
    async () =>
      new Response(JSON.stringify({ verification }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  assert.deepEqual(await createAuthApi(client).login({ email: "a@b.c", password: "x" }), {
    verification,
  });
});

test("only the Bearer auth routes go through the authenticated client", async () => {
  const seen: string[] = [];
  const client = createApiClient("http://api.test", async (input) => {
    seen.push(String(input));
    return new Response(null, { status: 204 });
  });
  const store = createAuthStore(api(), immediate);
  await store.getState().login({ email: user.email, password: "password" });
  const authenticated = createAuthenticatedClient(client, store);
  for (const path of [
    "/api/auth/devices",
    "/api/auth/devices/abc",
    "/api/auth/sessions/revoke-all",
  ])
    await authenticated.request(path, () => undefined, { method: "POST" });
  assert.equal(seen.length, 3);
  for (const path of ["/api/auth/refresh", "/api/auth/password/reset", "/api/auth/devices/a/b"])
    await assert.rejects(
      authenticated.request(path, () => undefined),
      ApiError,
    );
});

test("account email errors have their own words", () => {
  const message = (code: string) => authErrorMessage(new ApiError(code, 400), translate);
  assert.equal(message("INVALID_VERIFICATION_CODE"), translate("auth.device.invalidCode"));
  assert.equal(message("VERIFICATION_EXPIRED"), translate("auth.device.expired"));
  assert.equal(message("INVALID_RESET_TOKEN"), translate("auth.reset.invalid"));
  assert.equal(message("MAIL_UNAVAILABLE"), translate("auth.errors.mailUnavailable"));
  assert.equal(message("SOMETHING_NEW"), translate("auth.errors.fallback"));
});

test("device labels name the browser and system, never the raw agent", () => {
  assert.equal(
    deviceLabel(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    ),
    "Chrome · Windows",
  );
  assert.equal(
    deviceLabel(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
    ),
    "Safari · iOS",
  );
  assert.equal(
    deviceLabel("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"),
    "Firefox · Linux",
  );
  assert.equal(deviceLabel("Mozilla/5.0 Edg/131.0 Chrome/131.0 (Macintosh)"), "Edge · macOS");
  assert.equal(deviceLabel("curl/8.0"), null);
  assert.equal(deviceLabel(null), null);
});

test("a new account waits for its email code; an unverified sign-in goes back to it", async () => {
  const store = createAuthStore(
    api({
      register: async () => ({ emailVerification: verification }),
      login: async () => ({ emailVerification: verification }),
    }),
    immediate,
  );
  assert.deepEqual(
    await store.getState().register({ email: user.email, username: "Player", password: "x" }),
    { ...verification, purpose: "email" },
  );
  assert.notEqual(store.getState().status, "authenticated");
  assert.equal(store.getState().accessToken, null);
  assert.deepEqual(await store.getState().login({ email: user.email, password: "x" }), {
    ...verification,
    purpose: "email",
  });
  await store.getState().completeSignIn(async () => credentials);
  assert.equal(store.getState().status, "authenticated");
  // Without account email, sign-up signs straight in as before.
  const plain = createAuthStore(api(), immediate);
  assert.equal(
    await plain.getState().register({ email: user.email, username: "Player", password: "x" }),
    null,
  );
  assert.equal(plain.getState().status, "authenticated");
});

test("each sign-up refusal names its field and its reason", () => {
  const field = (code: string, details?: Record<string, unknown>) =>
    authFieldError(new ApiError(code, 400, "", details), translate);
  const cases: [string, string, string][] = [
    ["EMAIL_ALREADY_REGISTERED", "email", "auth.errors.emailTaken"],
    ["EMAIL_UNDELIVERABLE", "email", "auth.fieldErrors.emailUndeliverable"],
    ["USERNAME_ALREADY_TAKEN", "username", "auth.errors.usernameTaken"],
    ["PASSWORD_TOO_COMMON", "password", "auth.fieldErrors.passwordTooCommon"],
    ["PASSWORD_MATCHES_IDENTITY", "password", "auth.fieldErrors.passwordMatchesIdentity"],
    ["PASSWORD_TOO_SIMPLE", "password", "auth.fieldErrors.passwordTooSimple"],
  ];
  for (const [code, name, key] of cases)
    assert.deepEqual(field(code), { field: name, message: translate(key) }, code);
  const invalid = (path: string, message: string) =>
    field("VALIDATION_ERROR", { fields: [{ path, message }] });
  assert.deepEqual(invalid("password", "Value is below the allowed minimum."), {
    field: "password",
    message: translate("auth.fieldErrors.passwordTooShort"),
  });
  assert.deepEqual(invalid("password", "Value exceeds the allowed maximum."), {
    field: "password",
    message: translate("auth.fieldErrors.passwordTooLong"),
  });
  assert.equal(invalid("email", "Invalid value.")?.message, translate("auth.fieldErrors.emailInvalid"));
  assert.equal(invalid("username", "Invalid value.")?.field, "username");
  assert.equal(field("RATE_LIMITED"), null);
  assert.equal(field("VALIDATION_ERROR"), null);
  // Reset password reuses the same words for a weak new password.
  assert.equal(
    authErrorMessage(new ApiError("PASSWORD_TOO_COMMON", 400), translate),
    translate("auth.fieldErrors.passwordTooCommon"),
  );
});
