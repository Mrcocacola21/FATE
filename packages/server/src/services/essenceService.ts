import type { EssenceReason } from "@prisma/client";
import { AuthError } from "../auth/authErrors";
import { AppError } from "../errors/appError";
import type {
  EssenceDb,
  EssenceLedgerRow,
  EssenceRepository,
} from "../repositories/essenceRepository";

/**
 * Essence («Есенція»), the one in-game currency. Every change goes through credit or debit:
 * the balance and its ledger row are written in one transaction under a lock on the player's
 * row, and the idempotency key makes a repeated call a no-op that returns the first result.
 *
 * Idempotency keys name the thing being paid for, never the attempt, and start with the user:
 *   `<reason>:<userId>:<what>` e.g. `achievement:<userId>:beat-archmage`,
 *   `daily:<userId>:2026-11-28:win-3`, `rating-peak:<userId>:1500`, `match-win:<userId>:2026-11-28:2`,
 *   `shop:<userId>:dice:amber`, `purchase:<userId>:<paymentId>`, `refund:<userId>:<paymentId>`,
 *   `grant:<userId>:<ticket>`.
 * See `essenceKey` below.
 */
export const ESSENCE_REASONS = [
  "ACHIEVEMENT",
  "DAILY",
  "RATING_PEAK",
  "MATCH_WIN",
  "SHOP_PURCHASE",
  "PURCHASE",
  "GRANT",
  "REFUND",
] as const satisfies readonly EssenceReason[];

/** Reasons that add essence; SHOP_PURCHASE and REFUND spend it. */
export const CREDIT_REASONS: readonly EssenceReason[] = [
  "ACHIEVEMENT",
  "DAILY",
  "RATING_PEAK",
  "MATCH_WIN",
  "PURCHASE",
  "GRANT",
];
export const DEBIT_REASONS: readonly EssenceReason[] = ["SHOP_PURCHASE", "REFUND"];

/** The largest single movement; a guard against unit mistakes, far above any real reward or price. */
export const MAX_ESSENCE_AMOUNT = 1_000_000;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 200;

const KEY_PREFIX: Record<EssenceReason, string> = {
  ACHIEVEMENT: "achievement",
  DAILY: "daily",
  RATING_PEAK: "rating-peak",
  MATCH_WIN: "match-win",
  SHOP_PURCHASE: "shop",
  PURCHASE: "purchase",
  GRANT: "grant",
  REFUND: "refund",
};

/** Builds a key in the shared convention: `essenceKey("DAILY", userId, "2026-11-28", "win-3")`. */
export function essenceKey(reason: EssenceReason, userId: string, ...parts: string[]): string {
  if (parts.length === 0 || parts.some((part) => part.length === 0))
    throw new Error("An essence key needs a non-empty subject.");
  return [KEY_PREFIX[reason], userId, ...parts].join(":");
}

/** The start shared by every key under these parts, e.g. all of a player's achievements. */
export function essenceKeyPrefix(
  reason: EssenceReason,
  userId: string,
  ...parts: string[]
): string {
  return [KEY_PREFIX[reason], userId, ...parts, ""].join(":");
}

export interface EssenceMovement {
  /** The ledger row: the new one, or the earlier one with the same key. */
  transaction: EssenceLedgerRow;
  /** The balance right after that row. For a repeat this is history, not the live balance. */
  balance: number;
  /** False when the key had already been used and nothing moved. */
  applied: boolean;
}

function assertAmount(amount: number) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_ESSENCE_AMOUNT)
    throw new Error("Essence amounts are positive whole numbers.");
}

export const insufficientEssence = () =>
  new AppError("INSUFFICIENT_ESSENCE", 409, "Not enough essence.");

export class EssenceService {
  constructor(private readonly essence: EssenceRepository) {}

  /** Adds essence. Pass `tx` to make it part of a larger transaction. */
  async credit(
    userId: string,
    amount: number,
    reason: EssenceReason,
    idempotencyKey: string,
    tx?: EssenceDb,
  ): Promise<EssenceMovement> {
    if (!CREDIT_REASONS.includes(reason)) throw new Error(`${reason} does not credit essence.`);
    assertAmount(amount);
    return this.move(userId, amount, reason, idempotencyKey, tx);
  }

  /**
   * Spends essence, or throws INSUFFICIENT_ESSENCE and changes nothing. Pass `tx` to make it part
   * of a larger transaction, e.g. a shop purchase that also grants the item.
   */
  async debit(
    userId: string,
    amount: number,
    reason: EssenceReason,
    idempotencyKey: string,
    tx?: EssenceDb,
  ): Promise<EssenceMovement> {
    if (!DEBIT_REASONS.includes(reason)) throw new Error(`${reason} does not debit essence.`);
    assertAmount(amount);
    return this.move(userId, -amount, reason, idempotencyKey, tx);
  }

  /**
   * Takes back up to `amount`, but never more than the player holds: the balance stays at zero or
   * above (the database CHECK). Returns what was taken and the part that could not be, or the
   * earlier result when `idempotencyKey` was already used. For refunds, where the essence may
   * already be spent and the shortfall is recorded instead of a negative balance.
   */
  async debitUpTo(
    userId: string,
    amount: number,
    reason: EssenceReason,
    idempotencyKey: string,
    tx?: EssenceDb,
  ): Promise<{ taken: number; shortfall: number; balance: number; applied: boolean }> {
    if (!DEBIT_REASONS.includes(reason)) throw new Error(`${reason} does not debit essence.`);
    assertAmount(amount);
    return this.essence.run(async (db) => {
      const current = await this.essence.lockBalance(db, userId);
      if (current === null) throw new AuthError("USER_NOT_FOUND");
      const earlier = await this.essence.findByKey(db, idempotencyKey);
      if (earlier) {
        if (earlier.userId !== userId || earlier.reason !== reason || -earlier.amount > amount)
          throw new AppError(
            "ESSENCE_KEY_CONFLICT",
            409,
            "This idempotency key was already used for a different movement.",
          );
        const taken = -earlier.amount;
        return { taken, shortfall: amount - taken, balance: current, applied: false };
      }
      const taken = Math.min(current, amount);
      if (taken === 0) return { taken: 0, shortfall: amount, balance: current, applied: true };
      const moved = await this.move(userId, -taken, reason, idempotencyKey, db);
      return { taken, shortfall: amount - taken, balance: moved.balance, applied: true };
    }, tx);
  }

  /**
   * Credits whatever is still owed up to `target` in total for `reason`, e.g. rating-peak payouts
   * that grow with each new peak. Reads what was paid under the player's row lock, so two calls
   * at once never pay the same difference twice. Null when nothing is owed.
   */
  async topUpTo(
    userId: string,
    reason: EssenceReason,
    target: number,
    idempotencyKey: string,
    tx?: EssenceDb,
  ): Promise<EssenceMovement | null> {
    if (!CREDIT_REASONS.includes(reason)) throw new Error(`${reason} does not credit essence.`);
    return this.essence.run(async (db) => {
      if ((await this.essence.lockBalance(db, userId)) === null)
        throw new AuthError("USER_NOT_FOUND");
      const owed = target - (await this.essence.sumAmount(db, userId, reason));
      if (owed <= 0) return null;
      return this.move(userId, Math.min(owed, MAX_ESSENCE_AMOUNT), reason, idempotencyKey, db);
    }, tx);
  }

  /** Keys of this player's ledger rows that start with `prefix`, with when they were written. */
  keyed(userId: string, prefix: string) {
    return this.essence.keyed(userId, prefix);
  }

  /**
   * Runs `work` in one database transaction, for a debit or credit composed with other writes
   * (an item grant, a claimed reward). Pass the `tx` it receives to every call inside.
   */
  transaction<T>(work: (tx: EssenceDb) => Promise<T>): Promise<T> {
    return this.essence.run(work);
  }

  async getBalance(userId: string): Promise<number> {
    const balance = await this.essence.balance(userId);
    if (balance === null) throw new AuthError("USER_NOT_FOUND");
    return balance;
  }

  /** The balance and the newest ledger rows, for the player themself. */
  async getWallet(userId: string, limit = 20) {
    const balance = await this.getBalance(userId);
    const rows = await this.essence.recent(userId, Math.min(Math.max(limit, 1), 100));
    return {
      balance,
      transactions: rows.map((row) => ({
        id: row.id,
        amount: row.amount,
        balanceAfter: row.balanceAfter,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  private move(
    userId: string,
    delta: number,
    reason: EssenceReason,
    idempotencyKey: string,
    tx?: EssenceDb,
  ): Promise<EssenceMovement> {
    if (
      idempotencyKey.length === 0 ||
      idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH ||
      !idempotencyKey.includes(userId)
    )
      throw new Error("An essence idempotency key must name the user (see essenceKey).");

    return this.essence.run(async (db) => {
      const current = await this.essence.lockBalance(db, userId);
      if (current === null) throw new AuthError("USER_NOT_FOUND");
      const earlier = await this.essence.findByKey(db, idempotencyKey);
      if (earlier) {
        if (earlier.userId !== userId || earlier.amount !== delta || earlier.reason !== reason)
          throw new AppError(
            "ESSENCE_KEY_CONFLICT",
            409,
            "This idempotency key was already used for a different movement.",
          );
        return { transaction: earlier, balance: earlier.balanceAfter, applied: false };
      }
      const balance = current + delta;
      if (balance < 0) throw insufficientEssence();
      await this.essence.setBalance(db, userId, balance);
      const transaction = await this.essence.append(db, {
        userId,
        amount: delta,
        balanceAfter: balance,
        reason,
        idempotencyKey,
      });
      return { transaction, balance, applied: true };
    }, tx);
  }
}
