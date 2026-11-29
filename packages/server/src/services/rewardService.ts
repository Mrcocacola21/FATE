import { AppError } from "../errors/appError";
import {
  ACHIEVEMENTS,
  LIVE_SECRETS,
  REPORTED_SECRETS,
  DAILY_REWARDS,
  DAY_MS,
  dailyProgress,
  dayStart,
  dealDailyTasks,
  playerRecord,
  WIN_BONUS,
  paidWins,
  ratingPeakTarget,
  rerollTask,
  utcDay,
  type DailyTier,
} from "../economy/rewards";
import type { RewardRepository } from "../repositories/rewardRepository";
import type { CosmeticInventoryService } from "./cosmeticInventoryService";
import { essenceKey, essenceKeyPrefix, type EssenceService } from "./essenceService";

export const achievementNotFound = () =>
  new AppError("ACHIEVEMENT_NOT_FOUND", 404, "There is no such achievement.");
export const achievementNotComplete = () =>
  new AppError("ACHIEVEMENT_NOT_COMPLETE", 409, "This achievement is not complete yet.");
export const achievementAlreadyClaimed = () =>
  new AppError("ACHIEVEMENT_ALREADY_CLAIMED", 409, "This reward was already claimed.");
export const dailyRerollUsed = () =>
  new AppError("DAILY_REROLL_USED", 409, "Today's reroll was already used.");
export const secretNotFound = () =>
  new AppError("SECRET_NOT_FOUND", 404, "There is no such secret.");
export const dailyTaskDone = () =>
  new AppError("DAILY_TASK_DONE", 409, "A finished task cannot be rerolled.");

type Reader = Pick<
  RewardRepository,
  | "playedMatches"
  | "peakRating"
  | "reroll"
  | "saveReroll"
  | "secrets"
  | "unlockSecret"
  | "spentToZero"
>;

/**
 * Daily tasks, achievements and rating-peak payouts. Progress is computed from finished matches
 * and established ratings each time; payments go through the essence ledger with keys that name
 * what is paid for, so settling twice (after a match, then on opening the page) pays once.
 */
export class RewardService {
  constructor(
    private readonly rewards: Reader,
    private readonly essence: EssenceService,
    private readonly inventory: CosmeticInventoryService,
    private readonly now: () => number = Date.now,
  ) {}

  /** Pays the day's wins, finished daily tasks and any new rating peak. After each match and on reads. */
  async settle(userId: string): Promise<void> {
    await this.settleDaily(userId);
    const target = ratingPeakTarget(await this.rewards.peakRating(userId));
    if (target > 0)
      await this.essence.topUpTo(
        userId,
        "RATING_PEAK",
        target,
        essenceKey("RATING_PEAK", userId, String(target)),
      );
  }

  /** Settles both players of a finished match; one player's failure does not stop the other. */
  async settleAll(userIds: readonly string[]): Promise<void> {
    const results = await Promise.allSettled(userIds.map((userId) => this.settle(userId)));
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw (failed as PromiseRejectedResult).reason;
  }

  private async todaysTasks(userId: string) {
    const day = utcDay(this.now());
    const [reroll, matches] = await Promise.all([
      this.rewards.reroll(userId, day),
      this.rewards.playedMatches(userId, new Date(dayStart(day))),
    ]);
    const tasks = dealDailyTasks(userId, day, reroll).map((dealt) => ({
      ...dealt,
      progress: dailyProgress(dealt, day, matches),
    }));
    return { day, reroll, tasks, matches };
  }

  private async settleDaily(userId: string) {
    const { day, tasks, matches } = await this.todaysTasks(userId);
    // The n-th paid win of the day is keyed by n: wins only add up, so each is paid once.
    for (let n = 1; n <= paidWins(matches); n += 1)
      await this.essence.credit(
        userId,
        WIN_BONUS,
        "MATCH_WIN",
        essenceKey("MATCH_WIN", userId, day, String(n)),
      );
    for (const { task, progress } of tasks)
      if (progress >= task.target)
        await this.essence.credit(
          userId,
          DAILY_REWARDS[task.tier],
          "DAILY",
          essenceKey("DAILY", userId, day, task.id),
        );
  }

  async daily(userId: string) {
    await this.settle(userId);
    const { day, reroll, tasks } = await this.todaysTasks(userId);
    const paid = new Set(
      (await this.essence.keyed(userId, essenceKeyPrefix("DAILY", userId, day))).map(
        (row) => row.idempotencyKey,
      ),
    );
    return {
      day,
      endsAt: dayStart(day) + DAY_MS,
      rerollUsed: reroll !== null,
      tasks: tasks.map(({ task, progress, rerolled }) => ({
        id: task.id,
        tier: task.tier,
        target: task.target,
        progress,
        reward: DAILY_REWARDS[task.tier],
        rerolled,
        done: paid.has(essenceKey("DAILY", userId, day, task.id)),
      })),
    };
  }

  async rerollDaily(userId: string, tier: DailyTier) {
    const { day, reroll, tasks } = await this.todaysTasks(userId);
    if (reroll) throw dailyRerollUsed();
    const current = tasks.find((dealt) => dealt.task.tier === tier)!;
    if (current.progress >= current.task.target) throw dailyTaskDone();
    const next = rerollTask(userId, day, current.task);
    if (!(await this.rewards.saveReroll(userId, day, tier, next.id))) throw dailyRerollUsed();
    return this.daily(userId);
  }

  async achievements(userId: string) {
    const [record, claimed] = await Promise.all([
      this.record(userId),
      this.essence.keyed(userId, essenceKeyPrefix("ACHIEVEMENT", userId)),
    ]);
    const claimedAt = new Map(claimed.map((row) => [row.idempotencyKey, row.createdAt]));
    let hidden = 0;
    const items = ACHIEVEMENTS.map((entry) => {
      const progress = Math.min(entry.measure(record), entry.target);
      const at = claimedAt.get(essenceKey("ACHIEVEMENT", userId, entry.id));
      const secret = entry.secret === true;
      // An unfinished secret shows nothing: no name, condition, progress or reward.
      if (secret && !at && progress < entry.target)
        return {
          id: `secret-${(hidden += 1)}`,
          category: entry.category,
          target: 1,
          progress: 0,
          reward: { essence: 0, item: null },
          state: "locked" as const,
          claimedAt: null,
          secret,
        };
      return {
        id: entry.id,
        category: entry.category,
        target: entry.target,
        progress,
        reward: { essence: entry.essence, item: entry.item ?? null },
        state: at
          ? ("claimed" as const)
          : progress >= entry.target
            ? ("done" as const)
            : progress > 0
              ? ("progress" as const)
              : ("locked" as const),
        claimedAt: at?.toISOString() ?? null,
        secret,
      };
    });
    return {
      items,
      earned: claimed.reduce((total, row) => total + row.amount, 0),
    };
  }

  private async record(userId: string) {
    const [matches, peakRating, secrets, spentToZero] = await Promise.all([
      this.rewards.playedMatches(userId),
      this.rewards.peakRating(userId),
      this.rewards.secrets(userId),
      this.rewards.spentToZero(userId),
    ]);
    return playerRecord(matches, peakRating, { secrets, spentToZero });
  }

  /** Records a secret the live game saw. Unknown ids are ignored. */
  async unlockLiveSecret(userId: string, secretId: string): Promise<boolean> {
    if (!(LIVE_SECRETS as readonly string[]).includes(secretId)) return false;
    return this.rewards.unlockSecret(userId, secretId);
  }

  /**
   * Records a secret only the client can see (a tap, the local hour). Anyone could call this, so
   * these secrets pay little and only ids on the allowlist are accepted.
   */
  async discoverSecret(userId: string, secretId: string) {
    if (!(REPORTED_SECRETS as readonly string[]).includes(secretId)) throw secretNotFound();
    return { id: secretId, isNew: await this.rewards.unlockSecret(userId, secretId) };
  }

  /** Pays an achievement's essence and grants its item in one transaction. */
  async claimAchievement(userId: string, achievementId: string) {
    const entry = ACHIEVEMENTS.find((candidate) => candidate.id === achievementId);
    if (!entry) throw achievementNotFound();
    if (entry.measure(await this.record(userId)) < entry.target) throw achievementNotComplete();
    return this.essence.transaction(async (tx) => {
      const paid = await this.essence.credit(
        userId,
        entry.essence,
        "ACHIEVEMENT",
        essenceKey("ACHIEVEMENT", userId, entry.id),
        tx,
      );
      if (!paid.applied) throw achievementAlreadyClaimed();
      if (entry.item)
        await this.inventory.grantItem(userId, entry.item.kind, entry.item.id, "ACHIEVEMENT", tx);
      return {
        id: entry.id,
        essence: entry.essence,
        item: entry.item ?? null,
        balance: paid.balance,
      };
    });
  }
}
