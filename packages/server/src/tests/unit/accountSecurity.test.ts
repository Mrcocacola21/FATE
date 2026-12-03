import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type {
  EmailVerificationCode,
  LoginChallenge,
  PasswordResetToken,
  UserDevice,
} from "@prisma/client";
import {
  EMAIL_CODE_MAX_ATTEMPTS,
  EMAIL_CODE_RESEND_COOLDOWN_MS,
  EMAIL_CODE_TTL_MS,
  EMAIL_CODES_PER_WINDOW,
  LOGIN_CHALLENGE_MAX_ATTEMPTS,
  LOGIN_CHALLENGE_TTL_MS,
  PASSWORD_RESET_TTL_MS,
  hashLoginCode,
  hashSecretToken,
  isWellFormedSecretToken,
  maskEmail,
  newLoginCode,
  newSecretToken,
  readAccountEmailConfig,
  userAgentOf,
} from "../../auth/accountEmail";
import { AuthError } from "../../auth/authErrors";
import { TokenService } from "../../auth/tokens";
import { validateProductionEnvironment } from "../../config";
import {
  BrevoMailer,
  LogMailer,
  mailOutbox,
  parseAddress,
  readMailConfig,
  type Mailer,
} from "../../mail/mailer";
import { newDeviceMail, passwordResetMail } from "../../mail/templates";
import type {
  AccountRecoveryRepository,
  AuthSessionRepository,
  DeviceRepository,
  UserRepository,
} from "../../repositories";
import { AccountSecurityService } from "../../services/accountSecurityService";

const secret = "unit-refresh-secret-0123456789012345678901";

test("account email config is off by default and strict about values", () => {
  assert.deepEqual(readAccountEmailConfig({}), { enabled: false });
  assert.deepEqual(readAccountEmailConfig({ ACCOUNT_EMAIL_ENABLED: "true" }), { enabled: true });
  assert.throws(() => readAccountEmailConfig({ ACCOUNT_EMAIL_ENABLED: "yes" }));
});

test("mail config picks log in development and validates SMTP settings", () => {
  assert.equal(readMailConfig({}).driver, "log");
  assert.deepEqual(
    readMailConfig({ SMTP_URL: "smtps://u:p@smtp.example.test", MAIL_FROM: "FATE <a@b.test>" }),
    {
      driver: "smtp",
      from: "FATE <a@b.test>",
      smtp: { url: "smtps://u:p@smtp.example.test" },
    },
  );
  const host = readMailConfig({
    SMTP_HOST: "smtp.example.test",
    SMTP_PORT: "465",
    MAIL_FROM: "a@b.test",
  });
  assert.deepEqual(host.smtp, {
    host: "smtp.example.test",
    port: 465,
    secure: true,
    user: undefined,
    pass: undefined,
  });
  for (const env of [
    { SMTP_URL: "smtp://x.test" },
    { SMTP_URL: "https://x.test", MAIL_FROM: "a@b.test" },
    { MAIL_DRIVER: "smtp", MAIL_FROM: "a@b.test" },
    { SMTP_HOST: "x.test", SMTP_PORT: "70000", MAIL_FROM: "a@b.test" },
    { MAIL_DRIVER: "carrier-pigeon" },
  ])
    assert.throws(() => readMailConfig(env), Error, JSON.stringify(env));
});

test("the Brevo driver is chosen by its API key and posts the email over HTTPS", async () => {
  const config = readMailConfig({ BREVO_API_KEY: "xkeysib-test", MAIL_FROM: "FATE <a@b.test>" });
  assert.deepEqual(config, {
    driver: "brevo",
    from: "FATE <a@b.test>",
    brevoApiKey: "xkeysib-test",
  });
  assert.throws(() => readMailConfig({ MAIL_DRIVER: "brevo", MAIL_FROM: "a@b.test" }));
  assert.throws(() => readMailConfig({ BREVO_API_KEY: "k", MAIL_FROM: "no address" }));
  assert.deepEqual(parseAddress("FATE <a@b.test>"), { name: "FATE", email: "a@b.test" });
  assert.deepEqual(parseAddress("a@b.test"), { email: "a@b.test" });

  const calls: Array<{ url: string; init: RequestInit }> = [];
  const ok = new BrevoMailer("FATE <a@b.test>", "key", (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response("{}", { status: 201 });
  }) as typeof fetch);
  await ok.send({ to: "p@q.test", subject: "S", text: "T", html: "<p>H</p>" });
  assert.equal(calls[0].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal((calls[0].init.headers as Record<string, string>)["api-key"], "key");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    sender: { name: "FATE", email: "a@b.test" },
    to: [{ email: "p@q.test" }],
    subject: "S",
    htmlContent: "<p>H</p>",
    textContent: "T",
  });
  const refused = new BrevoMailer(
    "a@b.test",
    "key",
    (async () => new Response("unauthorized", { status: 401 })) as unknown as typeof fetch,
  );
  await assert.rejects(refused.send({ to: "p@q.test", subject: "S", text: "T", html: "H" }), /401/);
});

test("production refuses account email without a real mailer, and only then", () => {
  const production: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://localhost:5432/fate_test",
    DIRECT_URL: "postgresql://localhost:5432/fate_test",
    JWT_ACCESS_SECRET: "a".repeat(32),
    JWT_REFRESH_SECRET: "b".repeat(32),
    WEB_ORIGIN: "https://fate.example.test",
    AUTH_COOKIE_SAME_SITE: "none",
  };
  validateProductionEnvironment(production);
  validateProductionEnvironment({ ...production, ACCOUNT_EMAIL_ENABLED: "false" });
  assert.throws(
    () => validateProductionEnvironment({ ...production, ACCOUNT_EMAIL_ENABLED: "true" }),
    /requires a real mailer/,
  );
  assert.throws(() =>
    validateProductionEnvironment({
      ...production,
      ACCOUNT_EMAIL_ENABLED: "true",
      SMTP_URL: "smtp://x.test",
    }),
  );
  validateProductionEnvironment({
    ...production,
    ACCOUNT_EMAIL_ENABLED: "true",
    SMTP_URL: "smtp://user:pass@smtp.example.test:587",
    MAIL_FROM: "FATE <no-reply@fate.example.test>",
  });
  // Development keeps the log mailer.
  validateProductionEnvironment({ NODE_ENV: "development", ACCOUNT_EMAIL_ENABLED: "true" });
});

test("secrets, codes and labels", () => {
  const token = newSecretToken();
  assert(isWellFormedSecretToken(token));
  assert.equal(isWellFormedSecretToken("short"), false);
  assert.equal(isWellFormedSecretToken(`${token.slice(0, 42)}!`), false);
  assert.equal(hashSecretToken(token).length, 64);
  for (let i = 0; i < 50; i++) assert.match(newLoginCode(), /^\d{6}$/);
  const id = randomUUID();
  assert.notEqual(
    hashLoginCode(secret, id, "123456"),
    hashLoginCode(secret, randomUUID(), "123456"),
  );
  assert.notEqual(hashLoginCode(secret, id, "123456"), hashLoginCode(`${secret}x`, id, "123456"));
  assert.equal(maskEmail("player@example.com"), "pl****@example.com");
  assert.equal(maskEmail("a@example.com"), "a*@example.com");
  assert.equal(userAgentOf("Mozilla\u0000/5.0\n"), "Mozilla/5.0");
  assert.equal(userAgentOf(undefined), null);
  assert.equal(userAgentOf("x".repeat(900))?.length, 400);
});

test("emails carry the link and code, escaped, in the account's language", () => {
  const reset = passwordResetMail(
    "p@example.com",
    "uk",
    "https://fate.test/reset-password#token=abc",
  );
  assert.match(reset.subject, /пароля/);
  assert.match(reset.text, /#token=abc/);
  const device = newDeviceMail(
    "p@example.com",
    "en",
    "042917",
    "https://fate.test/v#token=x",
    "<script>",
  );
  assert.match(device.subject, /042917/);
  assert(!device.html.includes("<script>"));
});

/** In-memory stand-ins with the same single-use semantics as the Prisma repositories. */
function harness(options: { enabled?: boolean; failMail?: boolean } = {}) {
  let clock = new Date("2026-12-01T10:00:00Z");
  const devices: UserDevice[] = [];
  const challenges: LoginChallenge[] = [];
  const resets: PasswordResetToken[] = [];
  const emailCodes: EmailVerificationCode[] = [];
  const revoked: string[] = [];
  const passwords = new Map<string, string>();
  const user = {
    id: randomUUID(),
    email: "player@example.com",
    passwordHash: "old",
    blockedAt: null as Date | null,
    emailVerifiedAt: null as Date | null,
    profile: { preferredLanguage: "uk", username: "player_one" },
  };
  const deviceRepo = {
    async recordSeen(input: {
      userId: string;
      tokenHash: string;
      userAgent: string | null;
      now: Date;
      trust?: boolean;
    }) {
      let row = devices.find((d) => d.userId === input.userId && d.tokenHash === input.tokenHash);
      if (!row) {
        row = {
          id: randomUUID(),
          userId: input.userId,
          tokenHash: input.tokenHash,
          userAgent: input.userAgent,
          trustedAt: input.trust ? input.now : null,
          firstSeenAt: input.now,
          lastSeenAt: input.now,
        };
        devices.push(row);
      }
      return { ...row };
    },
    async trust(id: string, now: Date) {
      const row = devices.find((d) => d.id === id);
      if (row && !row.trustedAt) row.trustedAt = now;
    },
    async findById(id: string) {
      return devices.find((d) => d.id === id) ?? null;
    },
    async touch() {},
    async listTrusted(userId: string) {
      return devices.filter((d) => d.userId === userId && d.trustedAt);
    },
    async remove(userId: string, id: string) {
      const index = devices.findIndex((d) => d.id === id && d.userId === userId);
      if (index < 0) return false;
      devices.splice(index, 1);
      return true;
    },
  };
  const recovery = {
    async countChallengesSince(userId: string, since: Date) {
      return challenges.filter((c) => c.userId === userId && c.createdAt >= since).length;
    },
    async createChallenge(input: Omit<LoginChallenge, "attempts" | "consumedAt" | "createdAt">) {
      const row = { ...input, attempts: 0, consumedAt: null, createdAt: clock };
      challenges.push(row);
      return row;
    },
    async findChallenge(id: string) {
      const row = challenges.find((c) => c.id === id);
      return row ? { ...row, device: devices.find((d) => d.id === row.deviceId)! } : null;
    },
    async findChallengeByLink(hash: string) {
      const row = challenges.find((c) => c.linkTokenHash === hash);
      return row ? { ...row, device: devices.find((d) => d.id === row.deviceId)! } : null;
    },
    async spendAttempt(id: string, max: number, now: Date) {
      const row = challenges.find((c) => c.id === id);
      if (!row || row.consumedAt || row.expiresAt <= now || row.attempts >= max) return false;
      row.attempts++;
      return true;
    },
    async consumeChallenge(id: string, deviceId: string, now: Date) {
      const row = challenges.find((c) => c.id === id);
      if (!row || row.consumedAt || row.expiresAt <= now) return false;
      row.consumedAt = now;
      await deviceRepo.trust(deviceId, now);
      return true;
    },
    async countResetTokensSince(userId: string, since: Date) {
      return resets.filter((r) => r.userId === userId && r.createdAt >= since).length;
    },
    async createResetToken(input: { userId: string; tokenHash: string; expiresAt: Date }) {
      const row = { id: randomUUID(), ...input, consumedAt: null, createdAt: clock };
      resets.push(row);
      return row;
    },
    async findResetToken(hash: string) {
      return resets.find((r) => r.tokenHash === hash) ?? null;
    },
    async completeReset(input: {
      tokenId: string;
      userId: string;
      passwordHash: string;
      now: Date;
    }) {
      const row = resets.find((r) => r.id === input.tokenId);
      if (!row || row.consumedAt || row.expiresAt <= input.now) return false;
      for (const r of resets)
        if (r.userId === input.userId && !r.consumedAt) r.consumedAt = input.now;
      passwords.set(input.userId, input.passwordHash);
      revoked.push(input.userId);
      return true;
    },
    async countEmailCodesSince(userId: string, since: Date) {
      return emailCodes.filter((c) => c.userId === userId && c.createdAt >= since).length;
    },
    async createEmailCode(input: Omit<EmailVerificationCode, "attempts" | "consumedAt">) {
      const row = { ...input, attempts: 0, consumedAt: null };
      emailCodes.push(row);
      return row;
    },
    async findEmailCode(id: string) {
      const row = emailCodes.find((c) => c.id === id);
      return row ? { ...row, user } : null;
    },
    async findOpenEmailCode(userId: string, now: Date) {
      return (
        emailCodes
          .filter((c) => c.userId === userId && !c.consumedAt && c.expiresAt > now)
          .at(-1) ?? null
      );
    },
    async spendEmailCodeAttempt(id: string, max: number, now: Date) {
      const row = emailCodes.find((c) => c.id === id);
      if (!row || row.consumedAt || row.expiresAt <= now || row.attempts >= max) return false;
      row.attempts++;
      return true;
    },
    async verifyEmail(id: string, userId: string, now: Date) {
      const row = emailCodes.find((c) => c.id === id && c.userId === userId);
      if (!row || row.consumedAt || row.expiresAt <= now) return false;
      for (const c of emailCodes) if (c.userId === userId && !c.consumedAt) c.consumedAt = now;
      user.emailVerifiedAt = now;
      return true;
    },
  };
  const sent: { to: string; text: string }[] = [];
  const mailer: Mailer = {
    driver: "log",
    async send(message) {
      if (options.failMail) throw new Error("smtp down");
      sent.push(message);
    },
  };
  const service = new AccountSecurityService({
    tokens: new TokenService({
      accessSecret: "a".repeat(40),
      refreshSecret: secret,
      accessTtlSeconds: 900,
      refreshTtlSeconds: 3600,
    }),
    users: {
      findAccountByEmail: async (email: string) => (email === user.email ? user : null),
      findAccountById: async (id: string) => (id === user.id ? user : null),
    } as unknown as UserRepository,
    sessions: {
      revokeAll: async () => 0,
      bindDevice: async () => undefined,
    } as unknown as AuthSessionRepository,
    devices: deviceRepo as unknown as DeviceRepository,
    recovery: recovery as unknown as AccountRecoveryRepository,
    config: () => ({ enabled: options.enabled ?? true }),
    mailer: () => mailer,
    webOrigin: () => "https://fate.example.test",
    now: () => clock,
  });
  const advance = (ms: number) => {
    clock = new Date(clock.getTime() + ms);
  };
  const lastCode = () => /: (\d{6})$/m.exec(sent.at(-1)!.text)![1];
  const lastLink = () => /#token=([A-Za-z0-9_-]{43})/.exec(sent.at(-1)!.text)![1];
  return {
    service,
    user,
    devices,
    challenges,
    resets,
    emailCodes,
    revoked,
    passwords,
    sent,
    advance,
    lastCode,
    lastLink,
  };
}

const rejects = (promise: Promise<unknown>, code: string) =>
  assert.rejects(promise, (error: unknown) => error instanceof AuthError && error.code === code);

test("a new device gets a code; the code is single-use and bound to that browser", async () => {
  const h = harness();
  const browser = newSecretToken();
  const { device } = await h.service.resolveDevice(h.user.id, { token: browser, userAgent: "UA" });
  assert.equal(device.trustedAt, null);
  const challenge = await h.service.startLoginChallenge(h.user, device);
  assert.equal(challenge.email, "pl****@example.com");
  assert.equal(challenge.expiresIn, LOGIN_CHALLENGE_TTL_MS / 1000);
  const code = h.lastCode();
  assert(!h.challenges[0].codeHash.includes(code));
  // Another browser cannot use the code even if it learns it.
  await rejects(
    h.service.verifyLoginCode(challenge.challengeId, code, newSecretToken()),
    "VERIFICATION_EXPIRED",
  );
  const wrong = code === "000000" ? "000001" : "000000";
  await rejects(
    h.service.verifyLoginCode(challenge.challengeId, wrong, browser),
    "INVALID_VERIFICATION_CODE",
  );
  const verified = await h.service.verifyLoginCode(challenge.challengeId, code, browser);
  assert.equal(verified.deviceId, device.id);
  assert(h.devices[0].trustedAt);
  await rejects(
    h.service.verifyLoginCode(challenge.challengeId, code, browser),
    "VERIFICATION_EXPIRED",
  );
  // A trusted browser resolves as trusted next time.
  assert(
    (await h.service.resolveDevice(h.user.id, { token: browser, userAgent: "UA" })).device
      .trustedAt,
  );
});

test("codes expire and allow a limited number of attempts", async () => {
  const h = harness();
  const browser = newSecretToken();
  const { device } = await h.service.resolveDevice(h.user.id, { token: browser, userAgent: null });
  const first = await h.service.startLoginChallenge(h.user, device);
  const code = h.lastCode();
  const wrong = code === "111111" ? "222222" : "111111";
  for (let i = 0; i < LOGIN_CHALLENGE_MAX_ATTEMPTS; i++)
    await rejects(
      h.service.verifyLoginCode(first.challengeId, wrong, browser),
      "INVALID_VERIFICATION_CODE",
    );
  await rejects(
    h.service.verifyLoginCode(first.challengeId, code, browser),
    "VERIFICATION_EXPIRED",
  );

  const second = await h.service.startLoginChallenge(h.user, device);
  const secondCode = h.lastCode();
  h.advance(LOGIN_CHALLENGE_TTL_MS + 1);
  await rejects(
    h.service.verifyLoginCode(second.challengeId, secondCode, browser),
    "VERIFICATION_EXPIRED",
  );
  assert.equal(h.devices[0].trustedAt, null);
});

test("challenges per account are throttled, and a failed send is reported", async () => {
  const h = harness();
  const { device } = await h.service.resolveDevice(h.user.id, { userAgent: null });
  for (let i = 0; i < 5; i++) await h.service.startLoginChallenge(h.user, device);
  await rejects(h.service.startLoginChallenge(h.user, device), "RATE_LIMITED");
  const broken = harness({ failMail: true });
  const other = await broken.service.resolveDevice(broken.user.id, { userAgent: null });
  await rejects(broken.service.startLoginChallenge(broken.user, other.device), "MAIL_UNAVAILABLE");
});

test("the emailed link signs in only the browser that asked; elsewhere it just approves", async () => {
  const h = harness();
  const browser = newSecretToken();
  const { device } = await h.service.resolveDevice(h.user.id, { token: browser, userAgent: null });
  await h.service.startLoginChallenge(h.user, device);
  const link = h.lastLink();
  const elsewhere = await h.service.verifyLoginLink(link, newSecretToken());
  assert.equal(elsewhere.sameDevice, false);
  assert(h.devices[0].trustedAt);
  await rejects(h.service.verifyLoginLink(link, browser), "VERIFICATION_EXPIRED");

  await h.service.startLoginChallenge(h.user, device);
  assert.equal((await h.service.verifyLoginLink(h.lastLink(), browser)).sameDevice, true);
  await rejects(h.service.verifyLoginLink("not-a-token", browser), "VERIFICATION_EXPIRED");
});

test("password reset: same answer for unknown emails, single-use, expiring, throttled", async () => {
  const h = harness();
  await h.service.requestPasswordReset("nobody@example.com");
  await h.service.requestPasswordReset(h.user.email);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].to, h.user.email);
  const token = h.lastLink();
  assert.equal(h.resets[0].tokenHash, hashSecretToken(token));
  await h.service.resetPassword(token, "brand new password", { userAgent: null });
  assert(h.passwords.get(h.user.id)?.startsWith("$argon2id$"));
  assert.deepEqual(h.revoked, [h.user.id]);
  await rejects(
    h.service.resetPassword(token, "another password", { userAgent: null }),
    "INVALID_RESET_TOKEN",
  );
  // A reset is held to the same password rules as a sign-up, and a refusal keeps the link.
  assert(await h.service.issuePasswordReset(h.user));
  const fresh = h.lastLink();
  await rejects(
    h.service.resetPassword(fresh, "password2024!", { userAgent: null }),
    "PASSWORD_TOO_COMMON",
  );
  await rejects(
    h.service.resetPassword(fresh, "player_one-forever", { userAgent: null }),
    "PASSWORD_MATCHES_IDENTITY",
  );
  await h.service.resetPassword(fresh, "lantern under quiet hills", { userAgent: null });

  assert(await h.service.issuePasswordReset(h.user));
  const late = h.lastLink();
  h.advance(PASSWORD_RESET_TTL_MS + 1);
  await rejects(
    h.service.resetPassword(late, "brand new password", { userAgent: null }),
    "INVALID_RESET_TOKEN",
  );
  await rejects(
    h.service.resetPassword("bogus", "brand new password", { userAgent: null }),
    "INVALID_RESET_TOKEN",
  );

  const throttled = harness();
  const results = [];
  for (let i = 0; i < 4; i++)
    results.push(await throttled.service.issuePasswordReset(throttled.user));
  assert.deepEqual(results, [true, true, true, false]);
});

test("everything email-based answers 404 while the feature is off", async () => {
  const h = harness({ enabled: false });
  await rejects(h.service.requestPasswordReset(h.user.email), "EMAIL_FLOWS_DISABLED");
  await rejects(
    h.service.resetPassword(newSecretToken(), "password!", { userAgent: null }),
    "EMAIL_FLOWS_DISABLED",
  );
  await rejects(
    h.service.verifyLoginCode(randomUUID(), "123456", undefined),
    "EMAIL_FLOWS_DISABLED",
  );
  await rejects(h.service.verifyEmailCode(randomUUID(), "123456"), "EMAIL_FLOWS_DISABLED");
  await rejects(h.service.resendEmailVerification(randomUUID()), "EMAIL_FLOWS_DISABLED");
});

test("sign-up codes: hashed, single-use, attempt-limited and expiring", async () => {
  const h = harness();
  const step = await h.service.startEmailVerification(h.user, { reuse: true });
  assert.equal(step.email, "pl****@example.com");
  assert.equal(step.expiresIn, EMAIL_CODE_TTL_MS / 1000);
  assert.match(h.sent[0].text, /\d{6}/);
  const code = h.lastCode();
  assert(!h.emailCodes[0].codeHash.includes(code));
  const wrong = code === "000000" ? "000001" : "000000";
  await rejects(h.service.verifyEmailCode(step.challengeId, wrong), "INVALID_VERIFICATION_CODE");
  assert.deepEqual(await h.service.verifyEmailCode(step.challengeId, code), { userId: h.user.id });
  assert(h.user.emailVerifiedAt);
  await rejects(h.service.verifyEmailCode(step.challengeId, code), "VERIFICATION_EXPIRED");
  await rejects(h.service.resendEmailVerification(step.challengeId), "VERIFICATION_EXPIRED");

  const tries = harness();
  const open = await tries.service.startEmailVerification(tries.user, { reuse: true });
  const right = tries.lastCode();
  const bad = right === "000000" ? "000001" : "000000";
  for (let i = 0; i < EMAIL_CODE_MAX_ATTEMPTS; i++)
    await rejects(
      tries.service.verifyEmailCode(open.challengeId, bad),
      "INVALID_VERIFICATION_CODE",
    );
  await rejects(tries.service.verifyEmailCode(open.challengeId, right), "VERIFICATION_EXPIRED");

  const late = harness();
  const expiring = await late.service.startEmailVerification(late.user, { reuse: true });
  const lateCode = late.lastCode();
  late.advance(EMAIL_CODE_TTL_MS + 1);
  await rejects(
    late.service.verifyEmailCode(expiring.challengeId, lateCode),
    "VERIFICATION_EXPIRED",
  );
});

test("sign-up code resends: a minute apart, five per window, sign-in reuses the open code", async () => {
  const h = harness();
  const first = await h.service.startEmailVerification(h.user, { reuse: true });
  // Too soon: an explicit resend is refused, signing in again hands back the same step.
  await rejects(h.service.resendEmailVerification(first.challengeId), "RATE_LIMITED");
  const again = await h.service.startEmailVerification(h.user, { reuse: true });
  assert.equal(again.challengeId, first.challengeId);
  assert.equal(h.sent.length, 1);
  let last = first;
  for (let i = 1; i < EMAIL_CODES_PER_WINDOW; i++) {
    h.advance(EMAIL_CODE_RESEND_COOLDOWN_MS);
    last = await h.service.resendEmailVerification(last.challengeId);
  }
  assert.equal(h.sent.length, EMAIL_CODES_PER_WINDOW);
  h.advance(EMAIL_CODE_RESEND_COOLDOWN_MS);
  await rejects(h.service.resendEmailVerification(last.challengeId), "RATE_LIMITED");
  // The newest code still works, and it closes the older ones.
  await h.service.verifyEmailCode(last.challengeId, h.lastCode());
  assert(h.emailCodes.every((c) => c.consumedAt));

  const down = harness({ failMail: true });
  await rejects(
    down.service.startEmailVerification(down.user, { reuse: true }),
    "MAIL_UNAVAILABLE",
  );
  const quiet = await harness({ failMail: true }).service.startEmailVerification(down.user, {
    reuse: true,
    quietMailFailure: true,
  });
  assert.equal(quiet.email, "pl****@example.com");
});

test("the log mailer keeps an outbox", async () => {
  const lines: string[] = [];
  await new LogMailer("FATE <x@y.test>", (line) => lines.push(line)).send({
    to: "p@example.com",
    subject: "s",
    text: "t",
    html: "h",
  });
  assert.equal(mailOutbox.at(-1)?.to, "p@example.com");
  assert.match(lines[0], /to=p@example.com/);
});
