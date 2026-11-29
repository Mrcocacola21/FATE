import type { CosmeticKind as StoredKind, CosmeticSource, Prisma } from "@prisma/client";
import {
  COSMETIC_KINDS,
  cosmeticOwnedVia,
  cosmeticUnlock,
  type CosmeticKind,
  type StickerId,
} from "rules";
import type { StickerOwnership } from "../chat/stickerOwnership";
import { AppError } from "../errors/appError";
import type { CosmeticInventoryRepository } from "../repositories/cosmeticInventoryRepository";

/**
 * Who owns which cosmetic. Free items (rules COSMETIC_UNLOCK_TABLE) belong to everyone and are
 * never stored; achievement and shop items must be granted first. Achievements grant with source
 * ACHIEVEMENT, the shop with SHOP after a debit in the same transaction.
 */
export const COSMETIC_SOURCES = [
  "GRANDFATHERED",
  "ACHIEVEMENT",
  "SHOP",
  "GRANT",
] as const satisfies readonly CosmeticSource[];

export const toStoredKind = (kind: CosmeticKind): StoredKind => kind.toUpperCase() as StoredKind;
export const fromStoredKind = (kind: StoredKind): CosmeticKind =>
  kind.toLowerCase() as CosmeticKind;

export interface CosmeticRef {
  kind: CosmeticKind;
  id: string;
}

export const cosmeticNotOwned = (item: CosmeticRef) =>
  new AppError("COSMETIC_NOT_OWNED", 403, "You do not own this cosmetic.", {
    kind: item.kind,
    itemId: item.id,
  });

/** The narrow view the profile needs, so its tests can stand in for the database. */
export interface CosmeticOwnership {
  assertOwned(userId: string, items: readonly CosmeticRef[]): Promise<void>;
}

export class CosmeticInventoryService implements CosmeticOwnership, StickerOwnership {
  constructor(private readonly inventory: CosmeticInventoryRepository) {}

  /** Grants an earned or bought item; false when it was already owned or is free. */
  async grantItem(
    userId: string,
    kind: CosmeticKind,
    id: string,
    source: CosmeticSource,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const unlock = cosmeticUnlock(kind, id);
    if (!unlock) throw new Error(`Unknown ${kind} cosmetic: ${id}`);
    if (unlock === "free") return false;
    return this.inventory.grant(userId, toStoredKind(kind), id, source, tx);
  }

  async owns(userId: string, kind: CosmeticKind, id: string): Promise<boolean> {
    return (await this.unowned(userId, [{ kind, id }])).length === 0;
  }

  /** A free sticker, or one whose pack the player bought. */
  ownsSticker(userId: string, sticker: StickerId): Promise<boolean> {
    return this.owns(userId, "sticker", sticker);
  }

  /** Throws COSMETIC_NOT_OWNED for the first item the player may not equip. */
  async assertOwned(userId: string, items: readonly CosmeticRef[]): Promise<void> {
    const [missing] = await this.unowned(userId, items);
    if (missing) throw cosmeticNotOwned(missing);
  }

  /** Stored items only; the client adds the free ones from the rules catalog. */
  async listOwned(userId: string) {
    const rows = await this.inventory.list(userId);
    return {
      items: rows
        .filter((row) => (COSMETIC_KINDS as readonly string[]).includes(fromStoredKind(row.kind)))
        .map((row) => ({
          kind: fromStoredKind(row.kind),
          itemId: row.itemId,
          source: row.source,
          acquiredAt: row.acquiredAt.toISOString(),
        })),
    };
  }

  private async unowned(userId: string, items: readonly CosmeticRef[]): Promise<CosmeticRef[]> {
    const locked = items
      .filter((item) => cosmeticUnlock(item.kind, item.id) !== "free")
      // A pack sticker is owned through its pack; an id outside the catalog never is.
      .map((item) => ({ item, via: cosmeticOwnedVia(item.kind, item.id) }));
    const unknown = locked.find((entry) => entry.via === undefined);
    if (unknown) return [unknown.item];
    if (locked.length === 0) return [];
    const owned = await this.inventory.owned(
      userId,
      locked.map(({ via }) => ({ kind: toStoredKind(via!.kind), itemId: via!.id })),
    );
    return locked
      .filter(({ via }) => !owned.has(`${toStoredKind(via!.kind)}:${via!.id}`))
      .map(({ item }) => item);
  }
}
