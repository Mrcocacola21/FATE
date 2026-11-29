import type { PrismaClient } from "@prisma/client";
import { getDatabaseClient } from "../db/client";
import { safeParticipantSquad } from "../persistence/matchResult";
import {
  CALIBRATION_GAMES,
  type DailyReroll,
  type DailyTier,
  type PlayedMatch,
} from "../economy/rewards";

/** Reads what rewards are computed from: a player's finished matches and established peak. */
export class RewardRepository {
  constructor(private readonly database: PrismaClient = getDatabaseClient()) {}

  /** Every finished match the player took part in, optionally only those finished since `since`. */
  async playedMatches(userId: string, since?: Date): Promise<PlayedMatch[]> {
    const rows = await this.database.matchParticipant.findMany({
      where: {
        userId,
        match: { status: "FINISHED", ...(since ? { finishedAt: { gte: since } } : {}) },
      },
      select: {
        outcome: true,
        squad: true,
        match: {
          select: {
            isRated: true,
            botDifficulty: true,
            gameMode: true,
            finishedAt: true,
            finishReason: true,
          },
        },
      },
    });
    return rows
      .filter((row) => row.match.finishedAt !== null)
      .map((row) => ({
        outcome: row.outcome,
        isRated: row.match.isRated,
        bot: row.match.botDifficulty,
        gameMode: row.match.gameMode,
        finishedAt: row.match.finishedAt!,
        finishReason: row.match.finishReason,
        heroes: (safeParticipantSquad(row.squad) ?? [])
          .map((entry) => entry.heroId)
          .filter((hero): hero is string => hero !== null),
      }));
  }

  /** The best rating after calibration in any mode, or null while every mode is calibrating. */
  async peakRating(userId: string): Promise<number | null> {
    const best = await this.database.ratingHistory.aggregate({
      where: { userId, gameMode: { not: null }, ratedGameNumber: { gte: CALIBRATION_GAMES } },
      _max: { ratingAfter: true },
    });
    return best._max.ratingAfter ?? null;
  }

  async secrets(userId: string): Promise<Set<string>> {
    const rows = await this.database.secretAchievement.findMany({
      where: { userId },
      select: { achievementId: true },
    });
    return new Set(rows.map((row) => row.achievementId));
  }

  /** Records a secret once; true when this call unlocked it. */
  async unlockSecret(userId: string, achievementId: string): Promise<boolean> {
    const created = await this.database.secretAchievement.createMany({
      data: [{ userId, achievementId }],
      skipDuplicates: true,
    });
    return created.count === 1;
  }

  /** Whether any shop purchase ever left the player with exactly no essence. */
  async spentToZero(userId: string): Promise<boolean> {
    const row = await this.database.essenceTransaction.findFirst({
      where: { userId, reason: "SHOP_PURCHASE", balanceAfter: 0 },
      select: { id: true },
    });
    return row !== null;
  }

  async reroll(userId: string, day: string): Promise<DailyReroll | null> {
    const row = await this.database.dailyTaskReroll.findUnique({
      where: { userId_day: { userId, day } },
    });
    return row
      ? { tier: row.tier as DailyTier, taskId: row.taskId, createdAt: row.createdAt }
      : null;
  }

  /** Records the day's one reroll; false when the player already used it. */
  async saveReroll(userId: string, day: string, tier: DailyTier, taskId: string): Promise<boolean> {
    const created = await this.database.dailyTaskReroll.createMany({
      data: [{ userId, day, tier, taskId }],
      skipDuplicates: true,
    });
    return created.count === 1;
  }
}
