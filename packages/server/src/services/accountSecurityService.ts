import { randomUUID } from "node:crypto";
import type { UserDevice } from "@prisma/client";
import { AuthError } from "../auth/authErrors";
import {
  EMAIL_CODE_MAX_ATTEMPTS,
  EMAIL_CODE_RESEND_COOLDOWN_MS,
  EMAIL_CODE_TTL_MS,
  EMAIL_CODES_PER_WINDOW,
  EMAIL_THROTTLE_WINDOW_MS,
  LOGIN_CHALLENGE_MAX_ATTEMPTS,
  LOGIN_CHALLENGE_TTL_MS,
  LOGIN_CHALLENGES_PER_WINDOW,
  PASSWORD_RESET_EMAILS_PER_WINDOW,
  PASSWORD_RESET_TTL_MS,
  equalHexDigests,
  hashEmailCode,
  hashLoginCode,
  hashSecretToken,
  isWellFormedSecretToken,
  maskEmail,
  newLoginCode,
  newSecretToken,
  type AccountEmailConfig,
} from "../auth/accountEmail";
import { hashPassword } from "../auth/password";
import { passwordWeakness } from "../auth/passwordPolicy";
import type { TokenService } from "../auth/tokens";
import type { Mailer } from "../mail/mailer";
import {
  emailVerificationMail,
  mailLanguage,
  newDeviceMail,
  passwordResetMail,
} from "../mail/templates";
import type {
  AccountRecoveryRepository,
  AuthSessionRepository,
  DeviceRepository,
  UserRepository,
} from "../repositories";

/** What the request knows about the browser: its device cookie (if any) and user agent. */
export interface DeviceContext {
  token?: string;
  userAgent: string | null;
}

export interface ResolvedDevice {
  device: UserDevice;
  /** The device cookie value to (re)issue to the browser. */
  token: string;
}

export interface LoginVerification {
  challengeId: string;
  email: string;
  expiresIn: number;
}

type MailUser = { id: string; email: string; profile?: { preferredLanguage: string } | null };

export interface AccountSecurityDependencies {
  tokens: TokenService;
  users: UserRepository;
  sessions: AuthSessionRepository;
  devices: DeviceRepository;
  recovery: AccountRecoveryRepository;
  config: () => AccountEmailConfig;
  mailer: () => Mailer;
  webOrigin: () => string;
  onBackgroundError?: (error: unknown) => void;
  now?: () => Date;
}

export function toTrustedDeviceDto(device: UserDevice, currentTokenHash: string | null) {
  return {
    id: device.id,
    userAgent: device.userAgent,
    firstSeenAt: device.firstSeenAt.toISOString(),
    lastSeenAt: device.lastSeenAt.toISOString(),
    trustedAt: (device.trustedAt ?? device.firstSeenAt).toISOString(),
    current: currentTokenHash !== null && device.tokenHash === currentTokenHash,
  };
}

/**
 * Devices, new-device sign-in codes and password reset. Every secret that leaves the server
 * (device cookie, link tokens, codes) is stored only as a hash.
 */
export class AccountSecurityService {
  constructor(private readonly deps: AccountSecurityDependencies) {}

  private now() {
    return this.deps.now?.() ?? new Date();
  }

  get emailFlowsEnabled(): boolean {
    return this.deps.config().enabled;
  }

  private requireEmailFlows() {
    if (!this.emailFlowsEnabled) throw new AuthError("EMAIL_FLOWS_DISABLED");
  }

  /** Finds or creates this browser's row for the account; a missing or malformed cookie gets a new id. */
  async resolveDevice(
    userId: string,
    context: DeviceContext,
    trust = false,
  ): Promise<ResolvedDevice> {
    const token = isWellFormedSecretToken(context.token) ? context.token : newSecretToken();
    const now = this.now();
    const device = await this.deps.devices.recordSeen({
      userId,
      tokenHash: hashSecretToken(token),
      userAgent: context.userAgent,
      now,
      trust,
    });
    if (trust && !device.trustedAt) {
      await this.deps.devices.trust(device.id, now);
      return { token, device: { ...device, trustedAt: now } };
    }
    return { token, device };
  }

  /**
   * Called on every refresh. Sessions issued before device tracking have no device: their
   * browser is trusted now, so nobody signed in at deploy time is asked for a code later.
   */
  async attachSessionDevice(
    session: { id: string; userId: string; deviceId: string | null },
    context: DeviceContext,
  ): Promise<string | undefined> {
    const now = this.now();
    if (session.deviceId && isWellFormedSecretToken(context.token)) {
      const device = await this.deps.devices.findById(session.deviceId);
      if (device && equalHexDigests(device.tokenHash, hashSecretToken(context.token))) {
        await this.deps.devices.touch(device.id, now);
        return undefined;
      }
    }
    const resolved = await this.resolveDevice(session.userId, context, true);
    if (resolved.device.id !== session.deviceId)
      await this.deps.sessions.bindDevice(session.id, session.userId, resolved.device.id);
    return resolved.token;
  }

  /** Emails a code and a link for an untrusted device. */
  async startLoginChallenge(
    user: { id: string; email: string; profile?: { preferredLanguage: string } | null },
    device: UserDevice,
  ): Promise<LoginVerification> {
    const now = this.now();
    const recent = await this.deps.recovery.countChallengesSince(
      user.id,
      new Date(now.getTime() - EMAIL_THROTTLE_WINDOW_MS),
    );
    if (recent >= LOGIN_CHALLENGES_PER_WINDOW) throw new AuthError("RATE_LIMITED");
    const id = randomUUID();
    const code = newLoginCode();
    const linkToken = newSecretToken();
    const expiresAt = new Date(now.getTime() + LOGIN_CHALLENGE_TTL_MS);
    await this.deps.recovery.createChallenge({
      id,
      userId: user.id,
      deviceId: device.id,
      codeHash: hashLoginCode(this.deps.tokens.config.refreshSecret, id, code),
      linkTokenHash: hashSecretToken(linkToken),
      expiresAt,
    });
    const link = `${this.deps.webOrigin()}/verify-device#token=${linkToken}`;
    try {
      await this.deps
        .mailer()
        .send(
          newDeviceMail(
            user.email,
            mailLanguage(user.profile?.preferredLanguage),
            code,
            link,
            device.userAgent,
          ),
        );
    } catch (error) {
      this.deps.onBackgroundError?.(error);
      throw new AuthError("MAIL_UNAVAILABLE");
    }
    return {
      challengeId: id,
      email: maskEmail(user.email),
      expiresIn: Math.round(LOGIN_CHALLENGE_TTL_MS / 1000),
    };
  }

  /** Checks a typed code; on success the device is trusted and the caller issues a session. */
  async verifyLoginCode(challengeId: string, code: string, deviceToken: string | undefined) {
    this.requireEmailFlows();
    const now = this.now();
    const challenge = await this.deps.recovery.findChallenge(challengeId);
    if (
      !challenge ||
      !isWellFormedSecretToken(deviceToken) ||
      !equalHexDigests(challenge.device.tokenHash, hashSecretToken(deviceToken))
    )
      throw new AuthError("VERIFICATION_EXPIRED");
    if (!(await this.deps.recovery.spendAttempt(challenge.id, LOGIN_CHALLENGE_MAX_ATTEMPTS, now)))
      throw new AuthError("VERIFICATION_EXPIRED");
    const expected = hashLoginCode(this.deps.tokens.config.refreshSecret, challenge.id, code);
    if (!equalHexDigests(challenge.codeHash, expected))
      throw new AuthError("INVALID_VERIFICATION_CODE");
    if (!(await this.deps.recovery.consumeChallenge(challenge.id, challenge.deviceId, now)))
      throw new AuthError("VERIFICATION_EXPIRED");
    return { userId: challenge.userId, deviceId: challenge.deviceId };
  }

  /**
   * The emailed link trusts the device that asked to sign in. Only that same browser is signed
   * in by it; opened anywhere else it just approves, and the original browser signs in again.
   */
  async verifyLoginLink(linkToken: string, deviceToken: string | undefined) {
    this.requireEmailFlows();
    const now = this.now();
    const challenge = isWellFormedSecretToken(linkToken)
      ? await this.deps.recovery.findChallengeByLink(hashSecretToken(linkToken))
      : null;
    if (
      !challenge ||
      !(await this.deps.recovery.consumeChallenge(challenge.id, challenge.deviceId, now))
    )
      throw new AuthError("VERIFICATION_EXPIRED");
    const sameDevice =
      isWellFormedSecretToken(deviceToken) &&
      equalHexDigests(challenge.device.tokenHash, hashSecretToken(deviceToken));
    return { userId: challenge.userId, deviceId: challenge.deviceId, sameDevice };
  }

  /**
   * Same answer and roughly the same time whether or not the address has an account: the
   * lookup always runs, and token creation plus sending happen after the response.
   */
  async requestPasswordReset(email: string): Promise<void> {
    this.requireEmailFlows();
    const user = await this.deps.users.findAccountByEmail(email);
    if (!user || !user.passwordHash || user.blockedAt) return;
    void this.issuePasswordReset(user).catch((error) => this.deps.onBackgroundError?.(error));
  }

  /** Exposed for tests that need to await the email; production calls go through requestPasswordReset. */
  async issuePasswordReset(user: {
    id: string;
    email: string;
    profile?: { preferredLanguage: string } | null;
  }): Promise<boolean> {
    const now = this.now();
    const recent = await this.deps.recovery.countResetTokensSince(
      user.id,
      new Date(now.getTime() - EMAIL_THROTTLE_WINDOW_MS),
    );
    if (recent >= PASSWORD_RESET_EMAILS_PER_WINDOW) return false;
    const token = newSecretToken();
    await this.deps.recovery.createResetToken({
      userId: user.id,
      tokenHash: hashSecretToken(token),
      expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
    });
    await this.deps
      .mailer()
      .send(
        passwordResetMail(
          user.email,
          mailLanguage(user.profile?.preferredLanguage),
          `${this.deps.webOrigin()}/reset-password#token=${token}`,
        ),
      );
    return true;
  }

  /** Sets the new password, burns the link and revokes every refresh session of the account. */
  async resetPassword(token: string, password: string, context: DeviceContext): Promise<void> {
    this.requireEmailFlows();
    const now = this.now();
    const record = isWellFormedSecretToken(token)
      ? await this.deps.recovery.findResetToken(hashSecretToken(token))
      : null;
    if (!record || record.consumedAt || record.expiresAt <= now)
      throw new AuthError("INVALID_RESET_TOKEN");
    const account = await this.deps.users.findAccountById(record.userId);
    if (!account) throw new AuthError("INVALID_RESET_TOKEN");
    const weakness = passwordWeakness(password, {
      email: account.email,
      username: account.profile?.username,
    });
    if (weakness) throw new AuthError(weakness);
    const passwordHash = await hashPassword(password);
    const done = await this.deps.recovery.completeReset({
      tokenId: record.id,
      userId: record.userId,
      passwordHash,
      now,
      trustDevice: isWellFormedSecretToken(context.token)
        ? { tokenHash: hashSecretToken(context.token), userAgent: context.userAgent }
        : undefined,
    });
    if (!done) throw new AuthError("INVALID_RESET_TOKEN");
  }

  async listDevices(userId: string, deviceToken: string | undefined) {
    const current = isWellFormedSecretToken(deviceToken) ? hashSecretToken(deviceToken) : null;
    const devices = await this.deps.devices.listTrusted(userId);
    return devices.map((device) => toTrustedDeviceDto(device, current));
  }

  async removeDevice(userId: string, deviceId: string): Promise<void> {
    if (!(await this.deps.devices.remove(userId, deviceId, this.now())))
      throw new AuthError("DEVICE_NOT_FOUND");
  }

  async signOutEverywhere(userId: string): Promise<void> {
    await this.deps.sessions.revokeAll(userId, this.now());
  }

  private emailVerificationDto(id: string, email: string, expiresAt: Date) {
    return {
      challengeId: id,
      email: maskEmail(email),
      expiresIn: Math.max(1, Math.round((expiresAt.getTime() - this.now().getTime()) / 1000)),
    };
  }

  /**
   * Emails a six-digit code that confirms the account's address. `reuse` (sign-in, sign-up)
   * hands back the open code instead of failing when a new one is not allowed yet; an explicit
   * resend gets RATE_LIMITED. A failed send is MAIL_UNAVAILABLE unless `quietMailFailure`.
   */
  async startEmailVerification(
    user: MailUser,
    options: { reuse: boolean; quietMailFailure?: boolean },
  ): Promise<LoginVerification> {
    const now = this.now();
    const open = await this.deps.recovery.findOpenEmailCode(user.id, now);
    const fresh = open && now.getTime() - open.createdAt.getTime() < EMAIL_CODE_RESEND_COOLDOWN_MS;
    const recent = fresh
      ? EMAIL_CODES_PER_WINDOW
      : await this.deps.recovery.countEmailCodesSince(
          user.id,
          new Date(now.getTime() - EMAIL_THROTTLE_WINDOW_MS),
        );
    if (recent >= EMAIL_CODES_PER_WINDOW) {
      if (options.reuse && open)
        return this.emailVerificationDto(open.id, user.email, open.expiresAt);
      throw new AuthError("RATE_LIMITED");
    }
    const id = randomUUID();
    const code = newLoginCode();
    const expiresAt = new Date(now.getTime() + EMAIL_CODE_TTL_MS);
    await this.deps.recovery.createEmailCode({
      id,
      userId: user.id,
      codeHash: hashEmailCode(this.deps.tokens.config.refreshSecret, id, code),
      expiresAt,
      createdAt: now,
    });
    try {
      await this.deps
        .mailer()
        .send(
          emailVerificationMail(user.email, mailLanguage(user.profile?.preferredLanguage), code),
        );
    } catch (error) {
      this.deps.onBackgroundError?.(error);
      if (!options.quietMailFailure) throw new AuthError("MAIL_UNAVAILABLE");
    }
    return this.emailVerificationDto(id, user.email, expiresAt);
  }

  /** "Send the code again" on the code step; the step's id names the account. */
  async resendEmailVerification(challengeId: string): Promise<LoginVerification> {
    this.requireEmailFlows();
    const record = await this.deps.recovery.findEmailCode(challengeId);
    if (!record || record.user.emailVerifiedAt || record.user.blockedAt)
      throw new AuthError("VERIFICATION_EXPIRED");
    return this.startEmailVerification(record.user, { reuse: false });
  }

  /** Checks the code; on success the address is verified and the caller issues a session. */
  async verifyEmailCode(challengeId: string, code: string): Promise<{ userId: string }> {
    this.requireEmailFlows();
    const now = this.now();
    const record = await this.deps.recovery.findEmailCode(challengeId);
    if (!record || record.user.emailVerifiedAt) throw new AuthError("VERIFICATION_EXPIRED");
    if (!(await this.deps.recovery.spendEmailCodeAttempt(record.id, EMAIL_CODE_MAX_ATTEMPTS, now)))
      throw new AuthError("VERIFICATION_EXPIRED");
    const expected = hashEmailCode(this.deps.tokens.config.refreshSecret, record.id, code);
    if (!equalHexDigests(record.codeHash, expected))
      throw new AuthError("INVALID_VERIFICATION_CODE");
    if (!(await this.deps.recovery.verifyEmail(record.id, record.userId, now)))
      throw new AuthError("VERIFICATION_EXPIRED");
    return { userId: record.userId };
  }
}
