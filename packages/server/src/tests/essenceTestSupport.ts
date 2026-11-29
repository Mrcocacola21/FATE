import type { EssenceLedgerRow, EssenceRepository } from "../repositories/essenceRepository";
import type { CosmeticInventoryRepository } from "../repositories/cosmeticInventoryRepository";
import { EssenceService } from "../services/essenceService";
import { CosmeticInventoryService } from "../services/cosmeticInventoryService";

/** In-memory stand-ins for the essence and inventory repositories, shared by unit and contract tests. */
export const ALICE = "00000000-0000-4000-8000-00000000000a";
export const BOB = "00000000-0000-4000-8000-00000000000b";

/**
 * The repository in memory. `run` holds a per-store lock for the whole unit of work, which is
 * what the row lock (SELECT ... FOR UPDATE) gives the real one, and rolls back on a throw.
 */
export function memoryEssence(initial: Record<string, number> = { [ALICE]: 0, [BOB]: 0 }) {
  let balances = { ...initial };
  let ledger: EssenceLedgerRow[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  let clock = 0;
  // Stands in for the transaction client, so work nested in an open unit joins it, as with Prisma.
  const inUnit = { memoryTransaction: true };
  const repository = {
    run<T>(work: (db: never) => Promise<T>, outer?: unknown): Promise<T> {
      if (outer === inUnit) return work(inUnit as never);
      const next = queue.then(async () => {
        const saved = { balances: { ...balances }, ledger: [...ledger] };
        try {
          return await work(inUnit as never);
        } catch (error) {
          balances = saved.balances;
          ledger = saved.ledger;
          throw error;
        }
      });
      queue = next.catch(() => undefined);
      return next;
    },
    async lockBalance(_db: never, userId: string) {
      await Promise.resolve();
      return userId in balances ? balances[userId]! : null;
    },
    async findByKey(_db: never, key: string) {
      return ledger.find((row) => row.idempotencyKey === key) ?? null;
    },
    async setBalance(_db: never, userId: string, balance: number) {
      if (balance < 0) throw new Error("CHECK constraint");
      balances[userId] = balance;
    },
    async append(_db: never, row: Omit<EssenceLedgerRow, "id" | "createdAt">) {
      if (ledger.some((other) => other.idempotencyKey === row.idempotencyKey))
        throw new Error("unique constraint");
      const stored = { ...row, id: `tx-${ledger.length + 1}`, createdAt: new Date(++clock) };
      ledger.push(stored);
      return stored;
    },
    async sumAmount(_db: never, userId: string, reason: string) {
      return ledger
        .filter((row) => row.userId === userId && row.reason === reason)
        .reduce((total, row) => total + row.amount, 0);
    },
    async keyed(userId: string, prefix: string) {
      return ledger.filter((row) => row.userId === userId && row.idempotencyKey.startsWith(prefix));
    },
    async balance(userId: string) {
      return userId in balances ? balances[userId]! : null;
    },
    async recent(userId: string, limit: number) {
      return ledger
        .filter((row) => row.userId === userId)
        .reverse()
        .slice(0, limit);
    },
  };
  return {
    service: new EssenceService(repository as unknown as EssenceRepository),
    balances: () => balances,
    ledger: () => ledger,
  };
}

export function memoryInventory(rows: Array<[string, string, string]> = []) {
  const owned = new Set(rows.map((row) => row.join(":")));
  const acquired = new Map<string, Date>();
  const repository = {
    async grant(userId: string, kind: string, itemId: string) {
      const key = [userId, kind, itemId].join(":");
      if (owned.has(key)) return false;
      owned.add(key);
      acquired.set(key, new Date());
      return true;
    },
    async owned(userId: string, items: Array<{ kind: string; itemId: string }>) {
      return new Set(
        items
          .filter(({ kind, itemId }) => owned.has([userId, kind, itemId].join(":")))
          .map(({ kind, itemId }) => `${kind}:${itemId}`),
      );
    },
    async list(userId: string) {
      return [...owned]
        .map((key) => key.split(":"))
        .filter(([user]) => user === userId)
        .map(([, kind, itemId]) => ({
          kind,
          itemId,
          source: "GRANDFATHERED",
          acquiredAt: acquired.get([userId, kind, itemId].join(":")) ?? new Date(0),
        }));
    },
  };
  return new CosmeticInventoryService(repository as unknown as CosmeticInventoryRepository);
}

