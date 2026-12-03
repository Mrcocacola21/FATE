import type { PrismaClient, UserDevice } from "@prisma/client";
import { getDatabaseClient } from "../db/client";

export class DeviceRepository {
  constructor(private readonly database: PrismaClient = getDatabaseClient()) {}

  /** Records that this browser reached the account; returns the row with its trust state. */
  recordSeen(input: {
    userId: string;
    tokenHash: string;
    userAgent: string | null;
    now: Date;
    trust?: boolean;
  }): Promise<UserDevice> {
    return this.database.userDevice.upsert({
      where: { userId_tokenHash: { userId: input.userId, tokenHash: input.tokenHash } },
      create: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        userAgent: input.userAgent,
        firstSeenAt: input.now,
        lastSeenAt: input.now,
        trustedAt: input.trust ? input.now : null,
      },
      update: {
        lastSeenAt: input.now,
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
      },
    });
  }

  findByToken(userId: string, tokenHash: string): Promise<UserDevice | null> {
    return this.database.userDevice.findUnique({
      where: { userId_tokenHash: { userId, tokenHash } },
    });
  }

  findById(id: string): Promise<UserDevice | null> {
    return this.database.userDevice.findUnique({ where: { id } });
  }

  async trust(id: string, now: Date): Promise<void> {
    await this.database.userDevice.updateMany({
      where: { id, trustedAt: null },
      data: { trustedAt: now },
    });
  }

  async touch(id: string, now: Date): Promise<void> {
    await this.database.userDevice.updateMany({ where: { id }, data: { lastSeenAt: now } });
  }

  listTrusted(userId: string): Promise<UserDevice[]> {
    return this.database.userDevice.findMany({
      where: { userId, trustedAt: { not: null } },
      orderBy: [{ lastSeenAt: "desc" }, { id: "asc" }],
    });
  }

  /** Forgets one device: its sessions end and the next sign-in from it needs a code again. */
  remove(userId: string, id: string, now: Date): Promise<boolean> {
    return this.database.$transaction(async (tx) => {
      const device = await tx.userDevice.findFirst({ where: { id, userId }, select: { id: true } });
      if (!device) return false;
      await tx.authSession.updateMany({
        where: { userId, deviceId: id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.userDevice.delete({ where: { id } });
      return true;
    });
  }
}
