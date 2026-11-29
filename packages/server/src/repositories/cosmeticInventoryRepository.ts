import type { CosmeticKind, CosmeticSource, Prisma, PrismaClient } from "@prisma/client";
import { getDatabaseClient } from "../db/client";

export interface OwnedCosmeticRow {
  kind: CosmeticKind;
  itemId: string;
  source: CosmeticSource;
  acquiredAt: Date;
}

/** The cosmetics a player has earned or bought; free ones are never stored. */
export class CosmeticInventoryRepository {
  constructor(private readonly database: PrismaClient = getDatabaseClient()) {}

  /** Adds the item unless it is already owned; true when this call added it. */
  async grant(
    userId: string,
    kind: CosmeticKind,
    itemId: string,
    source: CosmeticSource,
    db: Prisma.TransactionClient = this.database,
  ): Promise<boolean> {
    const { count } = await db.ownedCosmetic.createMany({
      data: [{ userId, kind, itemId, source }],
      skipDuplicates: true,
    });
    return count === 1;
  }

  /** The subset of `items` the player owns, as `KIND:itemId` strings. */
  async owned(
    userId: string,
    items: ReadonlyArray<{ kind: CosmeticKind; itemId: string }>,
    db: Prisma.TransactionClient = this.database,
  ): Promise<Set<string>> {
    if (items.length === 0) return new Set();
    const rows = await db.ownedCosmetic.findMany({
      where: { userId, OR: items.map(({ kind, itemId }) => ({ kind, itemId })) },
      select: { kind: true, itemId: true },
    });
    return new Set(rows.map((row) => `${row.kind}:${row.itemId}`));
  }

  list(userId: string): Promise<OwnedCosmeticRow[]> {
    return this.database.ownedCosmetic.findMany({
      where: { userId },
      select: { kind: true, itemId: true, source: true, acquiredAt: true },
      orderBy: [{ acquiredAt: "asc" }, { kind: "asc" }, { itemId: "asc" }],
    });
  }
}
