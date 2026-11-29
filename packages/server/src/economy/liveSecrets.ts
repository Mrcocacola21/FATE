import type { GameEvent, GameOverResult, PlayerId } from "rules";
import { botDifficultyOf } from "../bot/identity";
import type { SecretId } from "./rewards";

/** The part of a live room the secrets look at. */
export interface SecretRoom {
  matchId: string | null;
  roomMode: "normal" | "test";
  state: {
    units: Record<string, { owner: PlayerId } | undefined>;
    gameOver: GameOverResult | null;
  };
  seatIdentities: Record<PlayerId, { userId: string } | null>;
}

type RecordSecret = (userId: string, secretId: SecretId) => Promise<unknown>;

/** Doubles a player must roll in one match for "three-doubles". */
export const DOUBLES_FOR_SECRET = 3;

/**
 * Secret achievements only the live match can see: a third double in one match, a win without
 * a word in chat, and the "well played" sticker sent after a defeat. Only persisted matches
 * count (not test rooms); the bot never earns anything. Recording is fire-and-forget: a failure
 * is logged and never touches the game.
 */
export class LiveSecrets {
  private readonly doubles = new WeakMap<object, Partial<Record<PlayerId, number>>>();
  private readonly ended = new WeakSet<object>();

  constructor(
    private readonly record: RecordSecret,
    private readonly onError: (error: unknown) => void = () => undefined,
  ) {}

  private player(room: SecretRoom, seat: PlayerId | undefined): string | null {
    if (!seat) return null;
    const userId = room.seatIdentities[seat]?.userId;
    return userId && botDifficultyOf(userId) === null ? userId : null;
  }

  private unlock(userId: string | null, secretId: SecretId) {
    if (!userId) return;
    this.record(userId, secretId).catch(this.onError);
  }

  private counts(room: SecretRoom) {
    return !!room.matchId && room.roomMode !== "test";
  }

  /** After each accepted action; `spoke(userId)` tells whether the player wrote in this room. */
  afterAction(room: SecretRoom, events: readonly GameEvent[], spoke: (userId: string) => boolean) {
    if (!this.counts(room)) return;
    const tally = this.doubles.get(room) ?? {};
    for (const event of events) {
      if (event.type !== "attackResolved") continue;
      const rolls: Array<[string, boolean]> = [
        [event.attackerId, event.attackerRoll.isDouble && event.attackerRollIsNew !== false],
        [event.defenderId, event.defenderRoll.isDouble],
      ];
      for (const [unitId, isDouble] of rolls) {
        const seat = room.state.units[unitId]?.owner;
        if (!isDouble || !seat) continue;
        tally[seat] = (tally[seat] ?? 0) + 1;
        if (tally[seat] === DOUBLES_FOR_SECRET)
          this.unlock(this.player(room, seat), "three-doubles");
      }
    }
    this.doubles.set(room, tally);

    const over = room.state.gameOver;
    if (!over || this.ended.has(room)) return;
    this.ended.add(room);
    const winner = this.player(room, over.winnerPlayerId);
    // A real fight against a real player: not a surrender or a disconnect, not the bot.
    if (
      winner &&
      over.reason === "allEnemyUnitsDefeated" &&
      this.player(room, over.loserPlayerId) &&
      !spoke(winner)
    )
      this.unlock(winner, "silent-victory");
  }

  /** After a chat message is stored: the loser's "well played" sticker once the match is over. */
  afterChat(room: SecretRoom, userId: string, sticker: string | undefined) {
    const over = room.state.gameOver;
    if (!this.counts(room) || !over || sticker !== "well-played") return;
    if (this.player(room, over.loserPlayerId) === userId) this.unlock(userId, "good-loser");
  }
}
