import { ApiError, isRecord, type ApiClient } from "./client";
import { authClient } from "../auth/authStore";
import {
  isCosmeticKind,
  type CosmeticKind,
} from "../../../rules/src/cosmetics/unlocks";

/** Why essence moved; mirrors the server's EssenceReason. */
export type EssenceReason =
  | "ACHIEVEMENT"
  | "DAILY"
  | "RATING_PEAK"
  | "MATCH_WIN"
  | "SHOP_PURCHASE"
  | "PURCHASE"
  | "GRANT"
  | "REFUND";

export interface EssenceTransaction {
  id: string;
  amount: number;
  balanceAfter: number;
  reason: EssenceReason | string;
  createdAt: string;
}
export interface EssenceWallet {
  balance: number;
  transactions: EssenceTransaction[];
}
export interface OwnedCosmetic {
  kind: CosmeticKind;
  itemId: string;
  source: string;
  acquiredAt: string;
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export function parseEssenceWallet(value: unknown): EssenceWallet {
  const wallet = isRecord(value) ? value.essence : undefined;
  if (!isRecord(wallet) || !isCount(wallet.balance) || !Array.isArray(wallet.transactions))
    throw new ApiError("INVALID_RESPONSE");
  return {
    balance: wallet.balance,
    transactions: wallet.transactions.filter(
      (row): row is EssenceTransaction =>
        isRecord(row) &&
        typeof row.id === "string" &&
        Number.isSafeInteger(row.amount) &&
        isCount(row.balanceAfter) &&
        typeof row.reason === "string" &&
        typeof row.createdAt === "string",
    ),
  };
}

export function parseInventory(value: unknown): OwnedCosmetic[] {
  const inventory = isRecord(value) ? value.inventory : undefined;
  if (!isRecord(inventory) || !Array.isArray(inventory.items)) throw new ApiError("INVALID_RESPONSE");
  // An item of a kind this client does not know yet is skipped, not an error.
  return inventory.items.filter(
    (item): item is OwnedCosmetic =>
      isRecord(item) &&
      isCosmeticKind(item.kind) &&
      typeof item.itemId === "string" &&
      typeof item.source === "string" &&
      typeof item.acquiredAt === "string",
  );
}

export function createEssenceApi(authenticated: ApiClient) {
  return {
    wallet: (limit?: number) =>
      authenticated.request(
        limit === undefined ? "/api/profile/essence" : `/api/profile/essence?limit=${limit}`,
        parseEssenceWallet,
      ),
    inventory: () => authenticated.request("/api/profile/inventory", parseInventory),
  };
}
export const essenceApi = createEssenceApi(authClient);
