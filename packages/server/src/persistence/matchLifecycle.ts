import { MatchTypeError, validateMatchType } from "../matches/matchType";
import { BOT_CONNECTION_ID, botIdentity, durableUserId } from "../bot/identity";
import type { BotDifficulty } from "../bot/types";
import { activeMatchIdleMs, lobbyReconnectGraceMs, reconnectGraceMs } from "../matches/reconnectPolicy";
import { applicationMetrics, type ApplicationMetrics } from "../observability/metrics";
import { readMatchmakingConfig, type MatchmakingConfig } from "../matchmaking/config";
import { ratedCompatibility, type RatedCompatibility } from "../lobby/metadata";
import { RatingService } from "../services/ratingService";
import { RatingRepository } from "../repositories/ratingRepository";
import type { DraftState, GameAction, GameModeId, HeroSelection, PlayerId } from "rules";
import { rebuildDraftedArmies } from "../modes/roomModes";
import type { CommandResult } from "../commandResult";
import { captureReplaySetup } from "../replay/actionSetup";
import { toAcceptedActionRecord, type DraftAction, type LobbyModeAction } from "./acceptedAction";
import { MatchActionQueue } from "./matchActionQueue";
import { MATCH_SNAPSHOT_FORMAT_VERSION } from "./matchSnapshot";
import { MatchSnapshotService } from "../services/matchSnapshotService";
import { getMaxLogEvents, listGameRooms, playerSeated, touchGameRoom } from "../store";
import { extractPersistentMatchResult, MatchResultError } from "./matchResult";
import { Prisma } from "@prisma/client";
import { RatingError } from "../rating/ratingError";
import { Glicko2Error } from "../rating/glicko2";
import {
  hasDistinctPlayerIdentities,
  identityDisplayName,
  type ConnectionIdentity,
} from "../auth/connectionIdentity";
import type { PairAttempt } from "../matchmaking/types";
import { PairCreationRolledBack } from "../matchmaking/errors";
import { rejected } from "../commandResult";
import { randomUUID } from "node:crypto";
import {
  applyGameAction,
  cleanupGameRooms,
  createGameRoomWithId,
  deleteGameRoom,
  getGameRoom,
  publishGameRoom,
  type CreateGameOptions,
  type GameRoom,
} from "../store";
import { drainRoomCommands, enqueueRoomCommand, fateRoomKey, getQueuedFateRoomIds } from "../roomQueue";
import { MatchRepository } from "../repositories/matchRepository";
import { productionRewards } from "../services/productionRewards";
import {
  MatchService,
  type MatchPersistence,
  type SeatParticipantInput,
  type StartedMatchInput,
  type FinishedMatchInput,
} from "../services/matchService";

type Logger = {
  info: (data: object, message: string) => void;
  error: (data: object, message: string) => void;
};
interface Projection {
  roomId: string;
  matchId: string;
  names: Map<PlayerId, SeatParticipantInput>;
  dirtySeats: Set<PlayerId>;
  removedSeats: Set<PlayerId>;
  gameMode?: string;
  started: boolean;
  start?: StartedMatchInput;
  finish?: FinishedMatchInput;
  finishAttempts?: number;
  nextFinishAttemptAt?: number;
  finished?: boolean;
  resultBlocked?: boolean;
  cancel?: Date;
  removed: boolean;
  interrupt?: string;
}

export class MatchCreationError extends Error {
  readonly statusCode = 503;
  readonly code = "MATCH_PERSISTENCE_UNAVAILABLE";
  constructor(readonly cause?: unknown) {
    super("Unable to create persistent room");
  }
}

const SLOW_FINISH_RETRY_MS = 60_000;

function abandonment(room: GameRoom, now: number): "idleMatch" | "emptyLobby" | null {
  if (room.roomMode !== "normal" || !room.matchId || room.interruptionReason) return null;
  if (room.state.phase === "ended") return null;
  if (room.participantsLocked) {
    // Not lastActivityAt: a client that keeps reconnecting touches that without playing.
    const lastAction = room.actionLog.at(-1)?.at ?? room.lastActivityAt;
    return now - lastAction > activeMatchIdleMs() ? "idleMatch" : null;
  }
  const empty = room.state.phase === "lobby" && !room.state.pendingRoll &&
    !playerSeated(room, "P1") && !playerSeated(room, "P2") && !room.spectators.size;
  // A matched pair gets longer to arrive, but its reservation keeps both out of the queue.
  const patience = room.reservedUserIds ? reconnectGraceMs() : lobbyReconnectGraceMs();
  return empty && now - room.lastActivityAt > patience ? "emptyLobby" : null;
}

/** In-memory runtime with tracked durable metadata, journal and private checkpoints. */
export class MatchLifecycle {
  private readonly recoveryGrace = new Map<string, Map<PlayerId, NodeJS.Timeout>>();
  onInterrupted: (room: GameRoom) => void = () => {};
  /** What a seat's expired window means is decided where sockets and other windows are known. */
  onSeatWindowExpired: (room: GameRoom, seat: PlayerId) => Promise<unknown> =
    (room) => this.interruptRoom(room, "SERVER_RECONNECT_GRACE_EXPIRED");

  startRecoveryGrace(room: GameRoom): void {
    for (const seat of ["P1", "P2"] as const) {
      // The bot is back the moment the room is; only the player has a window to return.
      if (room.bot?.seat === seat) continue;
      let seats = this.recoveryGrace.get(room.id);
      if (!seats) this.recoveryGrace.set(room.id, seats = new Map());
      const timer = setTimeout(() => {
        void enqueueRoomCommand(fateRoomKey(room.id), async () => {
          if (this.recoveryGrace.get(room.id)?.get(seat) !== timer) return;
          await this.onSeatWindowExpired(room, seat);
        }).catch(() => this.logger.error({ event: "match:grace_expiry_failed", roomId: room.id }, "Recovery grace expiry failed"));
      }, reconnectGraceMs());
      timer.unref();
      seats.set(seat, timer);
      (room.recoveryGraceExpiresAt ??= {})[seat] = Date.now() + reconnectGraceMs();
    }
  }

  participantConnected(room: GameRoom, seat: PlayerId): void {
    const seats = this.recoveryGrace.get(room.id);
    const timer = seats?.get(seat);
    if (timer) clearTimeout(timer);
    seats?.delete(seat);
    if (!seats?.size) this.recoveryGrace.delete(room.id);
    delete room.recoveryGraceExpiresAt?.[seat];
  }

  private clearRecoveryGrace(roomId: string): void {
    for (const timer of this.recoveryGrace.get(roomId)?.values() ?? []) clearTimeout(timer);
    this.recoveryGrace.delete(roomId);
  }

  /** Caller holds the room queue. No winner is inferred from transport events. */
  async interruptRoom(room: GameRoom, reason: string): Promise<void> {
    if (getGameRoom(room.id) !== room || room.state.phase === "ended") return;
    const p = this.projection(room);
    if (!p || !this.getService().interruptMatch) return;
    room.interruptionReason ??= reason;
    this.clearRecoveryGrace(room.id);
    // Stop commands immediately; keep the room as a blocker until the write commits.
    p.interrupt = room.interruptionReason;
    p.resultBlocked = false;
    await this.actionQueue.drain(p.matchId);
    await this.flush(p);
  }

  /** Called inside a missing room's queue; never reconstruct over in-flight local writes. */
  async prepareMissingRoom(matchId: string): Promise<boolean> {
    const p = this.projections.get(matchId);
    if (!p) return true;
    if (this.completions.has(matchId)) return false;
    if (p.resultBlocked || !(await this.actionQueue.drain(matchId))) {
      // The runtime is gone and the durable stream cannot be completed safely.
      // Preserve history and release through neutral interruption, never a fake result.
      p.resultBlocked = false;
      p.finish = undefined;
      p.interrupt = "SERVER_RUNTIME_JOURNAL_UNAVAILABLE";
    }
    await this.flush(p);
    return !this.hasPending(p);
  }
  private readonly projections = new Map<string, Projection>();
  private service?: MatchPersistence;
  private timer?: NodeJS.Timeout;
  private sweepTimer?: NodeJS.Timeout;
  private retryRun?: Promise<void>;
  private closing = false;
  private readonly stagedPairs = new Map<string, GameRoom>();
  private readonly uncertainPairs = new Set<string>();
  readonly actionQueue: MatchActionQueue;
  private readonly completions = new Map<string, Promise<void>>();
  private ratingService?: RatingService;
  private ratedLobbyConfig: MatchmakingConfig = readMatchmakingConfig();
  private loadLobbyRatings = (ids: string[], gameMode: GameModeId) =>
    (this.ratingService ??= new RatingService(
      new RatingRepository(),
      this.logger,
    )).getPlayerRatings(ids, gameMode);

  configureRatedLobbies(
    config: MatchmakingConfig,
    loadRatings: (ids: string[], gameMode: GameModeId) => Promise<Map<string, number>>,
  ) {
    this.ratedLobbyConfig = config;
    this.loadLobbyRatings = loadRatings;
  }

  async refreshRatedLobbies(rooms: GameRoom[]): Promise<Map<string, RatedCompatibility>> {
    const waiting = rooms.filter(
      (room) =>
        room.roomMode === "normal" && room.matchType === "RATED" && room.state.phase === "lobby",
    );
    const ratingsByMode = new Map<GameModeId, Map<string, number>>();
    for (const gameMode of new Set(waiting.map((room) => room.gameMode))) {
      const ids = [
        ...new Set(
          waiting
            .filter((room) => room.gameMode === gameMode)
            .flatMap((room) =>
              (["P1", "P2"] as const)
                .map((seat) => room.seatIdentities[seat]?.userId)
                .filter((id): id is string => !!id),
            ),
        ),
      ];
      try {
        if (ids.length) ratingsByMode.set(gameMode, await this.loadLobbyRatings(ids, gameMode));
      } catch {
        /* Fail closed for this mode during DB outages. */
      }
    }
    const resolved = new Map<string, RatedCompatibility>();
    for (const room of waiting) {
      const rating = (seat: PlayerId) =>
        ratingsByMode.get(room.gameMode)?.get(room.seatIdentities[seat]?.userId ?? "") ?? null;
      room.ratedCompatibility = ratedCompatibility(
        { P1: rating("P1"), P2: rating("P2") },
        this.ratedLobbyConfig.maxRange,
        hasDistinctPlayerIdentities(room),
      );
      resolved.set(room.id, room.ratedCompatibility);
    }
    return resolved;
  }

  /** Shared by every start transport and the draft transition, inside the room queue. */
  async validateStart(room: GameRoom) {
    if (room.roomMode === "test") return null;
    if (!hasDistinctPlayerIdentities(room)) {
      await this.refreshRatedLobbies([room]);
      return rejected(room.matchType === "RATED" ? "RATED_MATCH_INVALID_PARTICIPANTS" : "AUTH_REQUIRED", "Two distinct authenticated players are required");
    }
    if (room.matchType === "RATED" && !room.reservedUserIds) {
      // Use this lookup's result, never a discovery response racing to update metadata.
      const compatibility = (await this.refreshRatedLobbies([room])).get(room.id);
      if (!compatibility?.eligible)
        return rejected(compatibility?.reason ?? "RATED_RATING_UNAVAILABLE",
          compatibility?.reason === "RATED_RATING_DIFFERENCE_TOO_LARGE" ?
            "Rating difference is too large for a Rated match" : "Unable to verify player ratings");
    }
    return null;
  }

  constructor(
    private readonly logger: Logger,
    service?: MatchPersistence,
    private readonly snapshots: MatchSnapshotService = new MatchSnapshotService(),
    private readonly roomSeed?: () => number,
    private readonly metrics: ApplicationMetrics = applicationMetrics,
    actionQueueOptions?: ConstructorParameters<typeof MatchActionQueue>[2],
  ) {
    this.service = service;
    this.actionQueue = new MatchActionQueue({
      appendAcceptedAction: (record) => this.getService().appendAcceptedAction(record),
      appendMatchSnapshot: (snapshot) => this.getService().appendMatchSnapshot(snapshot),
    }, logger, actionQueueOptions);
  }

  private getService(): MatchPersistence {
    return (this.service ??= new MatchService(
      new MatchRepository(),
      this.logger,
      undefined,
      this.snapshots,
    ).useRewards(productionRewards()));
  }

  startRetries(): void {
    this.sweepTimer = setInterval(() => {
      if (!this.closing) void this.sweepAbandonedRooms();
    }, 30_000);
    this.sweepTimer.unref();
    this.timer = setInterval(() => {
      if (this.closing || this.retryRun) return;
      this.retryRun = this.retryPending().finally(() => {
        this.retryRun = undefined;
      });
    }, 5000);
    this.timer.unref();
  }

  async close(): Promise<void> {
    this.closing = true;
    for (const id of this.recoveryGrace.keys()) this.clearRecoveryGrace(id);
    if (this.timer) clearInterval(this.timer);
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    if (!(await drainRoomCommands())) this.logger.error({ event: "match:command_drain_timeout" }, "Pending commands timed out at shutdown");
    await this.drainActions();
    if (Array.from(this.projections.values()).some((p) => this.hasPending(p) || p.resultBlocked))
      this.logger.error(
        { event: "match:pending_at_shutdown" },
        "Match projections still pending at shutdown",
      );
  }

  async createRoom(
    options: CreateGameOptions = {},
    id: string = randomUUID(),
    createdById: string | null = null,
  ): Promise<GameRoom> {
    if (validateMatchType(options.matchType, options.roomMode) === "RATED" && !createdById)
      throw new MatchTypeError("RATED_MATCH_REQUIRES_AUTHENTICATION", "Rated matches require authenticated players");
    if (getGameRoom(id)) throw new Error("Room already exists");
    // Keep the staged room invisible to discovery, joins and cleanup until binding succeeds.
    const room = createGameRoomWithId(id, {
      ...options,
      seed: options.seed ?? this.roomSeed?.(),
      publish: false,
    });
    if (room.roomMode === "normal") {
      try {
        const match = await this.getService().createWaitingMatch({
          roomId: room.id,
          isRated: room.matchType === "RATED",
          gameMode: room.gameMode,
          seed: room.seed,
          createdById,
          initialConfig: { formatVersion: 1, rngAlgorithm: "lcg32-numerical-recipes-v1",
            lobbyName: room.lobbyName,
            gameMode: room.gameMode, hostSeat: room.hostSeat, hostOccupied: !!options.hostConnId,
            arenaId: room.state.arenaId },
        });
        room.matchId = match.id;
        room.streamId = match.id;
      } catch (error) {
        this.logger.error(
          { event: "match:create_failed", roomId: room.id },
          "Persistent room creation failed",
        );
        throw new MatchCreationError(error);
      }
    }
    publishGameRoom(room);
    if (room.matchId) {
      this.projection(room);
      this.metrics.matchTransition(room, "created");
      this.logger.info(
        { event: "match:created", roomId: room.id, matchId: room.matchId, matchType: room.matchType },
        "Match linked to room",
      );
    }
    return room;
  }

  /** Stable staged runtime makes ambiguous DB failures safe to retry by roomId. */
  async createMatchedRoom(attempt: PairAttempt): Promise<{ roomId: string; matchId: string }> {
    const published = getGameRoom(attempt.roomId);
    if (published?.matchId) return { roomId: published.id, matchId: published.matchId };
    let room = this.stagedPairs.get(attempt.roomId);
    if (!room) {
      const matchType = attempt.players.P1.matchType ?? "RATED";
      room = createGameRoomWithId(attempt.roomId, { publish: false, matchType,
        lobbyName: matchType === "RATED" ? "Rated Match" : "Casual Match",
        gameMode: attempt.players.P1.gameMode, hostSeat: "P1" });
      room.reservedUserIds = { P1: attempt.players.P1.identity.userId, P2: attempt.players.P2.identity.userId };
      room.origin = "MATCHMAKING";
      room.seatIdentities = { P1: attempt.players.P1.identity, P2: attempt.players.P2.identity };
      this.stagedPairs.set(attempt.roomId, room);
    }
    const service = this.getService();
    const input = {
      roomId: room.id, isRated: room.matchType === "RATED", gameMode: room.gameMode, seed: room.seed,
      createdById: attempt.players.P1.identity.userId,
      initialConfig: { formatVersion: 1 as const, rngAlgorithm: "lcg32-numerical-recipes-v1" as const, gameMode: room.gameMode,
        origin: "MATCHMAKING" as const,
        lobbyName: room.lobbyName,
        hostSeat: room.hostSeat, hostOccupied: false, arenaId: room.state.arenaId },
      participants: (["P1", "P2"] as const).map(seat => ({ seat,
        userId: attempt.players[seat].identity.userId,
        displayNameSnapshot: Array.from(identityDisplayName(attempt.players[seat].identity)).slice(0, 100).join(""),
        figureFrame: attempt.players[seat].identity.figureFrame ?? null })),
    };
    let match: { id: string };
    try { match = await service.createWaitingMatch(input); }
    catch (error) {
      // A SELECT alone cannot rule out a late commit after a transport timeout.
      // Require a known statement/transaction rollback AND a successful absent-row
      // lookup. All other failures retain the pair and retry the same unique roomId.
      const rolledBack = error instanceof PairCreationRolledBack ||
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2000", "P2002", "P2003", "P2011", "P2012", "P2025", "P2034"].includes(error.code);
      // A later rollback says nothing about an earlier transport timeout. Once
      // any try has an unknown outcome, only success on this roomId resolves it.
      if (!rolledBack) this.uncertainPairs.add(room.id);
      if (rolledBack && !this.uncertainPairs.has(room.id) && service.findMatchByRoomId && await service.findMatchByRoomId(room.id) === null) {
        this.stagedPairs.delete(room.id);
        throw new PairCreationRolledBack();
      }
      if (error instanceof PairCreationRolledBack)
        throw new Error("Match creation outcome requires the same-pair retry");
      throw error;
    }
    room.matchId = match.id;
    room.streamId = match.id;
    // No fallible async initialization follows the durable transaction.
    publishGameRoom(room);
    this.projection(room);
    this.metrics.matchTransition(room, "created");
    this.logger.info({ event: "match:created", roomId: room.id, matchId: match.id }, "Matched room created");
    this.stagedPairs.delete(attempt.roomId);
    this.uncertainPairs.delete(attempt.roomId);
    return { roomId: room.id, matchId: match.id };
  }

  /**
   * A Casual match against the server bot. The bot takes the other seat at once; the player's
   * seat is reserved for them, and the match starts by itself when they sit down.
   */
  async createBotRoom(input: {
    identity: ConnectionIdentity;
    difficulty: BotDifficulty;
    gameMode: GameModeId;
    playerSeat: PlayerId;
    botFigureSet?: HeroSelection;
  }): Promise<{ roomId: string; matchId: string; seat: PlayerId }> {
    const { identity, difficulty, playerSeat } = input;
    const botSeat: PlayerId = playerSeat === "P1" ? "P2" : "P1";
    const bot = botIdentity(difficulty);
    const room = createGameRoomWithId(randomUUID(), {
      publish: false, matchType: "CASUAL", lobbyName: "Bot Match", gameMode: input.gameMode,
      hostSeat: playerSeat, seed: this.roomSeed?.(),
    });
    room.origin = "MATCHMAKING";
    room.bot = { seat: botSeat, difficulty };
    room.reservedUserIds = { [playerSeat]: identity.userId, [botSeat]: bot.userId } as Record<PlayerId, string>;
    room.seatIdentities = { [playerSeat]: identity, [botSeat]: bot } as Record<PlayerId, ConnectionIdentity>;
    room.seats[botSeat] = BOT_CONNECTION_ID;
    room.state = { ...room.state, seats: { ...room.state.seats, [botSeat]: true } };
    if (input.botFigureSet) room.figureSets[botSeat] = input.botFigureSet;
    const name = (seat: PlayerId) =>
      Array.from(identityDisplayName(room.seatIdentities[seat]!)).slice(0, 100).join("");
    let match: { id: string };
    try {
      match = await this.getService().createWaitingMatch({
        roomId: room.id, isRated: false, gameMode: room.gameMode, seed: room.seed,
        createdById: identity.userId, botDifficulty: difficulty,
        initialConfig: { formatVersion: 1, rngAlgorithm: "lcg32-numerical-recipes-v1", gameMode: room.gameMode,
          origin: "MATCHMAKING", lobbyName: room.lobbyName, hostSeat: room.hostSeat, hostOccupied: false,
          arenaId: room.state.arenaId },
        participants: (["P1", "P2"] as const).map((seat) => ({
          seat, userId: durableUserId(room.seatIdentities[seat]!.userId), displayNameSnapshot: name(seat),
          figureFrame: room.seatIdentities[seat]!.figureFrame ?? null,
        })),
      });
    } catch (error) {
      this.logger.error({ event: "match:create_failed", roomId: room.id }, "Bot match creation failed");
      throw new MatchCreationError(error);
    }
    room.matchId = match.id;
    room.streamId = match.id;
    publishGameRoom(room);
    this.projection(room);
    this.metrics.matchTransition(room, "created");
    this.logger.info({ event: "match:created", roomId: room.id, matchId: match.id, bot: difficulty },
      "Bot match created");
    return { roomId: room.id, matchId: match.id, seat: playerSeat };
  }

  private projection(room: GameRoom): Projection | null {
    if (!room.matchId || room.roomMode === "test") return null;
    let projection = this.projections.get(room.matchId);
    if (!projection) {
      projection = {
        roomId: room.id,
        matchId: room.matchId,
        names: new Map(),
        dirtySeats: new Set(),
        removedSeats: new Set(),
        started: false,
        removed: false,
      };
      this.projections.set(room.matchId, projection);
    }
    return projection;
  }

  /** Attach the existing durable lifecycle; never create/start a replacement Match. */
  attachRestoredRoom(room: GameRoom): void {
    const p = this.projection(room);
    if (!p) throw new Error("Persistent room required");
    p.started = true;
    for (const seat of ["P1", "P2"] as const) {
      const identity = room.seatIdentities[seat];
      if (!identity) throw new Error("Persistent participant required");
      p.names.set(seat, { seat, userId: durableUserId(identity.userId),
        displayNameSnapshot: identityDisplayName(identity), figureFrame: identity.figureFrame ?? null });
    }
  }

  /** A crash may commit the terminal action before committing its result. */
  async finalizeRestoredRoom(room: GameRoom, needsSnapshot: boolean, finishedAt: Date): Promise<void> {
    const p = this.projection(room);
    if (!p || room.state.phase !== "ended") throw new Error("Terminal persistent room required");
    if (p.finished) return;
    if (needsSnapshot) this.actionQueue.enqueueSnapshot(this.snapshots.capture(room), room.id);
    if (!(await this.actionQueue.drain(p.matchId))) throw new Error("Terminal checkpoint unavailable");
    p.finish = extractPersistentMatchResult(room, finishedAt);
    await this.flush(p);
    if (p.resultBlocked) throw new MatchResultError("MATCH_RESULT_INVALID");
    if (p.finish) throw new Error("Recovered finalization storage unavailable");
  }

  async syncParticipant(
    room: GameRoom,
    seat: PlayerId,
    name?: string,
    resumed = false,
  ): Promise<void> {
    await this.refreshRatedLobbies([room]);
    const p = this.projection(room);
    if (!p || p.started) return;
    const identity = room.seatIdentities[seat];
    p.names.set(seat, {
      seat,
      userId: durableUserId(identity?.userId),
      // Existing WS names are unbounded; the durable column is varchar(100).
      displayNameSnapshot: Array.from(
        (identity ? identityDisplayName(identity) : name?.trim()) ||
          (resumed ? p.names.get(seat)?.displayNameSnapshot : undefined) || "Guest",
      )
        .slice(0, 100)
        .join(""),
      figureFrame: identity?.figureFrame ?? null,
    });
    p.dirtySeats.add(seat);
    await this.flush(p);
  }

  async syncVacantSeats(room: GameRoom): Promise<void> {
    await this.refreshRatedLobbies([room]);
    const p = this.projection(room);
    if (!p || p.started) return;
    for (const seat of ["P1", "P2"] as const) {
      if (!room.seats[seat] && !room.reservedUserIds?.[seat] && p.names.has(seat)) {
        p.names.delete(seat);
        p.dirtySeats.delete(seat);
        p.removedSeats.add(seat);
      }
    }
    await this.flush(p);
  }

  async syncGameMode(room: GameRoom): Promise<void> {
    const p = this.projection(room);
    if (!p || p.started) return;
    p.gameMode = room.gameMode;
    await this.flush(p);
  }

  private async prepareStart(room: GameRoom) {
    if (room.roomMode === "normal") {
      if (!hasDistinctPlayerIdentities(room)) return await this.validateStart(room) ?? rejected("AUTH_REQUIRED");
      const projection = this.projection(room);
      if (projection && !projection.started) {
        for (const seat of ["P1", "P2"] as const)
          await this.syncParticipant(room, seat);
        if (projection.dirtySeats.size || projection.removedSeats.size)
          return rejected("MATCH_PERSISTENCE_UNAVAILABLE", "Participants must be synchronized before start");
      }
      const invalid = await this.validateStart(room);
      if (invalid) return invalid;
    }
    return null;
  }

  /** Caller holds the room queue. Publish the final pick only together with gameplay. */
  async completeDraftPick(room: GameRoom, draft: DraftState, player: PlayerId, heroId: string) {
    if (room.interruptionReason) return rejected("MATCH_INTERRUPTED", "Match interrupted");
    const invalid = await this.prepareStart(room);
    if (invalid) return invalid;

    // Stage rules acceptance without exposing a completed draft or journaling a rejected pick.
    const staged = {
      ...room,
      draftState: draft,
      actionLog: [...room.actionLog],
      revision: room.revision + 1,
    };
    rebuildDraftedArmies(staged);
    const armyState = staged.state;
    const previousPhase = room.state.phase;
    const command = applyGameAction(staged, { type: "startGame" }, player);
    if (!command.ok) return command;

    // Preserve the two replay revisions and their setup states. No await separates these writes.
    room.draftState = draft;
    room.state = armyState;
    this.recordDraftAction(room, { type: "draftPickHero", player, heroId });
    room.state = staged.state;
    room.revision = staged.revision;
    room.actionLog.push(staged.actionLog[staged.actionLog.length - 1]);
    if (room.actionLog.length > getMaxLogEvents()) room.actionLog.shift();
    return this.recordCommand(room, { type: "startGame" }, previousPhase, {
      ...command,
      streamId: room.streamId,
    });
  }

  async applyAction(room: GameRoom, action: GameAction, playerId?: PlayerId) {
    if (room.interruptionReason) return rejected("MATCH_INTERRUPTED", "Match interrupted");
    if (action.type === "startGame") {
      const invalid = await this.prepareStart(room);
      if (invalid) return invalid;
    }
    const previousPhase = room.state.phase;
    const command = applyGameAction(room, action, playerId);
    return this.recordCommand(room, action, previousPhase, command);
  }

  private async recordCommand(
    room: GameRoom,
    action: GameAction,
    previousPhase: GameRoom["state"]["phase"],
    command: CommandResult,
  ) {
    if (!command.ok) return command;
    if (command.revision !== undefined) this.recordAcceptedAction(room);
    const p = this.projection(room);
    if (!p) return command;
    if (
      !p.started &&
      ((action.type === "startGame" && previousPhase === "lobby") ||
        (previousPhase === "lobby" && room.state.phase !== "lobby"))
    ) {
      p.started = true;
      room.participantsLocked = true;
      p.start = {
        gameMode: room.gameMode,
        startedAt: new Date(),
        participants: (["P1", "P2"] as const)
          .filter((seat) => !!room.seats[seat])
          .map((seat) => ({
            ...(p.names.get(seat) ?? { seat, userId: null, displayNameSnapshot: seat }),
          })),
      };
      p.gameMode = undefined;
      p.dirtySeats.clear();
      await this.flush(p);
    }
    if (previousPhase !== "ended" && room.state.phase === "ended") {
      try {
        p.finish = extractPersistentMatchResult(room, new Date());
        // Return the accepted command immediately. Result publication follows the
        // complete journal, outside the latency-sensitive room command.
        const completion = this.actionQueue.drain(p.matchId).then(async (complete) => {
          if (!complete && this.actionQueue.failed(p.matchId)) {
            this.logger.error({ event: "match:result_journal_incomplete", matchId: p.matchId }, "Result finalization blocked by incomplete action journal");
            this.releaseUnfinalizableResult(p);
          } else if (!complete) {
            // A drain timeout is not a failure: the writes stay tracked, and flush
            // (here or in retryPending) finalizes once the journal has caught up.
            this.logger.info({ event: "match:result_journal_pending", matchId: p.matchId }, "Result finalization waits for the action journal");
          }
          await enqueueRoomCommand(fateRoomKey(p.roomId), () => this.flush(p));
        }).catch(() => {
          p.resultBlocked = true;
          this.logger.error({ event: "match:result_journal_failed", matchId: p.matchId }, "Result finalization failed; runtime preserved");
        });
        this.completions.set(p.matchId, completion);
        void completion.then(() => {
          if (this.completions.get(p.matchId) === completion) this.completions.delete(p.matchId);
        });
      } catch {
        this.logger.error({ event: "match:result_invalid", errorCode: "MATCH_RESULT_INVALID", roomId: room.id, matchId: p.matchId },
          "Terminal result extraction failed; match released without a result");
        this.releaseUnfinalizableResult(p);
        await this.flush(p);
      }
    }
    // Ordinary gameplay never waits for action persistence or reads historical rows.
    return command;
  }

  recordAcceptedAction(room: GameRoom): void {
    if (!room.matchId || room.roomMode === "test") return;
    const entry = room.actionLog[room.actionLog.length - 1];
    if (!entry) return;
    try {
      const record = toAcceptedActionRecord(room, entry);
      if (record) {
        this.actionQueue.enqueue(record, room.id);
        // Synchronous capture, before yielding to DB work or the next room command.
        // Terminal revisions use this same path, also when interval=0.
        if (this.snapshots.shouldCapture(record.revision, room.state.phase === "ended")) {
          try {
            if (room.revision !== record.revision) throw new Error("MATCH_SNAPSHOT_REVISION_MISMATCH");
            const snapshot = this.snapshots.capture(room);
            this.actionQueue.enqueueSnapshot(snapshot, room.id);
          } catch {
            this.actionQueue.fail(room.matchId, "MATCH_SNAPSHOT_CAPTURE_FAILED", {
              operation: "snapshot_capture", roomId: room.id, revision: record.revision,
              formatVersion: MATCH_SNAPSHOT_FORMAT_VERSION,
            });
          }
        }
      }
    } catch {
      this.actionQueue.fail(room.matchId, "MATCH_ACTION_MAPPING_FAILED", {
        roomId: room.id, revision: entry.revision, actionType: entry.action.type, seat: entry.playerId,
      });
    }
  }

  /** Draft commands have their own rules acceptance flow, outside applyAction. */
  recordDraftAction(room: GameRoom, action: DraftAction): void {
    this.recordSetupAction(room, action);
  }

  recordModeAction(room: GameRoom, player: PlayerId): void {
    this.recordSetupAction(room, { type: "setGameMode", player, gameMode: room.gameMode });
  }

  private recordSetupAction(room: GameRoom, action: DraftAction | LobbyModeAction): void {
    touchGameRoom(room);
    room.revision++;
    room.actionLog.push({ at: Date.now(), playerId: action.player, action, events: [], revision: room.revision,
      replaySetup: captureReplaySetup(room.state, room.gameMode, room.draftState) });
    const max = getMaxLogEvents();
    if (room.actionLog.length > max) room.actionLog.splice(0, room.actionLog.length - max);
    this.recordAcceptedAction(room);
  }

  async drainActions(matchId?: string): Promise<boolean> {
    const complete = await this.actionQueue.drain(matchId);
    const completions = matchId ? [this.completions.get(matchId)] : [...this.completions.values()];
    let timer: NodeJS.Timeout | undefined;
    const finished = await Promise.race([
      Promise.all(completions).then(() => true),
      new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), 5000); }),
    ]);
    if (timer) clearTimeout(timer);
    if (!finished) this.logger.error({ event: "match:finalization_drain_timeout", matchId }, "Finalization drain timed out");
    return complete && finished;
  }

  async cleanup(options: Parameters<typeof cleanupGameRooms>[0] = {}): Promise<string[]> {
    const removedRooms: GameRoom[] = [];
    const removed = cleanupGameRooms({
      ...options,
      activeRoomIds: new Set([...(options?.activeRoomIds ?? []), ...getQueuedFateRoomIds()]),
      onRemoved: (room) => removedRooms.push(room),
    });
    await Promise.all(
      removedRooms.map((room) =>
        enqueueRoomCommand(fateRoomKey(room.id), () => this.roomRemoved(room)),
      ),
    );
    return removed;
  }

  /** Caller holds the room command queue when permanently removing a room. */
  async removeRoom(room: GameRoom): Promise<void> {
    deleteGameRoom(room.id);
    await this.roomRemoved(room);
  }

  /**
   * Grace windows only cover players who lost their connection. This catches what they cannot:
   * both players sitting on open tabs, a matched seat nobody ever took, an empty lobby.
   */
  async sweepAbandonedRooms(now = Date.now()): Promise<void> {
    for (const room of listGameRooms()) {
      if (!abandonment(room, now)) continue;
      await enqueueRoomCommand(fateRoomKey(room.id), async () => {
        if (getGameRoom(room.id) !== room) return;
        const kind = abandonment(room, now);
        if (kind === "idleMatch") await this.interruptRoom(room, "SERVER_MATCH_IDLE");
        else if (kind === "emptyLobby") await this.removeRoom(room);
      }).catch(() => this.logger.error({ event: "match:sweep_failed", roomId: room.id }, "Abandoned room sweep failed"));
    }
  }

  /** Caller holds the room queue. A terminal room nobody occupies has nothing left to show;
   * it closes once its result (or neutral release) is durable. */
  async closeFinishedRoomIfIdle(room: GameRoom): Promise<boolean> {
    if (getGameRoom(room.id) !== room || room.roomMode !== "normal" || room.state.phase !== "ended") return false;
    // The bot never leaves its seat; a finished bot match closes once the player has gone.
    if (playerSeated(room, "P1") || playerSeated(room, "P2") || room.spectators.size) return false;
    const p = room.matchId ? this.projections.get(room.matchId) : undefined;
    if (p && (p.resultBlocked || this.hasPending(p))) return false;
    await this.removeRoom(room);
    this.logger.info({ event: "match:room_closed", roomId: room.id, matchId: room.matchId }, "Finished room closed");
    return true;
  }

  /** A terminal result that can never be written must not hold both players in an
   * active match. Release it through neutral interruption, never a fabricated result. */
  private releaseUnfinalizableResult(p: Projection): void {
    p.finish = undefined;
    p.resultBlocked = false;
    p.interrupt ??= "SERVER_RESULT_UNAVAILABLE";
  }

  private async roomRemoved(room: GameRoom): Promise<void> {
    const p = this.projection(room);
    if (!p) return;
    p.removed = true;
    // Only a failed journal blocks the result; slow writes are finalized by retryPending.
    if (!(await this.actionQueue.drain(p.matchId)) && p.finish && this.actionQueue.failed(p.matchId))
      this.releaseUnfinalizableResult(p);
    // A pending initiative roll is already a started match, despite phase=lobby.
    if (!p.started && room.state.phase === "lobby" && !room.state.pendingRoll)
      p.cancel = new Date();
    await this.flush(p);
    if (p.started && room.state.phase !== "ended" && this.getService().interruptMatch) {
      p.interrupt = "SERVER_ROOM_EXPIRED";
      await this.flush(p);
    }
    if (!this.hasPending(p)) this.projections.delete(p.matchId);
    this.actionQueue.release(p.matchId);
  }

  private hasPending(p: Projection): boolean {
    return !p.resultBlocked && !!(p.dirtySeats.size || p.removedSeats.size || p.gameMode || p.start || p.finish || p.cancel || p.interrupt);
  }

  async retryPending(): Promise<void> {
    await this.drainActions();
    if (this.closing) return;
    await Promise.all(
      Array.from(this.projections.values())
        .filter((p) => this.hasPending(p))
        .map((p) =>
          enqueueRoomCommand(fateRoomKey(p.roomId), async () => {
            await this.flush(p);
            if (p.removed && !this.hasPending(p)) this.projections.delete(p.matchId);
          }),
        ),
    );
  }

  private async flush(p: Projection): Promise<void> {
    if (p.resultBlocked) return;
    let operation = "participant";
    try {
      const service = this.getService();
      for (const seat of p.removedSeats) {
        await service.removeWaitingParticipant(p.matchId, seat);
        p.removedSeats.delete(seat);
      }
      for (const seat of p.dirtySeats) {
        await service.syncParticipant(p.matchId, p.names.get(seat)!);
        p.dirtySeats.delete(seat);
        this.logger.info(
          { event: "match:participant", roomId: p.roomId, matchId: p.matchId, seat },
          "Participant synchronized",
        );
      }
      if (p.gameMode) {
        operation = "game_mode";
        await service.updateWaitingGameMode(p.matchId, p.gameMode);
        p.gameMode = undefined;
      }
      if (p.start) {
        operation = "started";
        await service.markStarted(p.matchId, p.start);
        p.start = undefined;
        this.metrics.matchTransition(p, "started");
        this.logger.info(
          { event: "match:started", roomId: p.roomId, matchId: p.matchId },
          "Match started",
        );
      }
      // Every path to finalization must respect the journal barrier, including
      // lifecycle retries and room removal, not just the terminal callback.
      if (p.finish && this.actionQueue.failed(p.matchId)) this.releaseUnfinalizableResult(p);
      if (p.finish) {
        if (this.actionQueue.hasPending(p.matchId)) return;
        if ((p.nextFinishAttemptAt ?? 0) > Date.now()) return;
        operation = "finished";
        p.finishAttempts = (p.finishAttempts ?? 0) + 1;
        await service.finalizeMatch(p.matchId, p.finish);
        p.finish = undefined;
        p.finished = true;
        this.metrics.matchTransition(p, "finished");
        this.logger.info(
          { event: "match:finished", roomId: p.roomId, matchId: p.matchId },
          "Match finished",
        );
      }
      if (p.cancel) {
        operation = "cancelled";
        await service.markCancelled(p.matchId, p.cancel);
        p.cancel = undefined;
        this.metrics.matchTransition(p, "cancelled");
        this.logger.info(
          { event: "match:cancelled", roomId: p.roomId, matchId: p.matchId },
          "Match cancelled",
        );
      }
      if (p.interrupt && service.interruptMatch) {
        operation = "interrupted";
        await service.interruptMatch(p.matchId, p.interrupt);
        this.logger.info({ event: "match_interrupted", matchId: p.matchId, roomId: p.roomId,
          reason: p.interrupt }, "Match neutrally interrupted");
        p.interrupt = undefined;
        const room = getGameRoom(p.roomId);
        if (room?.matchId === p.matchId && room.interruptionReason) {
          deleteGameRoom(room.id);
          this.clearRecoveryGrace(room.id);
          this.onInterrupted(room);
          p.removed = true;
          this.actionQueue.release(p.matchId);
          this.projections.delete(p.matchId);
        }
        this.metrics.matchTransition(p, "interrupted");
      }
    } catch (error) {
      const domainError = error instanceof MatchResultError;
      const ratingError = error instanceof RatingError || error instanceof Glicko2Error;
      const databaseIntegrityError = error instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2003", "P2025"].includes(error.code);
      const permanent = domainError || databaseIntegrityError ||
        ratingError && error.code !== "RATING_TRANSACTION_CONFLICT";
      const exhausted = operation === "finished" && (p.finishAttempts ?? 0) >= 5;
      if (operation === "finished" && permanent) this.releaseUnfinalizableResult(p);
      else if (permanent) p.resultBlocked = true;
      // An outage ends eventually: keep trying slowly, or the win stays unrecorded and both
      // players stay held in the match until the next restart.
      else if (exhausted) p.nextFinishAttemptAt = Date.now() + SLOW_FINISH_RETRY_MS;
      // Prisma diagnostics can contain values. Log safe identifiers, never tokens/names.
      this.logger.error(
        { event: "match:persistence_failed", operation, roomId: p.roomId, matchId: p.matchId,
          errorCode: domainError || ratingError ? error.code : databaseIntegrityError ? "MATCH_RESULT_INVALID" :
            exhausted ? "MATCH_RESULT_RETRY_EXHAUSTED" : "MATCH_PERSISTENCE_UNAVAILABLE" },
        p.resultBlocked ? "Match persistence failed; runtime preserved, automatic retries stopped" :
          "Match persistence failed; runtime preserved and projection queued for retry",
      );
    }
    // Everyone may have left before the result became durable.
    const room = getGameRoom(p.roomId);
    if (room?.matchId === p.matchId && room.state.phase === "ended") await this.closeFinishedRoomIfIdle(room);
  }
}
