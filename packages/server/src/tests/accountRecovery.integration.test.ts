import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { configureTestDatabase } from "./testDatabase";
import { mailOutbox } from "../mail/mailer";
import { assertDocumentedResponse } from "./assertDocumentedResponse";
import { hashSecretToken } from "../auth/accountEmail";

function cookie(response: LightMyRequestResponse, name: string): string | undefined {
  return response.cookies.find((value) => value.name === name)?.value || undefined;
}

function expectError(response: LightMyRequestResponse, status: number, code: string) {
  assert.equal(response.statusCode, status, response.body);
  assert.equal(response.json().error.code, code);
}

async function eventually<T>(read: () => T | undefined): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("timed out waiting for mail");
}

async function run() {
  configureTestDatabase();
  process.env.NODE_ENV = "test";
  process.env.LOG_LEVEL = "silent";
  process.env.WEB_ORIGIN = "http://localhost:5173";
  process.env.ACCOUNT_EMAIL_ENABLED = "true";
  delete process.env.MAIL_DRIVER;
  delete process.env.SMTP_URL;
  delete process.env.SMTP_HOST;
  process.env.JWT_ACCESS_SECRET = "recovery-integration-access-0123456789012345";
  process.env.JWT_REFRESH_SECRET = "recovery-integration-refresh-012345678901234";
  const [{ PrismaClient }, { buildServer }] = await Promise.all([
    import("@prisma/client"),
    import("../index"),
  ]);
  const database = new PrismaClient();
  const server = await buildServer();
  const suffix = randomUUID().slice(0, 12);
  const email = `recovery-${suffix}@example.test`;
  const password = "recovery password one";
  let requestNumber = 1;
  const request = (
    method: "GET" | "POST" | "DELETE",
    endpoint: string,
    options: { payload?: object; refresh?: string; device?: string; access?: string } = {},
  ) => {
    const cookies = [
      options.refresh ? `fate_refresh=${options.refresh}` : "",
      options.device ? `fate_device=${options.device}` : "",
    ].filter(Boolean);
    return server.inject({
      method,
      url: `/api/auth/${endpoint}`,
      payload: options.payload,
      remoteAddress: `127.2.${Math.floor(requestNumber / 250)}.${(requestNumber++ % 250) + 1}`,
      headers: {
        origin: process.env.WEB_ORIGIN,
        "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36",
        ...(cookies.length ? { cookie: cookies.join("; ") } : {}),
        ...(options.access ? { authorization: `Bearer ${options.access}` } : {}),
      },
    });
  };
  const mailTo = (to: string, after: number) =>
    eventually(() => mailOutbox.slice(after).find((message) => message.to === to));
  const codeOf = (text: string) => /: (\d{6})$/m.exec(text)![1];
  const linkTokenOf = (text: string) => /#token=([A-Za-z0-9_-]{43})/.exec(text)![1];

  try {
    const features = await request("GET", "features");
    assert.equal(features.statusCode, 200);
    assert.deepEqual(features.json(), { emailFlows: true });

    // Each sign-up refusal names its field, before anything is written.
    const signUp = (fields: { email?: string; username?: string; password?: string }) =>
      request("POST", "register", {
        payload: { email, username: `rec_${suffix}`, password, ...fields },
      });
    expectError(await signUp({ password: "Password2024!" }), 400, "PASSWORD_TOO_COMMON");
    expectError(await signUp({ password: `rec_${suffix}!x` }), 400, "PASSWORD_MATCHES_IDENTITY");
    expectError(await signUp({ password: "abababababab" }), 400, "PASSWORD_TOO_SIMPLE");
    expectError(await signUp({ password: "short" }), 400, "VALIDATION_ERROR");
    assert.equal(await database.user.count({ where: { email } }), 0);

    // With account email on, the account starts unverified and waits for the emailed code.
    let outboxMark = mailOutbox.length;
    const registered = await signUp({});
    assert.equal(registered.statusCode, 201, registered.body);
    assertDocumentedResponse("RegisterResult", registered.json());
    assert.equal("accessToken" in registered.json(), false);
    assert.equal(cookie(registered, "fate_refresh"), undefined);
    const homeDevice = cookie(registered, "fate_device");
    assert(homeDevice);
    assert.match(String(registered.headers["set-cookie"]), /fate_device=[^;]+;.*HttpOnly/);
    const signUpStep = registered.json().emailVerification;
    assert.equal(signUpStep.email.includes(suffix), false);
    const account = await database.user.findUniqueOrThrow({ where: { email } });
    const userId = account.id;
    assert.equal(account.emailVerifiedAt, null);
    assert.equal(await database.authSession.count({ where: { userId } }), 0);
    const signUpMail = await mailTo(email, outboxMark);
    const signUpCode = codeOf(signUpMail.text);
    const codeRow = await database.emailVerificationCode.findUniqueOrThrow({
      where: { id: signUpStep.challengeId },
    });
    assert.equal(codeRow.codeHash.includes(signUpCode), false);

    // Taken identifiers are named precisely now that the account exists.
    expectError(await signUp({ username: `other_${suffix}` }), 409, "EMAIL_ALREADY_REGISTERED");
    expectError(
      await signUp({ email: `other-${suffix}@example.test` }),
      409,
      "USERNAME_ALREADY_TAKEN",
    );

    // An unverified account cannot sign in: the password leads back to the code step,
    // reusing the code just sent instead of mailing another.
    outboxMark = mailOutbox.length;
    const unverified = await request("POST", "login", {
      payload: { email, password },
      device: homeDevice,
    });
    assert.equal(unverified.statusCode, 200, unverified.body);
    assertDocumentedResponse("LoginResult", unverified.json());
    assert.equal("accessToken" in unverified.json(), false);
    assert.equal(unverified.json().emailVerification.challengeId, signUpStep.challengeId);
    assert.equal(mailOutbox.length, outboxMark);
    expectError(
      await request("POST", "register/resend", {
        payload: { challengeId: signUpStep.challengeId },
      }),
      429,
      "RATE_LIMITED",
    );
    const wrongCode = signUpCode === "000000" ? "000001" : "000000";
    expectError(
      await request("POST", "register/verify", {
        payload: { challengeId: signUpStep.challengeId, code: wrongCode },
      }),
      400,
      "INVALID_VERIFICATION_CODE",
    );
    const verifiedSignUp = await request("POST", "register/verify", {
      payload: { challengeId: signUpStep.challengeId, code: signUpCode },
      device: homeDevice,
    });
    assert.equal(verifiedSignUp.statusCode, 200, verifiedSignUp.body);
    assertDocumentedResponse("AuthSessionCredentials", verifiedSignUp.json());
    assert.equal(verifiedSignUp.json().user.id, userId);
    assert(cookie(verifiedSignUp, "fate_refresh"));
    assert((await database.user.findUniqueOrThrow({ where: { id: userId } })).emailVerifiedAt);
    expectError(
      await request("POST", "register/verify", {
        payload: { challengeId: signUpStep.challengeId, code: signUpCode },
      }),
      400,
      "VERIFICATION_EXPIRED",
    );
    // The browser that entered the code is trusted.
    const stored = await database.userDevice.findMany({ where: { userId } });
    assert.equal(stored.length, 1);
    assert(stored[0].trustedAt);
    assert.notEqual(stored[0].tokenHash, homeDevice);
    console.log("account recovery integration: sign-up code and field errors passed");

    // A trusted device skips the code.
    const trusted = await request("POST", "login", {
      payload: { email, password },
      device: homeDevice,
    });
    assert.equal(trusted.statusCode, 200, trusted.body);
    assert(trusted.json().accessToken);
    assertDocumentedResponse("LoginResult", trusted.json());
    console.log("account recovery integration: trusted device skips the code");

    // A new device is blocked until verified: no tokens, an emailed code instead.
    outboxMark = mailOutbox.length;
    const blocked = await request("POST", "login", { payload: { email, password } });
    assert.equal(blocked.statusCode, 200, blocked.body);
    assertDocumentedResponse("LoginResult", blocked.json());
    assert.equal("accessToken" in blocked.json(), false);
    assert.equal(cookie(blocked, "fate_refresh"), undefined);
    const newDevice = cookie(blocked, "fate_device");
    assert(newDevice && newDevice !== homeDevice);
    const { challengeId, email: masked } = blocked.json().verification;
    assert.equal(masked.includes(suffix), false);
    const deviceMail = await mailTo(email, outboxMark);
    const code = codeOf(deviceMail.text);
    const challengeRow = await database.loginChallenge.findUniqueOrThrow({
      where: { id: challengeId },
    });
    assert.equal(challengeRow.codeHash.includes(code), false);
    // Wrong password still says nothing about devices and sends nothing.
    outboxMark = mailOutbox.length;
    expectError(
      await request("POST", "login", { payload: { email, password: "wrong password!" } }),
      401,
      "INVALID_CREDENTIALS",
    );
    assert.equal(mailOutbox.length, outboxMark);
    // The code works only from the browser that asked, once.
    expectError(
      await request("POST", "login/verify", { payload: { challengeId, code }, device: homeDevice }),
      400,
      "VERIFICATION_EXPIRED",
    );
    const wrong = code === "000000" ? "000001" : "000000";
    expectError(
      await request("POST", "login/verify", {
        payload: { challengeId, code: wrong },
        device: newDevice,
      }),
      400,
      "INVALID_VERIFICATION_CODE",
    );
    const verified = await request("POST", "login/verify", {
      payload: { challengeId, code },
      device: newDevice,
    });
    assert.equal(verified.statusCode, 200, verified.body);
    assertDocumentedResponse("AuthSessionCredentials", verified.json());
    const newDeviceRefresh = cookie(verified, "fate_refresh");
    assert(newDeviceRefresh);
    expectError(
      await request("POST", "login/verify", { payload: { challengeId, code }, device: newDevice }),
      400,
      "VERIFICATION_EXPIRED",
    );
    const again = await request("POST", "login", {
      payload: { email, password },
      device: newDevice,
    });
    assert(again.json().accessToken, "the verified device is trusted from now on");
    console.log("account recovery integration: new device blocked until verified, code single-use");

    // Attempts are limited and codes expire.
    const thirdDevice = cookie(
      await request("POST", "login", { payload: { email, password } }),
      "fate_device",
    );
    const attemptsChallenge = await database.loginChallenge.findFirstOrThrow({
      where: { userId, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    for (let i = 0; i < 5; i++)
      expectError(
        await request("POST", "login/verify", {
          payload: { challengeId: attemptsChallenge.id, code: "999999" },
          device: thirdDevice,
        }),
        400,
        // A one-in-a-million hit on 999999 would still fail on the following assertions.
        "INVALID_VERIFICATION_CODE",
      );
    const thirdMail = mailOutbox.filter((message) => message.to === email).at(-1)!;
    expectError(
      await request("POST", "login/verify", {
        payload: { challengeId: attemptsChallenge.id, code: codeOf(thirdMail.text) },
        device: thirdDevice,
      }),
      400,
      "VERIFICATION_EXPIRED",
    );
    outboxMark = mailOutbox.length;
    const expiring = await request("POST", "login", {
      payload: { email, password },
      device: thirdDevice,
    });
    const expiringMail = await mailTo(email, outboxMark);
    await database.loginChallenge.update({
      where: { id: expiring.json().verification.challengeId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expectError(
      await request("POST", "login/verify", {
        payload: {
          challengeId: expiring.json().verification.challengeId,
          code: codeOf(expiringMail.text),
        },
        device: thirdDevice,
      }),
      400,
      "VERIFICATION_EXPIRED",
    );
    expectError(
      await request("POST", "login/verify-link", {
        payload: { token: linkTokenOf(expiringMail.text) },
        device: thirdDevice,
      }),
      400,
      "VERIFICATION_EXPIRED",
    );
    console.log("account recovery integration: attempts and expiry enforced");

    // The emailed link signs in the same browser.
    outboxMark = mailOutbox.length;
    await request("POST", "login", { payload: { email, password }, device: thirdDevice });
    const linkMail = await mailTo(email, outboxMark);
    const linked = await request("POST", "login/verify-link", {
      payload: { token: linkTokenOf(linkMail.text) },
      device: thirdDevice,
    });
    assert.equal(linked.statusCode, 200, linked.body);
    assertDocumentedResponse("DeviceApproval", linked.json());
    assert(linked.json().accessToken);

    // Existing sessions from before device tracking keep their browser trusted.
    const legacy = await request("POST", "login", {
      payload: { email, password },
      device: homeDevice,
    });
    const legacyRefresh = cookie(legacy, "fate_refresh")!;
    const legacySession = await database.authSession.findFirstOrThrow({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    await database.authSession.update({
      where: { id: legacySession.id },
      data: { deviceId: null },
    });
    const legacyRefreshed = await request("POST", "refresh", { refresh: legacyRefresh });
    assert.equal(legacyRefreshed.statusCode, 200, legacyRefreshed.body);
    const legacyDevice = cookie(legacyRefreshed, "fate_device");
    assert(legacyDevice);
    const afterUpgrade = await request("POST", "login", {
      payload: { email, password },
      device: legacyDevice,
    });
    assert(
      afterUpgrade.json().accessToken,
      "a browser with a live pre-deploy session is not asked for a code",
    );
    console.log("account recovery integration: link sign-in and legacy sessions passed");

    // Devices: list, the current one marked, remove one and its sessions end.
    const access = afterUpgrade.json().accessToken as string;
    const devices = await request("GET", "devices", { access, device: legacyDevice });
    assert.equal(devices.statusCode, 200, devices.body);
    assertDocumentedResponse("TrustedDevices", devices.json());
    const list = devices.json().devices as { id: string; current: boolean }[];
    assert.equal(list.filter((device) => device.current).length, 1);
    assert(list.length >= 4);
    const newDeviceRow = await database.userDevice.findUniqueOrThrow({
      where: { userId_tokenHash: { userId, tokenHash: hashSecretToken(newDevice) } },
    });
    assert(list.some((device) => device.id === newDeviceRow.id && !device.current));
    assert(
      await database.authSession.count({ where: { deviceId: newDeviceRow.id, revokedAt: null } }),
    );
    const removed = await request("DELETE", `devices/${newDeviceRow.id}`, { access });
    assert.equal(removed.statusCode, 204, removed.body);
    expectError(
      await request("DELETE", `devices/${newDeviceRow.id}`, { access }),
      404,
      "DEVICE_NOT_FOUND",
    );
    assert.equal(
      await database.authSession.count({ where: { deviceId: newDeviceRow.id, revokedAt: null } }),
      0,
    );
    expectError(
      await request("POST", "refresh", { refresh: newDeviceRefresh, device: newDevice }),
      401,
      "INVALID_REFRESH_TOKEN",
    );
    expectError(await request("GET", "devices"), 401, "UNAUTHORIZED");
    console.log("account recovery integration: device list and removal passed");

    // Password reset: no enumeration, single use, revokes every session.
    outboxMark = mailOutbox.length;
    const unknown = await request("POST", "password/forgot", {
      payload: { email: `nobody-${suffix}@example.test` },
    });
    const known = await request("POST", "password/forgot", { payload: { email } });
    assert.equal(unknown.statusCode, 204);
    assert.equal(known.statusCode, 204);
    assert.equal(unknown.body, known.body);
    const resetMail = await mailTo(email, outboxMark);
    assert.equal(
      mailOutbox.slice(outboxMark).some((m) => m.to.startsWith("nobody-")),
      false,
    );
    const resetToken = linkTokenOf(resetMail.text);
    const resetRow = await database.passwordResetToken.findFirstOrThrow({ where: { userId } });
    assert.notEqual(resetRow.tokenHash, resetToken);
    expectError(
      await request("POST", "password/reset", {
        payload: { token: resetToken, password: "short" },
      }),
      400,
      "VALIDATION_ERROR",
    );
    const newPassword = "recovery password two";
    const resetDevice = cookie(
      await request("POST", "login", { payload: { email, password } }),
      "fate_device",
    );
    const reset = await request("POST", "password/reset", {
      payload: { token: resetToken, password: newPassword },
      device: resetDevice,
    });
    assert.equal(reset.statusCode, 204, reset.body);
    assert.equal(await database.authSession.count({ where: { userId, revokedAt: null } }), 0);
    expectError(
      await request("POST", "password/reset", {
        payload: { token: resetToken, password: "third password!" },
      }),
      400,
      "INVALID_RESET_TOKEN",
    );
    expectError(
      await request("POST", "login", { payload: { email, password }, device: homeDevice }),
      401,
      "INVALID_CREDENTIALS",
    );
    const afterReset = await request("POST", "login", {
      payload: { email, password: newPassword },
      device: resetDevice,
    });
    assert(afterReset.json().accessToken, "the browser that reset the password is trusted");
    console.log("account recovery integration: password reset revokes sessions, single use");

    // Sign out everywhere.
    const second = await request("POST", "login", {
      payload: { email, password: newPassword },
      device: homeDevice,
    });
    const everywhere = await request("POST", "sessions/revoke-all", {
      access: afterReset.json().accessToken,
    });
    assert.equal(everywhere.statusCode, 204, everywhere.body);
    expectError(
      await request("POST", "refresh", { refresh: cookie(second, "fate_refresh") }),
      401,
      "INVALID_REFRESH_TOKEN",
    );
    expectError(
      await request("POST", "refresh", { refresh: cookie(afterReset, "fate_refresh") }),
      401,
      "INVALID_REFRESH_TOKEN",
    );
    console.log("account recovery integration: sign out everywhere passed");

    // With the flag off, sign-in behaves as before and trusts every browser.
    process.env.ACCOUNT_EMAIL_ENABLED = "false";
    const off = await request("POST", "login", { payload: { email, password: newPassword } });
    assert(off.json().accessToken);
    expectError(
      await request("POST", "password/forgot", { payload: { email } }),
      404,
      "EMAIL_FLOWS_DISABLED",
    );
    assert.deepEqual((await request("GET", "features")).json(), { emailFlows: false });
    process.env.ACCOUNT_EMAIL_ENABLED = "true";
    const offDevice = cookie(off, "fate_device");
    assert(
      (
        await request("POST", "login", {
          payload: { email, password: newPassword },
          device: offDevice,
        })
      ).json().accessToken,
    );
  } finally {
    await database.user.deleteMany({ where: { email } });
    await database.$disconnect();
    await server.close();
  }
  console.log("account recovery PostgreSQL integration tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
