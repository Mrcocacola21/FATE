import { Prisma, type EssenceReason, type PrismaClient } from "@prisma/client";
import { getDatabaseClient } from "../db/client";

/** A Prisma client or an open interactive transaction; every write below runs inside one. */
export type EssenceDb = Prisma.TransactionClient;

export interface EssenceLedgerRow {
  id: string;
  userId: string;
  amount: number;
  balanceAfter: number;
  reason: EssenceReason;
  idempotencyKey: string;
  createdAt: Date;
}

/** Storage for the essence balance (User.essence) and its append-only ledger. */
export class EssenceRepository {
  constructor(private readonly database: PrismaClient = getDatabaseClient()) {}

  /** Runs `work` inside `outer` when the caller already holds a transaction, else in a new one. */
  run<T>(work: (db: EssenceDb) => Promise<T>, outer?: EssenceDb): Promise<T> {
    if (outer) return work(outer);
    return this.database.$transaction(work);
  }

  /**
   * Locks the player's row until the transaction ends and returns their balance, or null for an
   * unknown user. Every balance change takes this lock first, so changes to one player's
   * essence are serialised and a repeated idempotency key is always seen by the second writer.
   */
  async lockBalance(db: EssenceDb, userId: string): Promise<number | null> {
    const rows = await db.$queryRaw<Array<{ essence: number }>>(
      Prisma.sql`SELECT "essence" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`,
    );
    return rows[0]?.essence ?? null;
  }

  findByKey(db: EssenceDb, idempotencyKey: string): Promise<EssenceLedgerRow | null> {
    return db.essenceTransaction.findUnique({ where: { idempotencyKey } });
  }

  async setBalance(db: EssenceDb, userId: string, balance: number): Promise<void> {
    await db.user.update({
      where: { id: userId },
      data: { essence: balance },
      select: { id: true },
    });
  }

  append(
    db: EssenceDb,
    row: Pick<EssenceLedgerRow, "userId" | "amount" | "balanceAfter" | "reason" | "idempotencyKey">,
  ): Promise<EssenceLedgerRow> {
    return db.essenceTransaction.create({ data: row });
  }

  async balance(userId: string): Promise<number | null> {
    const user = await this.database.user.findUnique({
      where: { id: userId },
      select: { essence: true },
    });
    return user?.essence ?? null;
  }

  /** The total moved for one reason, e.g. every rating-peak payout so far. */
  async sumAmount(db: EssenceDb, userId: string, reason: EssenceReason): Promise<number> {
    const total = await db.essenceTransaction.aggregate({
      where: { userId, reason },
      _sum: { amount: true },
    });
    return total._sum.amount ?? 0;
  }

  /** Ledger rows whose key starts with `prefix`, e.g. every achievement the player has claimed. */
  keyed(
    userId: string,
    prefix: string,
  ): Promise<Array<Pick<EssenceLedgerRow, "idempotencyKey" | "amount" | "createdAt">>> {
    return this.database.essenceTransaction.findMany({
      where: { userId, idempotencyKey: { startsWith: prefix } },
      select: { idempotencyKey: true, amount: true, createdAt: true },
    });
  }

  recent(userId: string, limit: number): Promise<EssenceLedgerRow[]> {
    return this.database.essenceTransaction.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
    });
  }
}
