import { randomUUID } from "node:crypto";
import { Prisma, type ProfileTheme } from "@prisma/client";
import type { PublicProfileLanguage } from "../profile/languages";
import { AuthError } from "../auth/authErrors";
import { hashPassword, PasswordVerifier } from "../auth/password";
import { equalTokenHashes, hashRefreshToken, TokenService } from "../auth/tokens";
import { toAuthUserDto } from "../auth/userDto";
import { AuthSessionRepository, UserRepository, type UserWithProfile } from "../repositories";
import { assertActiveAccount } from "../auth/accountAccess";
import type { AccountSecurityService, DeviceContext } from "./accountSecurityService";
import { passwordWeakness } from "../auth/passwordPolicy";
import type { DomainVerdict } from "../auth/emailDomain";

export interface AuthServiceOptions {
  /** DNS check that the sign-up address can receive mail; left out in tests. */
  checkEmailDomain?: (email: string) => Promise<DomainVerdict>;
}

const noDevice: DeviceContext = { userAgent: null };

export class AuthService {
  private readonly passwords = new PasswordVerifier();

  constructor(
    readonly tokens: TokenService,
    private readonly users: UserRepository,
    private readonly sessions: AuthSessionRepository,
    private readonly security?: AccountSecurityService,
    private readonly options: AuthServiceOptions = {},
  ) {}

  private get verifiesEmail(): boolean {
    return this.security?.emailFlowsEnabled ?? false;
  }

  /** The most specific reason a sign-up cannot go ahead, checked before anything is written. */
  private async assertRegistrable(input: { email: string; username: string; password: string }) {
    const taken = await this.users.findTakenIdentity(input.email, input.username);
    if (taken.email) throw new AuthError("EMAIL_ALREADY_REGISTERED");
    if (taken.username) throw new AuthError("USERNAME_ALREADY_TAKEN");
    const weakness = passwordWeakness(input.password, input);
    if (weakness) throw new AuthError(weakness);
    if ((await this.options.checkEmailDomain?.(input.email)) === "undeliverable")
      throw new AuthError("EMAIL_UNDELIVERABLE");
  }

  private newSession(userId: string) {
    const id = randomUUID();
    const expiresAt = new Date(
      (Math.floor(Date.now() / 1000) + this.tokens.config.refreshTtlSeconds) * 1000,
    );
    const refreshToken = this.tokens.signRefreshToken(userId, id, expiresAt);
    return {
      id,
      userId,
      expiresAt,
      refreshToken,
      refreshTokenHash: hashRefreshToken(refreshToken),
    };
  }

  private credentials(userId: string, refreshToken: string, expiresAt: Date) {
    return {
      accessToken: this.tokens.signAccessToken(userId),
      accessTokenExpiresIn: this.tokens.config.accessTtlSeconds,
      refreshToken,
      refreshExpiresAt: expiresAt,
    };
  }

  async register(
    input: {
      email: string;
      username: string;
      password: string;
      preferredLanguage?: PublicProfileLanguage;
      preferredTheme?: ProfileTheme;
    },
    device: DeviceContext = noDevice,
  ) {
    await this.assertRegistrable(input);
    const userId = randomUUID();
    const verifiesEmail = this.verifiesEmail;
    // With account email on, the session waits for the emailed code.
    const session = verifiesEmail ? null : this.newSession(userId);
    const passwordHash = await hashPassword(input.password);
    let user: UserWithProfile;
    try {
      user = await this.users.createAccount({
        id: userId,
        email: input.email,
        username: input.username,
        preferredLanguage: input.preferredLanguage,
        preferredTheme: input.preferredTheme,
        passwordHash,
        emailVerifiedAt: verifiesEmail ? null : new Date(),
        session: session
          ? {
              id: session.id,
              refreshTokenHash: session.refreshTokenHash,
              expiresAt: session.expiresAt,
            }
          : undefined,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const target = error.meta?.target;
        const fields = Array.isArray(target) ? target : [target];
        if (fields.includes("email")) throw new AuthError("EMAIL_ALREADY_REGISTERED");
        if (fields.includes("username")) throw new AuthError("USERNAME_ALREADY_TAKEN");
      }
      throw error;
    }
    if (!session) {
      const resolved = await this.security!.resolveDevice(userId, device, false);
      // The account exists either way; a failed send is retried from the code step.
      const verification = await this.security!.startEmailVerification(user, {
        reuse: true,
        quietMailFailure: true,
      });
      return { kind: "emailVerification" as const, verification, deviceToken: resolved.token };
    }
    // The browser that created the account is trusted from the start.
    const resolved = await this.security?.resolveDevice(userId, device, true);
    if (resolved) await this.sessions.bindDevice(session.id, userId, resolved.device.id);
    return {
      kind: "session" as const,
      user: toAuthUserDto(user),
      ...this.credentials(userId, session.refreshToken, session.expiresAt),
      deviceToken: resolved?.token,
    };
  }

  /** The emailed sign-up code: verifies the address, trusts this browser and signs in. */
  async completeEmailVerification(challengeId: string, code: string, device: DeviceContext) {
    const { userId } = await this.security!.verifyEmailCode(challengeId, code);
    const resolved = await this.security!.resolveDevice(userId, device, true);
    return {
      ...(await this.issueSessionFor(userId, resolved.device.id)),
      deviceToken: resolved.token,
    };
  }

  async login(input: { email: string; password: string }, device: DeviceContext = noDevice) {
    const user = await this.users.findAccountByEmail(input.email);
    if (!(await this.passwords.verify(user?.passwordHash, input.password)) || !user) {
      throw new AuthError("INVALID_CREDENTIALS");
    }
    assertActiveAccount(user);
    if (this.verifiesEmail && !user.emailVerifiedAt) {
      // The password is right but the address was never confirmed: back to the code step.
      const resolved = await this.security!.resolveDevice(user.id, device, false);
      const verification = await this.security!.startEmailVerification(user, { reuse: true });
      return { kind: "emailVerification" as const, verification, deviceToken: resolved.token };
    }
    // While account email is off every browser is trusted on sign-in, so turning it on later
    // only asks for codes on browsers never seen before.
    const resolved = await this.security?.resolveDevice(
      user.id,
      device,
      !this.security.emailFlowsEnabled,
    );
    if (resolved && !resolved.device.trustedAt) {
      const verification = await this.security!.startLoginChallenge(user, resolved.device);
      return { kind: "verification" as const, verification, deviceToken: resolved.token };
    }
    return {
      kind: "session" as const,
      ...(await this.issueSession(user, resolved?.device.id ?? null)),
      deviceToken: resolved?.token,
    };
  }

  /** Issues a session for an account that already proved itself (password plus device). */
  async issueSession(user: UserWithProfile, deviceId: string | null) {
    assertActiveAccount(user);
    const session = this.newSession(user.id);
    await this.sessions.create({
      id: session.id,
      userId: user.id,
      refreshTokenHash: session.refreshTokenHash,
      expiresAt: session.expiresAt,
      deviceId,
    });
    return {
      user: toAuthUserDto(user),
      ...this.credentials(user.id, session.refreshToken, session.expiresAt),
    };
  }

  async issueSessionFor(userId: string, deviceId: string) {
    const user = await this.users.findAccountById(userId);
    if (!user) throw new AuthError("VERIFICATION_EXPIRED");
    return this.issueSession(user, deviceId);
  }

  async refresh(rawToken: string | undefined, device: DeviceContext = noDevice) {
    if (!rawToken) throw new AuthError("INVALID_REFRESH_TOKEN");
    const claims = this.tokens.verifyRefreshToken(rawToken);
    const user = await this.users.findById(claims.sub);
    if (!user) throw new AuthError("INVALID_REFRESH_TOKEN");
    assertActiveAccount(user);
    const session = await this.sessions.findById(claims.sid);
    const now = new Date();
    if (
      !session ||
      session.userId !== claims.sub ||
      session.revokedAt ||
      session.expiresAt <= now
    ) {
      throw new AuthError("INVALID_REFRESH_TOKEN");
    }
    const currentHash = hashRefreshToken(rawToken);
    if (!equalTokenHashes(session.refreshTokenHash, currentHash)) {
      await this.sessions.revoke(session.id, claims.sub, now);
      throw new AuthError("INVALID_REFRESH_TOKEN");
    }
    // Fixed lifetime: rotating credentials never extends session.expiresAt.
    const nextToken = this.tokens.signRefreshToken(claims.sub, session.id, session.expiresAt);
    const rotated = await this.sessions.rotateToken(
      session.id,
      claims.sub,
      currentHash,
      hashRefreshToken(nextToken),
      new Date(),
    );
    if (!rotated) {
      // A racing request using the same credential counts as reuse too.
      await this.sessions.revoke(session.id, claims.sub, new Date());
      throw new AuthError("INVALID_REFRESH_TOKEN");
    }
    const deviceToken = await this.security?.attachSessionDevice(session, device);
    return { ...this.credentials(claims.sub, nextToken, session.expiresAt), deviceToken };
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    let claims;
    try {
      claims = this.tokens.verifyRefreshToken(rawToken);
    } catch (error) {
      if (error instanceof AuthError) return;
      throw error;
    }
    await this.sessions.revoke(claims.sid, claims.sub, new Date());
  }

  async currentUser(userId: string) {
    const user = await this.users.findAccountById(userId);
    if (!user) throw new AuthError("UNAUTHORIZED");
    assertActiveAccount(user);
    return toAuthUserDto(user);
  }
}
