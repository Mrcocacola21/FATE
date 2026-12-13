import { ApiError, isRecord, type ApiClient } from "./client";
import { authClient } from "../auth/authStore";
import { isCosmeticKind, type CosmeticKind } from "../../../rules/src/cosmetics/unlocks";

export type AchievementState = "locked" | "progress" | "done" | "claimed";
export const ACHIEVEMENT_CATEGORIES = ["victories", "bots", "heroes", "ranks", "secrets"] as const;
export type ReportedSecret = "sigil-knock" | "hidden-scroll" | "insomnia" | "void-clicks";
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];
export const DAILY_TIERS = ["easy", "medium", "hard"] as const;
export type DailyTier = (typeof DAILY_TIERS)[number];

export interface RewardItem {
  kind: CosmeticKind;
  id: string;
}
export interface Achievement {
  id: string;
  category: AchievementCategory;
  target: number;
  progress: number;
  reward: { essence: number; item: RewardItem | null };
  state: AchievementState;
  claimedAt: string | null;
  /** Hidden in the book until found: an unfound one names nothing. */
  secret: boolean;
}
export interface AchievementBook {
  items: Achievement[];
  earned: number;
}
export interface AchievementClaim {
  id: string;
  essence: number;
  item: RewardItem | null;
  balance: number;
}
export interface DailyTask {
  id: string;
  tier: DailyTier;
  target: number;
  progress: number;
  reward: number;
  rerolled: boolean;
  done: boolean;
}
export interface DailyTasks {
  day: string;
  endsAt: number;
  rerollUsed: boolean;
  tasks: DailyTask[];
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (values as readonly string[]).includes(value);

function parseItem(value: unknown): RewardItem | null {
  return isRecord(value) && isCosmeticKind(value.kind) && typeof value.id === "string"
    ? { kind: value.kind, id: value.id }
    : null;
}

function parseAchievement(value: unknown): Achievement | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !isOneOf(ACHIEVEMENT_CATEGORIES, value.category) ||
    !isCount(value.target) ||
    !isCount(value.progress) ||
    !isRecord(value.reward) ||
    !isCount(value.reward.essence) ||
    !isOneOf(["locked", "progress", "done", "claimed"] as const, value.state)
  )
    return null;
  return {
    id: value.id,
    category: value.category,
    target: value.target,
    progress: value.progress,
    reward: { essence: value.reward.essence, item: parseItem(value.reward.item) },
    state: value.state,
    claimedAt: typeof value.claimedAt === "string" ? value.claimedAt : null,
    secret: value.secret === true,
  };
}

export function parseAchievements(value: unknown): AchievementBook {
  const book = isRecord(value) ? value.achievements : undefined;
  if (!isRecord(book) || !Array.isArray(book.items) || !isCount(book.earned))
    throw new ApiError("INVALID_RESPONSE");
  return {
    items: book.items.map(parseAchievement).filter((entry): entry is Achievement => !!entry),
    earned: book.earned,
  };
}

export function parseAchievementClaim(value: unknown): AchievementClaim {
  const claim = isRecord(value) ? value.claim : undefined;
  if (
    !isRecord(claim) ||
    typeof claim.id !== "string" ||
    !isCount(claim.essence) ||
    !isCount(claim.balance)
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    id: claim.id,
    essence: claim.essence,
    item: parseItem(claim.item),
    balance: claim.balance,
  };
}

export function parseDailyTasks(value: unknown): DailyTasks {
  const daily = isRecord(value) ? value.daily : undefined;
  if (
    !isRecord(daily) ||
    typeof daily.day !== "string" ||
    !isCount(daily.endsAt) ||
    typeof daily.rerollUsed !== "boolean" ||
    !Array.isArray(daily.tasks)
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    day: daily.day,
    endsAt: daily.endsAt,
    rerollUsed: daily.rerollUsed,
    tasks: daily.tasks.filter(
      (task): task is DailyTask =>
        isRecord(task) &&
        typeof task.id === "string" &&
        isOneOf(DAILY_TIERS, task.tier) &&
        isCount(task.target) &&
        isCount(task.progress) &&
        isCount(task.reward) &&
        typeof task.rerolled === "boolean" &&
        typeof task.done === "boolean",
    ),
  };
}

export function createRewardsApi(authenticated: ApiClient) {
  return {
    achievements: () => authenticated.request("/api/achievements", parseAchievements),
    claim: (achievementId: string) =>
      authenticated.request(
        `/api/achievements/${encodeURIComponent(achievementId)}/claim`,
        parseAchievementClaim,
        { method: "POST" },
      ),
    discover: (secretId: ReportedSecret) =>
      authenticated.request(
        `/api/achievements/secrets/${encodeURIComponent(secretId)}`,
        (value: unknown) => {
          const secret = isRecord(value) ? value.secret : undefined;
          if (!isRecord(secret) || typeof secret.isNew !== "boolean")
            throw new ApiError("INVALID_RESPONSE");
          return { isNew: secret.isNew };
        },
        { method: "POST" },
      ),
    daily: () => authenticated.request("/api/daily", parseDailyTasks),
    reroll: (tier: DailyTier) =>
      authenticated.request("/api/daily/reroll", parseDailyTasks, {
        method: "POST",
        body: JSON.stringify({ tier }),
      }),
  };
}
export const rewardsApi = createRewardsApi(authClient);
