import { useEffect, useSyncExternalStore } from "react";
import { essenceApi } from "../api/essenceApi";
import { useAuthStore } from "../auth/authStore";
import {
  cosmeticUnlock,
  type CosmeticKind,
  type CosmeticUnlock,
} from "../../../rules/src/cosmetics/unlocks";

/**
 * What the signed-in player owns and how much essence they hold. Free cosmetics are owned by
 * everyone; the server lists only what was earned or bought. A guest owns the free ones.
 */
interface Ownership {
  owner: string | null;
  balance: number | null;
  owned: ReadonlySet<string>;
}

const EVENT = "fate-ownership-change";
const nobody: Ownership = { owner: null, balance: null, owned: new Set() };
let current: Ownership = nobody;
let loading: { owner: string; request: Promise<void> } | null = null;

const keyOf = (kind: CosmeticKind, id: string) => `${kind}:${id}`;

function publish(next: Ownership) {
  current = next;
  globalThis.dispatchEvent?.(new Event(EVENT));
}

/** Reads the balance and inventory again, e.g. after a reward or a purchase. */
export function refreshOwnership(owner: string): Promise<void> {
  if (loading?.owner === owner) return loading.request;
  const request = Promise.all([essenceApi.wallet(1), essenceApi.inventory()]).then(
    ([wallet, items]) => {
      publish({
        owner,
        balance: wallet.balance,
        owned: new Set(items.map((item) => keyOf(item.kind, item.itemId))),
      });
    },
    () => {
      /* Locks and the balance are hints; the server still checks every choice. */
    },
  );
  loading = { owner, request };
  void request.finally(() => {
    if (loading?.request === request) loading = null;
  });
  return request;
}

export function resetOwnership() {
  if (current !== nobody) publish(nobody);
}

function useOwnershipState(): Ownership {
  return useSyncExternalStore(
    (onChange) => {
      globalThis.addEventListener?.(EVENT, onChange);
      return () => globalThis.removeEventListener?.(EVENT, onChange);
    },
    () => current,
    () => nobody,
  );
}

/** Loads the signed-in player's ownership once per account, and again when the window regains focus. */
function useLoadedOwnership(): Ownership & { pending: boolean } {
  const userId = useAuthStore((state) =>
    state.status === "authenticated" ? (state.user?.id ?? null) : null,
  );
  useEffect(() => {
    if (!userId) {
      resetOwnership();
      return;
    }
    if (current.owner !== userId) void refreshOwnership(userId);
    if (typeof window === "undefined") return;
    const refresh = () => void refreshOwnership(userId);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [userId]);
  const state = useOwnershipState();
  if (state.owner === userId) return { ...state, pending: false };
  return { ...nobody, pending: userId !== null };
}

/** The player's essence, or null while unknown (signed out or not loaded yet). */
export function useEssenceBalance(): number | null {
  return useLoadedOwnership().balance;
}

export interface CosmeticAccess {
  owned: boolean;
  /** How the item is unlocked; undefined for an id outside the catalog. */
  unlock: CosmeticUnlock | undefined;
}

/** `access(kind, id)` tells a picker whether an item may be equipped and how to get it if not. */
export function useCosmeticAccess(): (kind: CosmeticKind, id: string | null) => CosmeticAccess {
  const state = useLoadedOwnership();
  return (kind, id) => {
    // Choosing nothing (the default or none) is always allowed.
    if (id === null) return { owned: true, unlock: "free" };
    const unlock = cosmeticUnlock(kind, id);
    // Until a signed-in player's inventory arrives nothing is shown locked; the server decides.
    const owned = unlock === "free" || state.pending || state.owned.has(keyOf(kind, id));
    return { owned, unlock };
  };
}
