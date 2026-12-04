import { Prisma, type PaymentStatus, type PrismaClient } from "@prisma/client";
import { getDatabaseClient } from "../db/client";

export type PaymentDb = Prisma.TransactionClient;

export interface PaymentOrderRow {
  id: string;
  userId: string;
  packId: string;
  provider: string;
  providerCheckoutId: string | null;
  providerTransactionId: string | null;
  status: PaymentStatus;
  essence: number;
  amountMinor: number;
  currency: string;
  shortfall: number;
  chargeback: boolean;
  createdAt: Date;
  paidAt: Date | null;
  refundedAt: Date | null;
}

export type PaymentOrderUpdate = Partial<
  Pick<
    PaymentOrderRow,
    | "status"
    | "providerCheckoutId"
    | "providerTransactionId"
    | "shortfall"
    | "chargeback"
    | "paidAt"
    | "refundedAt"
    | "essence"
  >
>;

export interface PaymentEventRecord {
  provider: string;
  eventId: string;
  type: string;
  orderId: string | null;
  outcome: string;
}

/** Real-money essence orders and the log of provider webhooks. */
export class PaymentRepository {
  constructor(private readonly database: PrismaClient = getDatabaseClient()) {}

  run<T>(work: (db: PaymentDb) => Promise<T>): Promise<T> {
    return this.database.$transaction(work);
  }

  createOrder(
    data: Pick<PaymentOrderRow, "userId" | "packId" | "provider" | "essence" | "amountMinor" | "currency">,
  ): Promise<PaymentOrderRow> {
    return this.database.paymentOrder.create({ data });
  }

  async updateOrder(
    id: string,
    data: PaymentOrderUpdate,
    db: PaymentDb = this.database,
  ): Promise<PaymentOrderRow> {
    return db.paymentOrder.update({ where: { id }, data });
  }

  /** Locks the player's row, so two first orders paid at once cannot both earn the first-purchase bonus. */
  async lockUser(db: PaymentDb, userId: string): Promise<void> {
    await db.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`);
  }

  /** Whether the player has ever been credited for an order (refunded ones count). */
  async hasPaidOrder(userId: string, db: PaymentDb = this.database): Promise<boolean> {
    const paid = await db.paymentOrder.findFirst({
      where: { userId, paidAt: { not: null } },
      select: { id: true },
    });
    return paid !== null;
  }

  findOrder(id: string): Promise<PaymentOrderRow | null> {
    return this.database.paymentOrder.findUnique({ where: { id } });
  }

  /**
   * Records a webhook before acting on it. False when this provider event was already recorded:
   * a second delivery waits on the unique index until the first commits, then sees it.
   */
  async claimEvent(db: PaymentDb, event: PaymentEventRecord): Promise<boolean> {
    const { count } = await db.paymentEvent.createMany({ data: [event], skipDuplicates: true });
    return count === 1;
  }

  async setEventOutcome(
    db: PaymentDb,
    provider: string,
    eventId: string,
    outcome: string,
    orderId: string | null,
  ): Promise<void> {
    await db.paymentEvent.update({
      where: { provider_eventId: { provider, eventId } },
      data: { outcome, orderId },
    });
  }

  /** Locks the order until the transaction ends, so two webhooks for one order apply in turn. */
  async lockOrder(db: PaymentDb, id: string): Promise<PaymentOrderRow | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const rows = await db.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT "id" FROM "PaymentOrder" WHERE "id" = ${id}::uuid FOR UPDATE`,
    );
    if (!rows[0]) return null;
    return db.paymentOrder.findUnique({ where: { id } });
  }

  async lockOrderByTransaction(
    db: PaymentDb,
    provider: string,
    transactionId: string,
  ): Promise<PaymentOrderRow | null> {
    const rows = await db.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT "id" FROM "PaymentOrder" WHERE "provider" = ${provider} AND "providerTransactionId" = ${transactionId} FOR UPDATE`,
    );
    return rows[0] ? db.paymentOrder.findUnique({ where: { id: rows[0].id } }) : null;
  }
}
