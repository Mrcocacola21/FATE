import type {
  EmailVerificationCode,
  LoginChallenge,
  PasswordResetToken,
  PrismaClient,
} from "@prisma/client";
import { getDatabaseClient } from "../db/client";

export class AccountRecoveryRepository {
  constructor(private readonly database: PrismaClient = getDatabaseClient()) {}

  countResetTokensSince(userId: string, since: Date): Promise<number> {
    return this.database.passwordResetToken.count({ where: { userId, createdAt: { gte: since } } });
  }

  createResetToken(input: { userId: string; tokenHash: string; expiresAt: Date }) {
    return this.database.passwordResetToken.create({ data: input });
  }

  findResetToken(tokenHash: string): Promise<PasswordResetToken | null> {
    return this.database.passwordResetToken.findUnique({ where: { tokenHash } });
  }

  /**
   * Consumes the token and sets the new password in one transaction: every outstanding reset
   * link of the account dies and every refresh session is revoked. False when the token was
   * already used or expired in the meantime.
   */
  completeReset(input: {
    tokenId: string;
    userId: string;
    passwordHash: string;
    now: Date;
    trustDevice?: { tokenHash: string; userAgent: string | null };
  }): Promise<boolean> {
    return this.database.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          id: input.tokenId,
          userId: input.userId,
          consumedAt: null,
          expiresAt: { gt: input.now },
        },
        data: { consumedAt: input.now },
      });
      if (consumed.count !== 1) return false;
      await tx.passwordResetToken.updateMany({
        where: { userId: input.userId, consumedAt: null },
        data: { consumedAt: input.now },
      });
      await tx.user.update({
        where: { id: input.userId },
        // The reset link arrived by email, so the address is proven as well.
        data: { passwordHash: input.passwordHash, emailVerifiedAt: input.now },
      });
      await tx.authSession.updateMany({
        where: { userId: input.userId, revokedAt: null },
        data: { revokedAt: input.now },
      });
      await tx.loginChallenge.updateMany({
        where: { userId: input.userId, consumedAt: null },
        data: { consumedAt: input.now },
      });
      if (input.trustDevice) {
        // Opening the emailed link from this browser proves the same thing a login code would.
        await tx.userDevice.upsert({
          where: {
            userId_tokenHash: { userId: input.userId, tokenHash: input.trustDevice.tokenHash },
          },
          create: {
            userId: input.userId,
            tokenHash: input.trustDevice.tokenHash,
            userAgent: input.trustDevice.userAgent,
            firstSeenAt: input.now,
            lastSeenAt: input.now,
            trustedAt: input.now,
          },
          update: { lastSeenAt: input.now, trustedAt: input.now },
        });
      }
      return true;
    });
  }

  countChallengesSince(userId: string, since: Date): Promise<number> {
    return this.database.loginChallenge.count({ where: { userId, createdAt: { gte: since } } });
  }

  createChallenge(input: {
    id: string;
    userId: string;
    deviceId: string;
    codeHash: string;
    linkTokenHash: string;
    expiresAt: Date;
  }): Promise<LoginChallenge> {
    return this.database.loginChallenge.create({ data: input });
  }

  findChallenge(id: string) {
    return this.database.loginChallenge.findUnique({ where: { id }, include: { device: true } });
  }

  findChallengeByLink(linkTokenHash: string) {
    return this.database.loginChallenge.findUnique({
      where: { linkTokenHash },
      include: { device: true },
    });
  }

  /** Spends one attempt; false when none are left or the challenge is no longer open. */
  async spendAttempt(id: string, maxAttempts: number, now: Date): Promise<boolean> {
    const result = await this.database.loginChallenge.updateMany({
      where: { id, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: maxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    return result.count === 1;
  }

  /** Single use: only the first caller gets true. Trusts the challenge's device in the same step. */
  consumeChallenge(id: string, deviceId: string, now: Date): Promise<boolean> {
    return this.database.$transaction(async (tx) => {
      const result = await tx.loginChallenge.updateMany({
        where: { id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (result.count !== 1) return false;
      await tx.userDevice.updateMany({
        where: { id: deviceId, trustedAt: null },
        data: { trustedAt: now },
      });
      return true;
    });
  }

  countEmailCodesSince(userId: string, since: Date): Promise<number> {
    return this.database.emailVerificationCode.count({
      where: { userId, createdAt: { gte: since } },
    });
  }

  createEmailCode(input: {
    id: string;
    userId: string;
    codeHash: string;
    expiresAt: Date;
    createdAt: Date;
  }): Promise<EmailVerificationCode> {
    return this.database.emailVerificationCode.create({ data: input });
  }

  findEmailCode(id: string) {
    return this.database.emailVerificationCode.findUnique({
      where: { id },
      include: { user: { include: { profile: true } } },
    });
  }

  /** The newest code of the account that can still be typed in. */
  findOpenEmailCode(userId: string, now: Date): Promise<EmailVerificationCode | null> {
    return this.database.emailVerificationCode.findFirst({
      where: { userId, consumedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
    });
  }

  async spendEmailCodeAttempt(id: string, maxAttempts: number, now: Date): Promise<boolean> {
    const result = await this.database.emailVerificationCode.updateMany({
      where: { id, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: maxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    return result.count === 1;
  }

  /** Single use: marks the address verified and closes every other code of the account. */
  verifyEmail(id: string, userId: string, now: Date): Promise<boolean> {
    return this.database.$transaction(async (tx) => {
      const result = await tx.emailVerificationCode.updateMany({
        where: { id, userId, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (result.count !== 1) return false;
      await tx.emailVerificationCode.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.user.updateMany({
        where: { id: userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
      return true;
    });
  }
}
