import { projectDeliveryEvents } from "./eventDelivery";
import { LiveSecrets } from "./economy/liveSecrets";
import { productionRewards } from "./services/productionRewards";
import type { MatchmakingService } from "./services/matchmakingService";
import { applicationMetrics, elapsedSeconds, type ApplicationMetrics, type OperationResult } from "./observability/metrics";
import { performance } from "node:perf_hooks";
import type { MatchmakingEvent } from "./matchmaking/types";
import { MatchTypeError, type MatchType } from "./matches/matchType";
// packages/server/src/ws.ts

import type { FastifyInstance } from "fastify";
import { randomInt, randomUUID } from "node:crypto";
import { lobbyReconnectGraceMs, reconnectGraceMs, wsHeartbeatIntervalMs } from "./matches/reconnectPolicy";
import WebSocket, { type RawData } from "ws";
import type {
  Coord,
  GameAction,
  GameEvent,
  DeliveredGameEvent,
  GameModeId,
  GameState,
  HeroSelection,
  MoveMode,
  PlayerId,
  PlayerView,
  PendingRollContext,
  RollKind,
  DraftChoice,
  DraftLockReason,
  DraftOrderStep,
  DraftState,
  HeroDraftMeta,
  StickerId,
} from "rules";
import {
  DRAFT_HERO_POOL,
  getDraftBanLockReason,
  getDraftOrder,
  getDraftOrderIndex,
  roll2D6,
  isGameModeId,
  makePlayerView,
  makeSpectatorView,
  makeTestRoomView,
  projectPendingRollPresentation,
} from "rules";
import { ClientMessageSchema, GameActionSchema } from "./schemas";
import { isAllowedOrigin } from "./origin";
import { isActionAllowedByPlayer } from "./permissions";
import { deleteGameRoom, getGameRoom, touchGameRoom, type GameRoom } from "./store";
import { defaultLobbyName } from "./lobby/metadata";
import type { MatchLifecycle } from "./persistence/matchLifecycle";
import {
  assertSeatIdentity, hasDistinctPlayerIdentities, identityDisplayName,
  MultiplayerIdentityError, type ConnectionIdentity, type ConnectionIdentityService,
} from "./auth/connectionIdentity";
import { logFate } from "./fateLogger";
import { rejected, type CommandResult } from "./commandResult";
import { enqueueRoomCommand, fateRoomKey } from "./roomQueue";
import { enqueueRoomCommand as enqueueRawRoomCommand } from "./roomQueue";
import { AccountConnections } from "./auth/accountConnections";
import type { z } from "zod";
import { applyTestRoomCommand, canCreateTestRoom, getTestRoomCapabilities } from "./testRoom";
import { applyDraftBan, applyDraftPick, applyDraftRoomChoice, startDraftSession } from "./modes/draftSession";
import { BotMemory, decideBattle } from "./bot/policy";
import { decideDraft } from "./bot/lobby";
import { botMayAct, seatToAct } from "./bot/turn";
import { BOT_PROFILES, type BotDifficulty, type BotRandom } from "./bot/types";
import {
  isGameModeLocked,
  rebuildDraftedArmies,
  rebuildLobbyArmiesForMode,
  setRoomGameMode,
} from "./modes/roomModes";

let serverLogger: FastifyInstance["log"] | null = null;
import {
  CHAT_MAX_LENGTH, CHAT_REPORT_COMMENT_MAX, ChatRateLimiter, RoomChatLog, canReceive, chatAccess, chatTextLength,
  loadBlockedPairs, noChatBlocks, normalizeChatText, toChatDto,
  type ChatAccess, type ChatBlockLookup, type ChatChannel, type ChatMessageDto,
  type ChatParticipant, type ChatRejectionCode, type ChatReportReasonId, type QuickPhraseId,
} from "./chat/roomChat";
import { freeStickersOnly, type StickerOwnership } from "./chat/stickerOwnership";
import { CHAT_REPORT_CONTEXT, noChatModeration, type ChatModeration } from "./services/chatModerationService";
import { createPongRoom, getPongRoom } from "./pong/rooms";
import { logPong } from "./pong/logger";

export type PlayerRole = PlayerId | "spectator";

type RoomMeta = {
  lobbyName: string;
  origin: "MANUAL" | "MATCHMAKING";
  ratedCompatibility: GameRoom["ratedCompatibility"];
  /** The server bot's seat and difficulty; null when two players sit. */
  bot: { seat: PlayerId; difficulty: BotDifficulty } | null;
  gameModeLocked?: boolean;
  matchType: MatchType;
  roomMode: "normal" | "test";
  gameMode: GameModeId;
  draftState: DraftState | null;
  draftPool: HeroDraftMeta[];
  /** Every ban and pick with its player; the web client renders it without the rules runtime. */
  draftOrder: DraftOrderStep[];
  draftOrderIndex: number;
  /** For the current ban step, why each pool hero cannot be banned (null when it can). */
  draftBanLocks: Record<string, DraftLockReason | null>;
  revision: number;
  diceQueue: number[];
  debugLog: Array<{
    revision: number;
    type: string;
    at: number;
    diceConsumed?: number[];
  }>;
  ready: { P1: boolean; P2: boolean };
  players: { P1: boolean; P2: boolean };
  /** Milliseconds left to reconnect for a seat that lost its connection, otherwise null. */
  disconnectedSeats: { P1: number | null; P2: number | null };
  /** Leaving now, or not returning in time, counts as a loss. */
  forfeitOnLeave: boolean;
  playerNames: { P1: string | null; P2: string | null };
  playerAvatars: { P1: string | null; P2: string | null };
  /** The frame each seat's figures wear; null wears none. */
  playerFrames: { P1: string | null; P2: string | null };
  /** The wax seal each seated player stamps when ready; null stamps the default. */
  playerSeals: { P1: string | null; P2: string | null };
  /** Each seated player's dice, title and profile picture; null for the defaults. */
  playerDice: { P1: string | null; P2: string | null };
  playerTitles: { P1: string | null; P2: string | null };
  playerBackdrops: { P1: string | null; P2: string | null };
  /** Each seated account's username, so a name can open the player's card; null for guests. */
  playerUsernames: { P1: string | null; P2: string | null };
  spectators: number;
  phase: GameState["phase"];
  pendingRoll: {
    id: string;
    kind: RollKind;
    player: PlayerId;
    presentation?: PendingRollContext;
  } | null;
  initiative: {
    P1: number | null;
    P2: number | null;
    winner: PlayerId | null;
  };
  placementFirstPlayer: PlayerId | null;
};

export type RoomStateMessage = {
  type: "roomState";
  roomId: string;
  streamId: string;
  you: {
    role: PlayerRole;
    seat?: PlayerId;
    isHost: boolean;
    canControlTestRoom: boolean;
  };
  view: PlayerView;
  meta: RoomMeta;
};

type JoinAckMessage = {
  type: "joinAck";
  matchType?: MatchType;
  roomMode?: "normal" | "test";
  roomId: string;
  role: PlayerRole;
  seat?: PlayerId;
  isHost: boolean;
  resumeToken?: string;
};

type JoinRejectedMessage = {
  type: "joinRejected";
  reason: "room_not_found" | "role_taken" | "room_exists" | "test_room_disabled" | "match_interrupted" | "match_finished";
  message: string;
};

type ActionResultMessage = {
  type: "actionResult";
  code?: string;
  ok: boolean;
  events: DeliveredGameEvent[];
  error?: string;
  streamId?: string;
  revision?: number;
};

type MoveOptionsMessage = {
  type: "moveOptions";
  unitId: string;
  roll: number | null;
  legalTo: Coord[];
  mode?: MoveMode;
  modes?: MoveMode[];
};

type ErrorMessage = {
  type: "error";
  message: string;
  code?: string;
};

type LeftRoomMessage = {
  type: "leftRoom";
  roomId: string | null;
};

type TestRoomSnapshotMessage = {
  type: "testRoomSnapshot";
  snapshot: unknown;
};

/** The room's chat as this connection may read it; replaces what the client holds. */
type ChatHistoryMessage = {
  type: "chatHistory";
  roomId: string;
  access: ChatAccess;
  messages: ChatMessageDto[];
};

type ChatMessageMessage = {
  type: "chatMessage";
  roomId: string;
  message: ChatMessageDto;
};

type ChatRejectedMessage = {
  type: "chatRejected";
  code: ChatRejectionCode;
  retryAfterMs?: number;
  /** With CHAT_MUTED: when the restriction ends. */
  until?: string;
};

export type ServerMessage =
  | MatchmakingEvent
  | { type: "matchmakingSubscribed"; requestId: string }
  | RoomStateMessage
  | JoinAckMessage
  | JoinRejectedMessage
  | ActionResultMessage
  | MoveOptionsMessage
  | ErrorMessage
  | LeftRoomMessage
  | TestRoomSnapshotMessage
  | ChatHistoryMessage
  | ChatMessageMessage
  | ChatRejectedMessage
  /** The report was stored (or this player had already reported that message). */
  | { type: "chatReported"; roomId: string; messageId: string }
  /** The author of that message is now blocked; a fresh chatHistory follows. */
  | { type: "chatBlocked"; roomId: string; messageId: string }
  | { type: "heartbeatAck" };

interface ConnectionMeta {
  connectionId?: string;
  channel: "fate" | "pong";
  roomId: string;
  role: PlayerRole;
  seat: PlayerId | null;
  connId: string;
  resumeToken: string;
  name?: string;
  authIdentity?: ConnectionIdentity | null;
}

const roomSockets = new Map<string, Set<WebSocket>>();
const socketMeta = new Map<WebSocket, ConnectionMeta>();
const socketRateState = new Map<WebSocket, { windowStartMs: number; messageCount: number }>();
const commandObservations = new WeakMap<WebSocket, { result: OperationResult; errorCode?: string }>();
const infrastructureErrorCodes = new Set(["INTERNAL_SERVER_ERROR", "MATCH_PERSISTENCE_UNAVAILABLE", "DATABASE_UNAVAILABLE", "REPLAY_STORAGE_UNAVAILABLE"]);
const commandNames = new Set<string>([
  ...ClientMessageSchema.options.map(option => option.shape.type.value),
  ...GameActionSchema.innerType().options.map(option => option.shape.type.value),
]);

interface SeatGraceRecord {
  roomId: string;
  seat: PlayerId;
  connId: string;
  resumeToken: string;
  timer: NodeJS.Timeout;
  expiresAt: number;
}

const graceByToken = new Map<string, SeatGraceRecord>();
const graceBySeat = new Map<string, SeatGraceRecord>();

const configuredWsPayloadBytes = Number(process.env.WS_MAX_PAYLOAD_BYTES ?? 64 * 1024);
/** Also the transport maxPayload: without it ws buffers frames up to 100 MiB before this handler. */
export const MAX_WS_PAYLOAD_BYTES =
  Number.isSafeInteger(configuredWsPayloadBytes) && configuredWsPayloadBytes > 0
    ? configuredWsPayloadBytes
    : 64 * 1024;
const WS_RATE_LIMIT_WINDOW_MS = Number(process.env.WS_RATE_LIMIT_WINDOW_MS ?? 1000);
const WS_RATE_LIMIT_MAX_MESSAGES = Number(process.env.WS_RATE_LIMIT_MAX_MESSAGES ?? 60);
type ClientMessage = z.infer<typeof ClientMessageSchema>;

type SwitchRoleTransition =
  | {
      ok: true;
      nextRoom: GameRoom;
      nextMeta: ConnectionMeta;
      previousResumeToken: string;
    }
  | {
      ok: false;
      code: string;
      message: string;
    };

function sendMessage(socket: WebSocket, message: ServerMessage) {
  const observation = commandObservations.get(socket);
  if (observation && (message.type === "error" || message.type === "joinRejected" || message.type === "actionResult" && !message.ok)) {
    observation.errorCode = "code" in message ? message.code : undefined;
    observation.result = infrastructureErrorCodes.has(observation.errorCode ?? "") ? "error" : "rejected";
  }
  if (socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify(message));
}

function sendStructuredError(socket: WebSocket, code: string, message: string) {
  sendMessage(socket, {
    type: "error",
    code,
    message,
  });
}

function rawDataToString(data: RawData): string {
  if (typeof data === "string") return data;
  if (Buffer.isBuffer(data)) return data.toString();
  if (Array.isArray(data)) return Buffer.concat(data).toString();
  return Buffer.from(data).toString();
}

function computePayloadBytes(data: RawData): number {
  if (typeof data === "string") return Buffer.byteLength(data);
  if (Buffer.isBuffer(data)) return data.byteLength;
  if (Array.isArray(data)) {
    return data.reduce((acc, chunk) => acc + chunk.byteLength, 0);
  }
  return Buffer.from(data).byteLength;
}

function consumeSocketRateBudget(socket: WebSocket): boolean {
  const now = Date.now();
  const current = socketRateState.get(socket);
  if (!current || now - current.windowStartMs >= WS_RATE_LIMIT_WINDOW_MS) {
    socketRateState.set(socket, { windowStartMs: now, messageCount: 1 });
    return true;
  }

  if (current.messageCount >= WS_RATE_LIMIT_MAX_MESSAGES) {
    return false;
  }

  current.messageCount += 1;
  socketRateState.set(socket, current);
  return true;
}

function queueKey(channel: "fate" | "pong", roomId: string): string {
  return `${channel}:${roomId}`;
}

function seatGraceKey(roomId: string, seat: PlayerId): string {
  return `${roomId}:${seat}`;
}

function viewForRole(state: GameState, role: PlayerRole): PlayerView {
  if (role === "spectator") {
    return makeSpectatorView(state);
  }
  return makePlayerView(state, role);
}

function addSocketToRoom(roomId: string, socket: WebSocket) {
  let sockets = roomSockets.get(roomId);
  if (!sockets) {
    sockets = new Set<WebSocket>();
    roomSockets.set(roomId, sockets);
  }
  sockets.add(socket);
}

function removeSocketFromRoom(roomId: string, socket: WebSocket) {
  const sockets = roomSockets.get(roomId);
  if (!sockets) return;
  sockets.delete(socket);
  if (sockets.size === 0) {
    roomSockets.delete(roomId);
  }
}

function canAssignSeat(
  room: GameRoom,
  seat: PlayerId,
  connId: string,
  resumeToken: string,
): boolean {
  const currentConnId = room.seats[seat];
  if (!currentConnId) return true;
  if (currentConnId === connId) return true;
  return room.seatTokens[seat] === resumeToken;
}

function assignSeat(room: GameRoom, seat: PlayerId, connId: string, resumeToken: string): boolean {
  if (!canAssignSeat(room, seat, connId, resumeToken)) return false;
  const wasSameOccupant = room.seatTokens[seat] === resumeToken && room.seats[seat] !== null;

  room.seats[seat] = connId;
  room.seatTokens[seat] = resumeToken;
  room.state = {
    ...room.state,
    seats: { ...room.state.seats, [seat]: true },
    playersReady: {
      ...room.state.playersReady,
      [seat]: wasSameOccupant || room.participantsLocked ? room.state.playersReady[seat] : false,
    },
  };
  if (room.hostSeat === seat) {
    room.hostConnId = connId;
  }
  return true;
}

function applyFigureSetToRoom(room: GameRoom, seat: PlayerId, figureSet?: HeroSelection) {
  if (!figureSet) return;
  room.figureSets[seat] = figureSet;
  if (room.state.phase !== "lobby" || room.draftState) return;
  if (room.gameMode !== "standard") return;
  rebuildLobbyArmiesForMode(room);
}

function vacateSeat(room: GameRoom, seat: PlayerId, connId: string) {
  if (room.seats[seat] !== connId) return;
  room.seats[seat] = null;
  if (!room.participantsLocked && !room.reservedUserIds) {
    room.seatTokens[seat] = null;
    room.seatIdentities[seat] = null;
  }
  room.state = {
    ...room.state,
    seats: { ...room.state.seats, [seat]: false },
    playersReady: { ...room.state.playersReady, [seat]: false },
  };
}

function cloneRoomForSeatMutation(room: GameRoom): GameRoom {
  return {
    ...room,
    state: {
      ...room.state,
      seats: { ...room.state.seats },
      playersReady: { ...room.state.playersReady },
    },
    seats: { ...room.seats },
    seatTokens: { ...room.seatTokens },
    seatIdentities: { ...room.seatIdentities },
    spectators: new Set(room.spectators),
  };
}

function applySeatMutationSnapshot(room: GameRoom, nextRoom: GameRoom) {
  room.state = nextRoom.state;
  room.seats = nextRoom.seats;
  room.seatTokens = nextRoom.seatTokens;
  room.seatIdentities = nextRoom.seatIdentities;
  room.spectators = nextRoom.spectators;
  room.hostConnId = nextRoom.hostConnId;
  room.hostSeat = nextRoom.hostSeat;
}

function buildSwitchRoleTransition(
  room: GameRoom,
  current: ConnectionMeta,
  requestedRole: PlayerRole,
): SwitchRoleTransition {
  if (current.role === requestedRole) {
    return {
      ok: false,
      code: "ALREADY_IN_ROLE",
      message: "Already in requested role",
    };
  }

  const targetSeat =
    requestedRole === "P1" || requestedRole === "P2" ? (requestedRole as PlayerId) : null;

  if (room.roomMode === "normal") {
    if (room.participantsLocked || room.draftState)
      return { ok: false, code: "MATCH_IDENTITY_LOCKED", message: "Player roles are locked after start" };
    try {
      if (targetSeat) assertSeatIdentity(room, targetSeat, current.authIdentity, current.resumeToken);
    } catch (error) {
      if (error instanceof MultiplayerIdentityError)
        return { ok: false, code: error.code, message: error.message };
      throw error;
    }
  }

  if (targetSeat && !canAssignSeat(room, targetSeat, current.connId, current.resumeToken)) {
    return {
      ok: false,
      code: "role_taken",
      message: "Requested role is already taken",
    };
  }

  const nextRoom = cloneRoomForSeatMutation(room);
  const previousSeat = current.seat;
  const previousResumeToken = current.resumeToken;
  const nextResumeToken = randomUUID();

  if (previousSeat && previousSeat !== targetSeat) {
    vacateSeat(nextRoom, previousSeat, current.connId);
  }

  if (targetSeat) {
    const keepReadyForSeat =
      room.seats[targetSeat] === current.connId &&
      room.seatTokens[targetSeat] === previousResumeToken;
    nextRoom.seats[targetSeat] = current.connId;
    nextRoom.seatTokens[targetSeat] = nextResumeToken;
    nextRoom.seatIdentities[targetSeat] = current.authIdentity ?? null;
    nextRoom.state = {
      ...nextRoom.state,
      seats: { ...nextRoom.state.seats, [targetSeat]: true },
      playersReady: {
        ...nextRoom.state.playersReady,
        [targetSeat]: keepReadyForSeat ? room.state.playersReady[targetSeat] : false,
      },
    };
    if (nextRoom.hostSeat === targetSeat) {
      nextRoom.hostConnId = current.connId;
    }
    nextRoom.spectators.delete(current.connId);
  } else {
    nextRoom.spectators.add(current.connId);
  }

  updateHost(nextRoom);

  return {
    ok: true,
    nextRoom,
    nextMeta: {
      ...current,
      role: targetSeat ?? "spectator",
      seat: targetSeat,
      resumeToken: nextResumeToken,
    },
    previousResumeToken,
  };
}

function updateHost(room: GameRoom) {
  if (room.reservedUserIds) {
    room.hostConnId = room.seats[room.hostSeat];
    return;
  }
  const hostConnId = room.hostConnId;
  if (!hostConnId) return;
  const stillConnected =
    room.seats.P1 === hostConnId || room.seats.P2 === hostConnId || room.spectators.has(hostConnId);
  if (stillConnected) return;

  if (room.seats.P1) {
    room.hostConnId = room.seats.P1;
    room.hostSeat = "P1";
  } else if (room.seats.P2) {
    room.hostConnId = room.seats.P2;
    room.hostSeat = "P2";
  } else {
    const nextSpectator = room.spectators.values().next().value as string | undefined;
    room.hostConnId = nextSpectator ?? null;
  }

  room.state = {
    ...room.state,
    hostPlayerId: room.hostSeat,
  };
  if (room.roomMode === "test") {
    room.testControllerConnId = room.hostConnId;
  }
}

function clearSeatGraceByToken(resumeToken: string) {
  const record = graceByToken.get(resumeToken);
  if (!record) return;
  clearTimeout(record.timer);
  graceByToken.delete(resumeToken);
  graceBySeat.delete(seatGraceKey(record.roomId, record.seat));
}

function clearSeatGrace(roomId: string, seat: PlayerId) {
  const key = seatGraceKey(roomId, seat);
  const record = graceBySeat.get(key);
  if (!record) return;
  clearTimeout(record.timer);
  graceBySeat.delete(key);
  graceByToken.delete(record.resumeToken);
}

/** A battle or draft in progress is worth waiting for; a lobby or finished room is not. */
function seatGraceMs(room: GameRoom): number {
  const inProgress = room.state.phase !== "ended" &&
    (room.participantsLocked || room.state.phase !== "lobby" || !!room.draftState);
  return inProgress ? reconnectGraceMs() : lobbyReconnectGraceMs();
}

function seatGraceRemainingMs(room: GameRoom, seat: PlayerId): number | null {
  if (room.state.phase === "ended") return null;
  const expiresAt = graceBySeat.get(seatGraceKey(room.id, seat))?.expiresAt
    ?? room.recoveryGraceExpiresAt?.[seat];
  return expiresAt === undefined ? null : Math.max(0, expiresAt - Date.now());
}

/**
 * Only a started Rated match, or one against the bot: another Casual match ends without a result,
 * and a lobby has nothing to lose. The bot is always there to win.
 */
function forfeitsOnLeave(room: GameRoom): boolean {
  return (room.matchType === "RATED" || !!room.bot) && !!room.matchId && room.participantsLocked &&
    room.state.phase !== "ended" && !room.interruptionReason;
}

async function forfeitSeat(lifecycle: MatchLifecycle, room: GameRoom, seat: PlayerId, reason: "surrender" | "disconnect") {
  return (await applyAndBroadcast(lifecycle, room, { type: "forfeitMatch", player: seat, reason }, seat)).ok;
}

/**
 * Caller holds the room queue. Someone has to be there to win: with both players gone the
 * order of two timers would pick the winner, so that stays a neutral interruption.
 */
async function expireSeatWindow(lifecycle: MatchLifecycle, room: GameRoom, seat: PlayerId): Promise<boolean> {
  delete room.recoveryGraceExpiresAt?.[seat];
  const opponent: PlayerId = seat === "P1" ? "P2" : "P1";
  const opponentHere = !!room.seats[opponent] && seatGraceRemainingMs(room, opponent) === null;
  if (forfeitsOnLeave(room) && opponentHere && await forfeitSeat(lifecycle, room, seat, "disconnect")) return true;
  await lifecycle.interruptRoom(room, "SERVER_RECONNECT_GRACE_EXPIRED");
  return false;
}

function scheduleSeatGrace(room: GameRoom, meta: ConnectionMeta, lifecycle?: MatchLifecycle) {
  if (!meta.seat || meta.channel !== "fate") return;
  const roomId = room.id;
  const seat = meta.seat;
  const connId = meta.connId;
  const resumeToken = meta.resumeToken;
  clearSeatGraceByToken(resumeToken);

  const graceMs = seatGraceMs(room);
  const expiresAt = Date.now() + graceMs;
  const timer = setTimeout(() => {
    void enqueueRoomCommand(fateRoomKey(roomId), async () => {
      // Reconnect may have cleared/replaced the timer while this command waited.
      if (graceByToken.get(resumeToken)?.timer !== timer) return;
      graceByToken.delete(resumeToken);
      graceBySeat.delete(seatGraceKey(roomId, seat));
      const current = getGameRoom(roomId);
      if (!current) return;

      const stillReserved =
        current.seats[seat] === connId && current.seatTokens[seat] === resumeToken;
      if (!stillReserved) return;

      // The match started while this seat was away on the shorter lobby window.
      if (graceMs < seatGraceMs(current)) {
        scheduleSeatGrace(current, meta, lifecycle);
        broadcastRoomState(current);
        return;
      }

      if (lifecycle && current.matchId && current.participantsLocked && current.state.phase !== "ended" &&
        !await expireSeatWindow(lifecycle, current, seat)) return;

      vacateSeat(current, seat, connId);
      await lifecycle?.syncVacantSeats(current);
      updateHost(current);
      if (await lifecycle?.closeFinishedRoomIfIdle(current)) return;
      broadcastRoomState(current);
      logFate(serverLogger!, {
        tag: "fate:seat:grace_expired",
        roomId,
        seat,
      });
    }).catch((err) => {
      logFate(serverLogger!, {
        tag: "fate:error",
        roomId,
        code: "grace_expiry_failed",
        message: String(err),
      });
    });
  }, graceMs);
  timer.unref?.();

  const record: SeatGraceRecord = {
    roomId,
    seat,
    connId,
    resumeToken,
    expiresAt,
    timer,
  };

  graceByToken.set(resumeToken, record);
  graceBySeat.set(seatGraceKey(roomId, seat), record);
}

function clearAllSeatGraceTimers() {
  for (const record of graceByToken.values()) {
    clearTimeout(record.timer);
  }
  graceByToken.clear();
  graceBySeat.clear();
}

function resetWsStateForTests() {
  clearAllSeatGraceTimers();
  clearBotTimers();
  chatLimiter = new ChatRateLimiter();
  chatLog = new RoomChatLog();
  liveSecrets = new LiveSecrets(async () => undefined);
  roomSockets.clear();
  socketMeta.clear();
  socketRateState.clear();
}

export const wsTestHooks = {
  getRoomConnectionIdentities: (roomId: string) => Array.from(socketMeta.values())
    .filter((meta) => meta.roomId === roomId).map((meta) => meta.authIdentity ?? null),
  canAssignSeat,
  assignSeat,
  clearSeatGraceByToken,
  clearSeatGrace,
  scheduleSeatGrace,
  buildSwitchRoleTransition,
  applySeatMutationSnapshot,
  consumeSocketRateBudget,
  resetWsStateForTests,
  hasSeatGraceToken: (resumeToken: string) => graceByToken.has(resumeToken),
  seatGraceMs,
  getActiveFateRoomIds: () => getActiveFateRoomIds(),
};

export function getActiveFateRoomIds(): Set<string> {
  const active = new Set<string>();
  for (const [roomId, sockets] of roomSockets) {
    if (sockets.size > 0) active.add(roomId);
  }
  return active;
}

function buildRoomMeta(
  room: GameRoom,
  canControlTestRoom = false,
  viewerRole: PlayerRole = "spectator",
): RoomMeta {
  const ready = room.state.playersReady ?? { P1: false, P2: false };
  const initiative = room.state.initiative ?? {
    P1: null,
    P2: null,
    winner: null,
  };
  return {
    roomMode: room.roomMode,
    lobbyName: room.lobbyName,
    origin: room.origin,
    ratedCompatibility: room.ratedCompatibility,
    bot: room.bot ? { ...room.bot } : null,
    matchType: room.matchType,
    gameMode: room.gameMode,
    gameModeLocked: isGameModeLocked(room),
    draftState: room.draftState,
    draftPool: room.gameMode === "draft" ? DRAFT_HERO_POOL : [],
    draftOrder: room.draftState ? getDraftOrder(room.draftState) : [],
    draftOrderIndex: room.draftState ? getDraftOrderIndex(room.draftState) : -1,
    draftBanLocks:
      room.draftState?.phase === "ban"
        ? Object.fromEntries(
            DRAFT_HERO_POOL.map((hero) => [hero.heroId, getDraftBanLockReason(room.draftState!, hero.heroId)]),
          )
        : {},
    revision: room.revision,
    diceQueue: canControlTestRoom && room.testDiceRng ? room.testDiceRng.getQueue() : [],
    debugLog: canControlTestRoom
      ? room.actionLog.slice(-25).map((entry) => ({
          revision: entry.revision,
          type: entry.action.type,
          at: entry.at,
          diceConsumed: entry.debugDiceConsumed,
        }))
      : [],
    ready: {
      P1: ready.P1 ?? false,
      P2: ready.P2 ?? false,
    },
    players: { P1: !!room.seats.P1, P2: !!room.seats.P2 },
    forfeitOnLeave: forfeitsOnLeave(room),
    disconnectedSeats: {
      P1: seatGraceRemainingMs(room, "P1"),
      P2: seatGraceRemainingMs(room, "P2"),
    },
    playerNames: {
      P1:
        (room.seatIdentities.P1 ? identityDisplayName(room.seatIdentities.P1) : null) ??
        Array.from(socketMeta.values()).find((meta) => meta.connId === room.seats.P1)?.name ?? null,
      P2:
        (room.seatIdentities.P2 ? identityDisplayName(room.seatIdentities.P2) : null) ??
        Array.from(socketMeta.values()).find((meta) => meta.connId === room.seats.P2)?.name ?? null,
    },
    playerAvatars: {
      P1: room.seatIdentities.P1?.avatarUrl ?? null,
      P2: room.seatIdentities.P2?.avatarUrl ?? null,
    },
    playerFrames: {
      P1: room.seatIdentities.P1?.figureFrame ?? null,
      P2: room.seatIdentities.P2?.figureFrame ?? null,
    },
    playerSeals: {
      P1: room.seatIdentities.P1?.seal ?? null,
      P2: room.seatIdentities.P2?.seal ?? null,
    },
    playerDice: {
      P1: room.seatIdentities.P1?.dice ?? null,
      P2: room.seatIdentities.P2?.dice ?? null,
    },
    playerTitles: {
      P1: room.seatIdentities.P1?.title ?? null,
      P2: room.seatIdentities.P2?.title ?? null,
    },
    playerBackdrops: {
      P1: room.seatIdentities.P1?.backdrop ?? null,
      P2: room.seatIdentities.P2?.backdrop ?? null,
    },
    playerUsernames: {
      P1: room.seatIdentities.P1?.username ?? null,
      P2: room.seatIdentities.P2?.username ?? null,
    },
    spectators: room.spectators.size,
    phase: room.state.phase ?? "lobby",
    pendingRoll: room.state.pendingRoll && viewerRole === room.state.pendingRoll.player
      ? {
          id: room.state.pendingRoll.id,
          kind: room.state.pendingRoll.kind,
          player: room.state.pendingRoll.player,
          presentation: (() => {
            // Opponents use the allowlisted PlayerView.pendingDecision status.
            // Descriptive resolution metadata may contain private choices or progress.
            if (viewerRole !== room.state.pendingRoll!.player) return undefined;
            const projected = projectPendingRollPresentation(
              room.state,
              room.state.pendingRoll?.presentation,
              viewerRole === "P1" || viewerRole === "P2" ? viewerRole : null,
            );
            if (!projected) return undefined;
            const requestedConnectionId = room.seats[room.state.pendingRoll!.player];
            const requestedPlayerLabel =
              (room.seatIdentities[room.state.pendingRoll!.player]
                ? identityDisplayName(room.seatIdentities[room.state.pendingRoll!.player]!) : null) ??
              Array.from(socketMeta.values()).find(
                (entry) => entry.connId === requestedConnectionId,
              )?.name ?? room.state.pendingRoll!.player;
            return { ...projected, requestedPlayerLabel };
          })(),
        }
      : null,
    initiative: {
      P1: initiative.P1 ?? null,
      P2: initiative.P2 ?? null,
      winner: initiative.winner ?? null,
    },
    placementFirstPlayer: room.state.placementFirstPlayer ?? null,
  };
}

function sendRoomState(socket: WebSocket, room: GameRoom) {
  const meta = socketMeta.get(socket);
  if (!meta) return;
  const canControlTestRoom = room.roomMode === "test" && room.testControllerConnId === meta.connId;
  const view = canControlTestRoom
    ? makeTestRoomView(room.state)
    : viewForRole(room.state, meta.role);
  const you = {
    role: meta.role,
    seat: meta.seat ?? undefined,
    isHost: room.hostConnId === meta.connId,
    canControlTestRoom,
  };
  sendMessage(socket, {
    type: "roomState",
    roomId: room.id,
    streamId: room.streamId,
    you,
    view,
    meta: buildRoomMeta(room, canControlTestRoom, meta.role),
  });
}

export function broadcastRoomState(room: GameRoom) {
  if (room.bot) scheduleBot(room);
  const sockets = roomSockets.get(room.id);
  if (!sockets || sockets.size === 0) return;
  for (const socket of sockets) {
    sendRoomState(socket, room);
  }
}

export function broadcastActionResult(payload: {
  gameId: string;
  ok: boolean;
  events: import("./eventDelivery").AuthoritativeDeliveredGameEvent[];
  streamId?: string;
  revision?: number;
  error?: string;
}) {
  const sockets = roomSockets.get(payload.gameId);
  if (!sockets || sockets.size === 0) return;
  const room = getGameRoom(payload.gameId);
  for (const socket of sockets) {
    const meta = socketMeta.get(socket);
    const recipient = meta?.role === "P1" || meta?.role === "P2" ? meta.role : "spectator";
    const filteredEvents = room
      ? projectDeliveryEvents(room.state, payload.events, recipient)
      : [];
    sendMessage(socket, {
      type: "actionResult",
      ok: payload.ok,
      events: filteredEvents,
      error: payload.error,
      streamId: payload.streamId,
      revision: payload.revision,
    });
  }
}

function sendMoveOptionsIfAny(socket: WebSocket, events: GameEvent[]) {
  const moveEvent = events.find((item) => item.type === "moveOptionsGenerated");
  if (!moveEvent || moveEvent.type !== "moveOptionsGenerated") return;
  sendMessage(socket, {
    type: "moveOptions",
    unitId: moveEvent.unitId,
    roll: moveEvent.roll ?? null,
    legalTo: moveEvent.legalTo,
    mode: moveEvent.mode,
    modes: moveEvent.modes,
  });
}

function sendActionRejected(socket: WebSocket, result: CommandResult) {
  const message = result.ok ? undefined : (result.message ?? "Action rejected");
  sendMessage(socket, {
    type: "actionResult",
    ok: false,
    code: result.ok ? undefined : result.code,
    events: [],
    error: message,
  });
}

async function applyRoomAction(
  lifecycle: MatchLifecycle,
  socket: WebSocket,
  room: GameRoom,
  meta: ConnectionMeta,
  action: GameAction,
): Promise<CommandResult> {
  const isTestController = room.roomMode === "test" && room.testControllerConnId === meta.connId;
  if (meta.role === "spectator" || !meta.seat) {
    const result = rejected("NOT_SEATED", "Spectators cannot act");
    sendActionRejected(socket, result);
    return result;
  }
  if (room.seats[meta.seat] !== meta.connId || (room.roomMode === "normal" &&
    room.seatIdentities[meta.seat]?.userId !== meta.authIdentity?.userId)) {
    const result = rejected("FORBIDDEN", "Connection does not own this player seat");
    sendActionRejected(socket, result);
    return result;
  }

  if (room.state.phase === "ended") {
    const result = rejected("GAME_ENDED", "Game is already over.");
    sendActionRejected(socket, result);
    return result;
  }

  if (room.state.pendingRoll && action.type !== "resolvePendingRoll") {
    const result = rejected("PENDING_ROLL_REQUIRED", "Pending roll must be resolved");
    sendActionRejected(socket, result);
    return result;
  }

  if (!isTestController && !isActionAllowedByPlayer(room.state, action, meta.seat)) {
    const result = rejected("FORBIDDEN", "Action not allowed for this player");
    sendActionRejected(socket, result);
    return result;
  }

  const actingPlayer = isTestController
    ? getTestActionPlayer(room.state, action, meta.seat)
    : meta.seat;
  const command = await applyAndBroadcast(lifecycle, room, action, actingPlayer, socket, true);
  if (!command.ok) return command;

  try {
    for (const ev of command.events) {
      const summary: Record<string, unknown> & { tag: string } = {
        tag: "fate:event",
        roomId: room.id,
        matchId: room.matchId,
        userId: meta.authIdentity?.userId,
        connectionId: meta.connectionId,
        eventType: ev.type,
      };
      if (ev.type === "attackResolved") {
        summary.playerId = ev.attackerId;
        summary.unitId = ev.defenderId;
      }
      logFate(serverLogger!, summary);
    }
  } catch (e) {
    logFate(serverLogger!, {
      tag: "fate:error",
      roomId: room.id,
      code: "log_error",
      message: String(e),
      err: e,
    });
  }
  return command;
}

function getTestActionPlayer(state: GameState, action: GameAction, fallback: PlayerId): PlayerId {
  if (action.type === "resolvePendingRoll") {
    return state.pendingRoll?.player ?? fallback;
  }
  if (
    action.type === "placeUnit" ||
    action.type === "move" ||
    action.type === "requestMoveOptions" ||
    action.type === "enterStealth" ||
    action.type === "searchStealth" ||
    action.type === "useAbility" ||
    action.type === "unitStartTurn"
  ) {
    return state.units[action.unitId]?.owner ?? fallback;
  }
  if (action.type === "attack") {
    return state.units[action.attackerId]?.owner ?? fallback;
  }
  return state.currentPlayer ?? fallback;
}

/**
 * Starts a seated, ready lobby: the draft in Draft mode, otherwise the game. Shared by the host's
 * start command and by matched rooms, which start on their own (autoStartMatchedRoom).
 */
async function startFromLobby(
  lifecycle: MatchLifecycle,
  room: GameRoom,
  seat: PlayerId,
  socket?: WebSocket,
): Promise<void> {
  const invalidStart = await lifecycle.validateStart(room);
  if (invalidStart) {
    broadcastRoomState(room);
    if (socket) sendActionRejected(socket, invalidStart);
    return;
  }
  if (room.gameMode === "draft") {
    if (room.roomMode === "normal" && !hasDistinctPlayerIdentities(room)) {
      if (socket)
        sendStructuredError(
          socket,
          room.matchType === "RATED" ? "RATED_MATCH_INVALID_PARTICIPANTS" : "AUTH_REQUIRED",
          "Two distinct authenticated players are required",
        );
      return;
    }
    if (!room.draftState) {
      startDraftSession(room);
      lifecycle.recordDraftAction(room, { type: "draftStarted", player: seat });
      broadcastRoomState(room);
      return;
    }
    if (room.draftState.phase !== "complete") {
      if (socket)
        sendMessage(socket, {
          type: "error",
          message: "Draft must complete before placement",
          code: "draft_phase_mismatch",
        });
      return;
    }
    rebuildDraftedArmies(room);
  } else {
    rebuildLobbyArmiesForMode(room);
  }
  await applyAndBroadcast(lifecycle, room, { type: "startGame" }, seat, socket);
}

/**
 * A room made by matchmaking needs no ready-up: both players already accepted the match. As soon
 * as both have taken their seats, the server readies them and starts the draft or the game. The
 * ready and start commands are journaled exactly as if the players had sent them.
 */
async function autoStartMatchedRoom(lifecycle: MatchLifecycle, room: GameRoom): Promise<void> {
  if (
    room.origin !== "MATCHMAKING" ||
    room.roomMode !== "normal" ||
    room.state.phase !== "lobby" ||
    room.draftState ||
    room.state.pendingRoll ||
    !room.seats.P1 ||
    !room.seats.P2
  )
    return;
  for (const seat of ["P1", "P2"] as const) {
    if (room.state.playersReady[seat]) continue;
    const ready = await applyAndBroadcast(
      lifecycle,
      room,
      { type: "setReady", player: seat, ready: true },
      seat,
    );
    if (!ready.ok) return;
  }
  await startFromLobby(lifecycle, room, room.hostSeat);
}

async function applyAndBroadcast(
  lifecycle: MatchLifecycle,
  room: GameRoom,
  action: GameAction,
  playerId: PlayerId,
  socketForErrors?: WebSocket,
  sendMoveOptions = false,
  draftCompletion?: { state: DraftState; heroId: string },
): Promise<CommandResult> {
  const command = draftCompletion
    ? await lifecycle.completeDraftPick(room, draftCompletion.state, playerId, draftCompletion.heroId)
    : await lifecycle.applyAction(room, action, playerId);
  if (!command.ok) {
    if (action.type === "startGame") broadcastRoomState(room);
    if (socketForErrors) {
      sendActionRejected(socketForErrors, command);
    }
    logFate(serverLogger!, {
      tag: "fate:commandRejected",
      roomId: room.id,
      actionType: action.type,
      code: command.code,
      message: command.message,
      seat: playerId,
    });
    return command;
  }

  broadcastRoomState(room);
  liveSecrets.afterAction(room, command.events, (userId) =>
    chatLog.messages(room).some((message) => message.sender.userId === userId),
  );
  broadcastActionResult({
    gameId: room.id,
    ok: true,
    events: command.events,
    streamId: command.streamId,
    revision: command.revision,
  });
  if (sendMoveOptions && socketForErrors) {
    sendMoveOptionsIfAny(socketForErrors, command.events);
  }
  logFate(serverLogger!, {
    tag: "fate:commandAccepted",
    roomId: room.id,
    actionType: action.type,
    revision: command.revision,
    events: command.events.map((event) => event.type),
    seat: playerId,
  });
  return command;
}

async function detachFromFateRoom(
  lifecycle: MatchLifecycle,
  meta: ConnectionMeta,
  options: { useGrace: boolean; reason: "leave" | "disconnect" | "switch_room" },
) {
  const room = getGameRoom(meta.roomId);
  if (!room) {
    if (meta.seat) {
      clearSeatGraceByToken(meta.resumeToken);
    }
    return;
  }

  if (meta.seat) {
    if (room.seats[meta.seat] !== meta.connId) return;
    if (options.useGrace) {
      scheduleSeatGrace(room, meta, lifecycle);
      logFate(serverLogger!, {
        tag: "fate:seat:grace_started",
        roomId: room.id,
        seat: meta.seat,
        ttlMs: seatGraceMs(room),
      });
      broadcastRoomState(room);
      return;
    }
    clearSeatGraceByToken(meta.resumeToken);
    if (room.participantsLocked && room.state.phase !== "ended" &&
      !(forfeitsOnLeave(room) && await forfeitSeat(lifecycle, room, meta.seat, "surrender"))) {
      await lifecycle.interruptRoom(room, "SERVER_PARTICIPANT_LEFT");
      return;
    }
    vacateSeat(room, meta.seat, meta.connId);
  } else {
    room.spectators.delete(meta.connId);
  }

  updateHost(room);
  await lifecycle.syncVacantSeats(room);
  if (await lifecycle.closeFinishedRoomIfIdle(room)) return;
  broadcastRoomState(room);
}

function detachFromPongRoom(meta: ConnectionMeta, reason: "leave" | "disconnect") {
  const pongRoom = getPongRoom(meta.roomId);
  if (!pongRoom) return;
  logPong(serverLogger!, {
    tag: "pong:leave",
    roomId: meta.roomId,
    role: meta.role,
    connectionId: meta.connectionId,
    reason,
  });
  pongRoom.stop();
  logPong(serverLogger!, {
    tag: "pong:pause",
    roomId: meta.roomId,
    reason: "player_left",
  });
}

let chatBlocks: ChatBlockLookup = noChatBlocks;
let chatLimiter = new ChatRateLimiter();
let chatLog = new RoomChatLog();
// Secret achievements only the live match sees; recording never blocks or fails the game.
let liveSecrets = new LiveSecrets(
  (userId, secretId) => productionRewards().unlockLiveSecret(userId, secretId),
  (error) => serverLogger?.error({ event: "secret_unlock_failed", err: error }, "Could not record a secret achievement"),
);
let chatModeration: ChatModeration = noChatModeration;
let chatStickers: StickerOwnership = freeStickersOnly;

function chatParticipant(meta: ConnectionMeta): ChatParticipant {
  return { role: meta.role, seat: meta.seat, userId: meta.authIdentity?.userId ?? null };
}

function rejectChat(socket: WebSocket, code: ChatRejectionCode, retryAfterMs?: number, until?: string) {
  sendMessage(socket, {
    type: "chatRejected",
    code,
    ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    ...(until !== undefined ? { until } : {}),
  });
}

/** Sends this connection the chat it may read, without messages of players it is blocked with. */
async function deliverChatHistory(socket: WebSocket) {
  const meta = socketMeta.get(socket);
  if (!meta || meta.channel !== "fate") return;
  const room = getGameRoom(meta.roomId);
  if (!room) return;
  const recipient = chatParticipant(meta);
  let access = chatAccess(recipient, room.roomMode);
  if (recipient.userId && access.write.length) {
    try {
      const until = await chatModeration.mutedUntil(recipient.userId);
      if (until) access = { ...access, mutedUntil: until.toISOString() };
    } catch (error) {
      serverLogger?.warn({ event: "chat_mute_unavailable", err: error, roomId: room.id }, "Chat restriction unavailable");
    }
  }
  const visible = chatLog.messages(room).filter((message) => access.read.includes(message.channel));
  let blocked = new Set<string>();
  if (recipient.userId && visible.length) {
    try {
      blocked = await loadBlockedPairs(chatBlocks, [recipient.userId, ...visible.map((m) => m.sender.userId)]);
    } catch (error) {
      serverLogger?.error({ event: "chat_blocks_unavailable", err: error, roomId: room.id }, "Chat blocks unavailable");
      return;
    }
  }
  // The connection may have moved while blocks were read; its next join sends a fresh history.
  if (socketMeta.get(socket) !== meta) return;
  sendMessage(socket, {
    type: "chatHistory",
    roomId: room.id,
    access,
    messages: visible
      .filter((message) => canReceive(message, recipient, access, blocked))
      .map((message) => toChatDto(message, recipient)),
  });
}

async function sendRoomChat(
  socket: WebSocket,
  channel: ChatChannel,
  content: { text: string } | { phrase: QuickPhraseId } | { sticker: StickerId },
) {
  const meta = socketMeta.get(socket);
  if (!meta || meta.channel !== "fate") return rejectChat(socket, "CHAT_FORBIDDEN");
  const room = getGameRoom(meta.roomId);
  if (!room) return rejectChat(socket, "CHAT_FORBIDDEN");
  if (room.roomMode === "test") return rejectChat(socket, "CHAT_DISABLED");
  const identity = meta.authIdentity;
  if (!identity) return rejectChat(socket, "CHAT_AUTH_REQUIRED");
  const sender = chatParticipant(meta);
  if (!chatAccess(sender, room.roomMode).write.includes(channel)) return rejectChat(socket, "CHAT_FORBIDDEN");
  try {
    const until = await chatModeration.mutedUntil(identity.userId);
    if (until) return rejectChat(socket, "CHAT_MUTED", undefined, until.toISOString());
  } catch (error) {
    serverLogger?.error({ event: "chat_mute_unavailable", err: error, roomId: room.id }, "Chat restriction unavailable");
    return rejectChat(socket, "CHAT_UNAVAILABLE");
  }
  if ("sticker" in content) {
    try {
      // A pack sticker goes out only from a player who bought its pack.
      if (!(await chatStickers.ownsSticker(identity.userId, content.sticker)))
        return rejectChat(socket, "CHAT_STICKER_LOCKED");
    } catch (error) {
      serverLogger?.error({ event: "chat_stickers_unavailable", err: error, roomId: room.id }, "Sticker ownership unavailable");
      return rejectChat(socket, "CHAT_UNAVAILABLE");
    }
  }

  let text: string | undefined;
  if ("text" in content) {
    text = normalizeChatText(content.text);
    if (!text) return rejectChat(socket, "CHAT_EMPTY");
    if (chatTextLength(text) > CHAT_MAX_LENGTH) return rejectChat(socket, "CHAT_TOO_LONG");
  }
  const limited = chatLimiter.consume(identity.userId, text ?? null);
  if (limited) return rejectChat(socket, limited.code, "retryAfterMs" in limited ? limited.retryAfterMs : undefined);

  const recipients = [...(roomSockets.get(room.id) ?? [])].filter((client) => socketMeta.get(client)?.channel === "fate");
  let blocked: Set<string>;
  try {
    blocked = await loadBlockedPairs(chatBlocks, [
      identity.userId,
      ...recipients.flatMap((client) => {
        const userId = socketMeta.get(client)?.authIdentity?.userId;
        return userId ? [userId] : [];
      }),
    ]);
  } catch (error) {
    serverLogger?.error({ event: "chat_blocks_unavailable", err: error, roomId: room.id }, "Chat blocks unavailable");
    return rejectChat(socket, "CHAT_UNAVAILABLE");
  }

  // The seat name is the one the board shows; the identity is the server's, never the client's.
  const seatIdentity = meta.seat ? room.seatIdentities[meta.seat] : null;
  const stored = chatLog.append(room, {
    channel,
    sender: {
      userId: identity.userId,
      username: identity.username,
      name: identityDisplayName(seatIdentity ?? identity),
      seat: meta.seat,
    },
    ...("text" in content ? { text } : "phrase" in content ? { phrase: content.phrase } : { sticker: content.sticker }),
  });
  liveSecrets.afterChat(room, identity.userId, "sticker" in content ? content.sticker : undefined);
  for (const client of recipients) {
    // Read again: a recipient may have left or switched role while blocks were read.
    const current = socketMeta.get(client);
    if (!current || current.channel !== "fate" || current.roomId !== room.id) continue;
    const recipient = chatParticipant(current);
    if (!canReceive(stored, recipient, chatAccess(recipient, room.roomMode), blocked)) continue;
    sendMessage(client, { type: "chatMessage", roomId: room.id, message: toChatDto(stored, recipient) });
  }
}

/**
 * Stores a report of a message this player can read in the room, with up to ten messages of the
 * same channel before it, as this player saw them. Room chat lives in memory, so the copy is all
 * a moderator will ever see.
 */
async function reportRoomChat(
  socket: WebSocket,
  messageId: string,
  reason: ChatReportReasonId,
  rawComment: string | undefined,
) {
  const meta = socketMeta.get(socket);
  if (!meta || meta.channel !== "fate") return rejectChat(socket, "CHAT_FORBIDDEN");
  const room = getGameRoom(meta.roomId);
  if (!room) return rejectChat(socket, "CHAT_FORBIDDEN");
  const identity = meta.authIdentity;
  if (!identity) return rejectChat(socket, "CHAT_AUTH_REQUIRED");
  const reporter = chatParticipant(meta);
  const access = chatAccess(reporter, room.roomMode);
  const target = chatLog.messages(room).find((item) => item.id === messageId);
  if (!target || target.sender.userId === identity.userId || !access.read.includes(target.channel))
    return rejectChat(socket, "CHAT_REPORT_INVALID");
  const log = chatLog.messages(room).filter((item) => item.channel === target.channel);
  const at = log.indexOf(target);
  const before = log.slice(Math.max(0, at - CHAT_REPORT_CONTEXT), at + 1);
  let blocked: Set<string>;
  try {
    blocked = await loadBlockedPairs(chatBlocks, [identity.userId, ...before.map((item) => item.sender.userId)]);
  } catch (error) {
    serverLogger?.error({ event: "chat_blocks_unavailable", err: error, roomId: room.id }, "Chat blocks unavailable");
    return rejectChat(socket, "CHAT_UNAVAILABLE");
  }
  if (!canReceive(target, reporter, access, blocked)) return rejectChat(socket, "CHAT_REPORT_INVALID");
  const lineText = (item: (typeof before)[number]) => item.text ?? "[" + item.phrase + "]";
  const comment = rawComment ? normalizeChatText(rawComment) : "";
  try {
    const outcome = await chatModeration.report({
      reporterId: identity.userId,
      reportedId: target.sender.userId,
      source: target.channel === "match" ? "MATCH" : "SPECTATORS",
      messageKey: target.id,
      roomId: room.id,
      matchId: room.matchId ?? null,
      body: lineText(target),
      context: before
        .filter((item) => canReceive(item, reporter, access, blocked))
        .map((item) => ({
          name: item.sender.name,
          username: item.sender.username,
          text: lineText(item),
          sentAt: item.sentAt,
          reported: item === target,
        })),
      reason,
      comment: comment ? [...comment].slice(0, CHAT_REPORT_COMMENT_MAX).join("") : null,
    });
    if (outcome === "limited") return rejectChat(socket, "CHAT_REPORT_LIMIT");
  } catch (error) {
    serverLogger?.error({ event: "chat_report_failed", err: error, roomId: room.id }, "Chat report failed");
    return rejectChat(socket, "CHAT_UNAVAILABLE");
  }
  sendMessage(socket, { type: "chatReported", roomId: room.id, messageId });
}

/**
 * Blocks the author of a message this player can read. The client never learns the author's
 * account id: the message id is enough for the server to find it. Both sides then get a fresh
 * history without each other's messages.
 */
async function blockRoomChatAuthor(socket: WebSocket, messageId: string) {
  const meta = socketMeta.get(socket);
  if (!meta || meta.channel !== "fate") return rejectChat(socket, "CHAT_FORBIDDEN");
  const room = getGameRoom(meta.roomId);
  if (!room) return rejectChat(socket, "CHAT_FORBIDDEN");
  const identity = meta.authIdentity;
  if (!identity) return rejectChat(socket, "CHAT_AUTH_REQUIRED");
  const reader = chatParticipant(meta);
  const access = chatAccess(reader, room.roomMode);
  const target = chatLog.messages(room).find((item) => item.id === messageId);
  if (!target || target.sender.userId === identity.userId || !access.read.includes(target.channel))
    return rejectChat(socket, "CHAT_BLOCK_INVALID");
  if (!chatBlocks.block) return rejectChat(socket, "CHAT_UNAVAILABLE");
  try {
    await chatBlocks.block(identity.userId, target.sender.userId);
  } catch (error) {
    serverLogger?.error({ event: "chat_block_failed", err: error, roomId: room.id }, "Chat block failed");
    return rejectChat(socket, "CHAT_UNAVAILABLE");
  }
  sendMessage(socket, { type: "chatBlocked", roomId: room.id, messageId });
  refreshRoomChatFor([identity.userId, target.sender.userId]);
}

/**
 * A block between these players began or ended: every room chat they are reading is sent again,
 * so hidden messages vanish or come back at once instead of on the next join.
 */
export function refreshRoomChatFor(userIds: string[]) {
  const affected = new Set(userIds);
  for (const [client, meta] of socketMeta) {
    const userId = meta.authIdentity?.userId;
    if (meta.channel === "fate" && userId && affected.has(userId)) void deliverChatHistory(client);
  }
}

/**
 * Draft commands, shared by a player's socket and the bot: the same checks, journal and
 * broadcast whoever sends them. Caller holds the room queue. Returns whether it was accepted.
 */
async function runDraftChoice(
  lifecycle: MatchLifecycle,
  room: GameRoom,
  seat: PlayerId,
  requested: DraftChoice | { type: "roll" },
  socket?: WebSocket,
): Promise<boolean> {
  if (room.gameMode !== "draft" || !room.draftState) {
    if (socket)
      sendMessage(socket, { type: "error", message: "Draft is not active", code: "draft_phase_mismatch" });
    return false;
  }
  // The server rolls; the dice are recorded so a replay reproduces the result.
  const choice: DraftChoice =
    requested.type === "roll" ? { type: "roll", dice: roll2D6().dice } : (requested as DraftChoice);
  const result = applyDraftRoomChoice(room, seat, choice);
  if (!result.ok) {
    if (socket) sendMessage(socket, { type: "error", message: "Draft command rejected", code: result.reason });
    return false;
  }
  lifecycle.recordDraftAction(room, { type: "draftChoice", player: seat, choice });
  broadcastRoomState(room);
  return true;
}

async function runDraftHero(
  lifecycle: MatchLifecycle,
  room: GameRoom,
  seat: PlayerId,
  type: "draftBanHero" | "draftPickHero",
  heroId: string,
  socket?: WebSocket,
): Promise<boolean> {
  if (room.gameMode !== "draft" || !room.draftState) {
    if (socket)
      sendMessage(socket, { type: "error", message: "Draft is not active", code: "draft_phase_mismatch" });
    return false;
  }
  const staged = { ...room };
  const result =
    type === "draftBanHero" ? applyDraftBan(staged, seat, heroId) : applyDraftPick(staged, seat, heroId);
  if (!result.ok) {
    if (socket) sendMessage(socket, { type: "error", message: "Draft command rejected", code: result.reason });
    return false;
  }
  if (type === "draftPickHero" && result.state.phase === "complete") {
    const command = await applyAndBroadcast(lifecycle, room, { type: "startGame" }, seat, socket, false, {
      state: result.state,
      heroId,
    });
    return command.ok;
  }
  room.draftState = result.state;
  lifecycle.recordDraftAction(room, { type, player: seat, heroId });
  broadcastRoomState(room);
  return true;
}

/* ---------------------------------------------------------------------------------------------
 * The server bot. It takes its seat's turns through the same commands a player's client sends:
 * draft commands through runDraft*, battle commands through the room's seat checks and
 * lifecycle.applyAction. It decides from the PlayerView of its seat only, with its own
 * randomness, so the match RNG and replay never depend on it.
 * ------------------------------------------------------------------------------------------- */

let botLifecycle: MatchLifecycle | undefined;
const botTimers = new Map<string, NodeJS.Timeout>();
const botMemories = new Map<string, BotMemory>();
const botRandom: BotRandom = { next: () => randomInt(0, 2 ** 32) / 2 ** 32 };

/** A pause before each bot command, so a player can follow what it does. */
function botStepDelayMs(): number {
  const fixed = process.env.BOT_STEP_DELAY_MS;
  if (fixed !== undefined && /^\d+$/.test(fixed)) return Number(fixed);
  return 450 + Math.floor(botRandom.next() * 650);
}

function botMustAct(room: GameRoom): boolean {
  if (!room.bot || room.interruptionReason || room.state.phase === "ended") return false;
  if (getGameRoom(room.id) !== room) return false;
  if (room.draftState && room.draftState.phase !== "complete")
    return room.draftState.currentPlayer === room.bot.seat;
  return seatToAct(room) === room.bot.seat;
}

function scheduleBot(room: GameRoom): void {
  if (!botLifecycle || botTimers.has(room.id) || !botMustAct(room)) return;
  const roomId = room.id;
  const timer = setTimeout(() => {
    botTimers.delete(roomId);
    void enqueueRoomCommand(fateRoomKey(roomId), () => botStep(roomId)).catch((err) => {
      logFate(serverLogger!, { tag: "fate:error", roomId, code: "bot_step_failed", message: String(err) });
    });
  }, botStepDelayMs());
  timer.unref?.();
  botTimers.set(roomId, timer);
}

/** One bot command. Caller holds the room queue. */
async function botStep(roomId: string): Promise<void> {
  const lifecycle = botLifecycle;
  const room = getGameRoom(roomId);
  if (!lifecycle || !room?.bot || !botMustAct(room)) return;
  const { seat, difficulty } = room.bot;

  if (room.draftState && room.draftState.phase !== "complete") {
    for (const command of decideDraft(room.draftState, seat, difficulty, botRandom)) {
      const done =
        command.kind === "draftChoice"
          ? await runDraftChoice(lifecycle, room, seat, command.choice)
          : command.kind === "draftBan" || command.kind === "draftPick"
            ? await runDraftHero(
                lifecycle,
                room,
                seat,
                command.kind === "draftBan" ? "draftBanHero" : "draftPickHero",
                command.heroId,
              )
            : false;
      if (done) return scheduleBot(room);
    }
    return;
  }

  let memory = botMemories.get(room.id);
  if (!memory) botMemories.set(room.id, (memory = new BotMemory()));
  const view = makePlayerView(room.state, seat);
  for (const action of decideBattle(view, seat, BOT_PROFILES[difficulty], botRandom, memory)) {
    if (!botMayAct(room, action, seat)) continue;
    const command = await lifecycle.applyAction(room, action, seat);
    if (!command.ok) continue;
    memory.remember(view, action);
    broadcastRoomState(room);
    broadcastActionResult({
      gameId: room.id,
      ok: true,
      events: command.events,
      streamId: command.streamId,
      revision: command.revision,
    });
    logFate(serverLogger!, {
      tag: "fate:commandAccepted",
      roomId: room.id,
      actionType: action.type,
      revision: command.revision,
      events: command.events.map((event) => event.type),
      seat,
      bot: difficulty,
    });
    if (room.state.phase === "ended") botMemories.delete(room.id);
    return scheduleBot(room);
  }
  // Nothing it could answer was accepted: the bot concedes rather than hold the match forever.
  logFate(serverLogger!, { tag: "fate:bot:conceded", roomId: room.id, seat, bot: difficulty });
  await applyAndBroadcast(lifecycle, room, { type: "forfeitMatch", player: seat, reason: "surrender" }, seat);
  botMemories.delete(room.id);
}

function clearBotTimers(): void {
  for (const timer of botTimers.values()) clearTimeout(timer);
  botTimers.clear();
  botMemories.clear();
}

export function registerGameWebSocket(
  server: FastifyInstance, lifecycle: MatchLifecycle,
  identityService: Pick<ConnectionIdentityService, "verify"> & Partial<Pick<ConnectionIdentityService, "assertActive">>,
  matchmaking?: MatchmakingService,
  interruptedRoom: (roomId: string) => Promise<boolean> = async () => false,
  accounts: AccountConnections = new AccountConnections(),
  metrics: ApplicationMetrics = applicationMetrics,
  finishedRoom: (roomId: string) => Promise<boolean> = async () => false,
  chatBlockLookup: ChatBlockLookup = noChatBlocks,
  moderation: ChatModeration = noChatModeration,
  stickers: StickerOwnership = freeStickersOnly,
) {
  serverLogger = server.log;
  botLifecycle = lifecycle;
  chatBlocks = chatBlockLookup;
  chatModeration = moderation;
  chatStickers = stickers;
  lifecycle.onSeatWindowExpired = (room, seat) => expireSeatWindow(lifecycle, room, seat);
  lifecycle.onInterrupted = (room) => {
    clearSeatGrace(room.id, "P1");
    clearSeatGrace(room.id, "P2");
    for (const [client, meta] of socketMeta) {
      if (meta.channel !== "fate" || meta.roomId !== room.id) continue;
      sendMessage(client, { type: "joinRejected", reason: "match_interrupted", message: "MATCH_INTERRUPTED" });
      removeSocketFromRoom(room.id, client);
      socketMeta.delete(client);
    }
  };
  server.get("/ws", { websocket: true, schema: { hide: true } }, (socket, request) => {
    const rawOrigin = request.headers.origin;
    const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    if (!isAllowedOrigin(origin)) {
      socket.close(1008, "Origin not allowed");
      return;
    }

    const matchmakingConnectionId = randomUUID();
    const connectionLogger = request.log.child({ connectionId: matchmakingConnectionId });
    metrics.socketOpened(socket);
    connectionLogger.info({ event: "websocket_connected" }, "WebSocket connected");
    let matchmakingUserId: string | undefined;
    let authenticatedToken: string | undefined;
    let authenticatedUserId: string | undefined;

    async function verifyIdentity(token?: string) {
      const identity = await identityService.verify(token);
      if (identity && token) {
        authenticatedToken = token;
        authenticatedUserId = identity.userId;
        accounts.bind(socket, ...currentAccountIds());
        await checkCurrentAccount();
      }
      return identity;
    }
    function currentAccountIds(): string[] {
      // A rejected identity/seat switch must never replace the established room owner.
      return [...new Set([authenticatedUserId, socketMeta.get(socket)?.authIdentity?.userId, matchmakingUserId]
        .filter((id): id is string => !!id))];
    }
    async function checkCurrentAccount() {
      const ids = currentAccountIds();
      if (identityService.assertActive)
        await Promise.all(ids.map(id => identityService.assertActive!(id)));
      else if (authenticatedToken) await identityService.verify(authenticatedToken);
      if (ids.length) accounts.bind(socket, ...ids);
      if (socket.readyState !== WebSocket.OPEN)
        throw new MultiplayerIdentityError("CONNECTION_CLOSED", "Connection is closed");
    }
    function enqueueRoomCommand<T>(key: string, task: () => Promise<T> | T): Promise<T> {
      return enqueueRawRoomCommand(key, async () => {
        await checkCurrentAccount();
        if (key.startsWith("fate:") && getGameRoom(key.slice(5))?.interruptionReason)
          throw new MultiplayerIdentityError("MATCH_INTERRUPTED", "Match interrupted");
        return task();
      });
    }

    async function detachExistingConnection(
      existing: ConnectionMeta,
      reason: "leave" | "switch_room" | "disconnect",
    ) {
      const key = queueKey(existing.channel, existing.roomId);
      await enqueueRawRoomCommand(key, async () => {
        const current = socketMeta.get(socket);
        if (!current || current.connId !== existing.connId) return;

        if (current.channel === "fate") {
          await detachFromFateRoom(lifecycle, current, {
            useGrace: reason === "disconnect" && !!current.seat,
            reason:
              reason === "switch_room"
                ? "switch_room"
                : reason === "disconnect"
                  ? "disconnect"
                  : "leave",
          });
          logFate(serverLogger!, {
            tag: "fate:leave",
            roomId: current.roomId,
            matchId: getGameRoom(current.roomId)?.matchId,
            userId: current.authIdentity?.userId,
            role: current.role,
            connectionId: current.connectionId,
            reason,
          });
        } else {
          detachFromPongRoom(current, reason === "disconnect" ? "disconnect" : "leave");
        }

        removeSocketFromRoom(current.roomId, socket);
        socketMeta.delete(socket);
        socketRateState.delete(socket);
      });
    }

    async function handleParsedMessage(msg: ClientMessage) {
      await checkCurrentAccount();
      switch (msg.type) {
        case "matchmakingSubscribe": {
          const identity = await verifyIdentity(msg.accessToken);
          if (!identity || !matchmaking) throw new MultiplayerIdentityError("AUTH_REQUIRED", "Sign in to find a Rated match");
          if (socket.readyState !== WebSocket.OPEN) return;
          if (matchmakingUserId && matchmakingUserId !== identity.userId)
            matchmaking.disconnect(matchmakingUserId, matchmakingConnectionId);
          matchmakingUserId = identity.userId;
          matchmaking.connect(identity, matchmakingConnectionId, event => sendMessage(socket, event));
          sendMessage(socket, { type: "matchmakingSubscribed", requestId: msg.requestId });
          return;
        }
        case "matchmakingUnsubscribe": {
          if (matchmakingUserId) {
            matchmaking?.cancel(matchmakingUserId);
            matchmaking?.disconnect(matchmakingUserId, matchmakingConnectionId);
            matchmakingUserId = undefined;
          }
          return;
        }
        case "pongJoin": {
          const existing = socketMeta.get(socket);
          if (existing) {
            await detachExistingConnection(existing, "switch_room");
          }

          await enqueueRoomCommand(queueKey("pong", msg.roomId), () => {
            const connId = randomUUID();
            const roomId = msg.roomId;
            const room = createPongRoom(
              roomId,
              (id, payload) => {
                const sockets = roomSockets.get(id);
                if (!sockets) return;
                for (const s of sockets) {
                  if (s.readyState === WebSocket.OPEN) s.send(JSON.stringify(payload));
                }
              },
              server.log,
            );
            addSocketToRoom(roomId, socket);
            socketMeta.set(socket, {
              connectionId: matchmakingConnectionId,
              channel: "pong",
              roomId,
              role: msg.role,
              seat: msg.role === "P1" || msg.role === "P2" ? msg.role : null,
              connId,
              resumeToken: randomUUID(),
              name: msg.name,
            });
            logPong(server.log, {
              tag: "pong:join",
              roomId,
              role: msg.role,
              connectionId: matchmakingConnectionId,
              name: msg.name,
            });
            sendMessage(socket, {
              type: "joinAck",
              roomId,
              role: msg.role,
              seat: msg.role === "P1" || msg.role === "P2" ? msg.role : undefined,
              isHost: false,
            });
            try {
              room.start();
            } catch {
              // no-op
            }
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: "pongState", state: room.snapshot() }));
            }
          });
          return;
        }
        case "pongInput": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "pong") {
            sendMessage(socket, { type: "error", message: "Join a room first" });
            return;
          }
          await enqueueRoomCommand(queueKey("pong", meta.roomId), () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "pong") {
              sendMessage(socket, { type: "error", message: "Join a room first" });
              return;
            }
            const room = getPongRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Pong room not found" });
              return;
            }
            if (current.seat !== "P1" && current.seat !== "P2") {
              sendMessage(socket, {
                type: "error",
                message: "Only players may send inputs",
              });
              return;
            }
            room.setInput(current.seat, msg.dir);
          });
          return;
        }
        case "pongStart": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "pong") {
            sendMessage(socket, { type: "error", message: "Join a room first" });
            return;
          }
          await enqueueRoomCommand(queueKey("pong", meta.roomId), () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "pong") {
              sendMessage(socket, { type: "error", message: "Join a room first" });
              return;
            }
            const room = getPongRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Pong room not found" });
              return;
            }
            room.start();
            const sockets = roomSockets.get(current.roomId);
            if (sockets) {
              for (const s of sockets) {
                if (s.readyState === WebSocket.OPEN) {
                  s.send(JSON.stringify({ type: "pongEvent", event: { kind: "start" } }));
                }
              }
            }
            logPong(server.log, {
              tag: "pong:start",
              roomId: current.roomId,
            });
          });
          return;
        }
        case "pongReset": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "pong") return;
          await enqueueRoomCommand(queueKey("pong", meta.roomId), () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "pong") return;
            const room = getPongRoom(current.roomId);
            if (!room) return;
            room.serve(null);
            logPong(server.log, { tag: "pong:reset", roomId: current.roomId });
          });
          return;
        }
        case "joinRoom": {
          if (msg.mode === "join" && msg.matchType !== undefined)
            throw new MultiplayerIdentityError("MATCH_TYPE_IMMUTABLE", "Match type is fixed at creation");
          if (msg.mode === "create" && msg.roomMode === "test" && msg.matchType === "RATED")
            throw new MultiplayerIdentityError("INVALID_MATCH_TYPE", "Test rooms are always Casual");
          const identity = await verifyIdentity(msg.accessToken);
          if (msg.mode === "create" && msg.matchType === "RATED" && !identity)
            throw new MultiplayerIdentityError("RATED_MATCH_REQUIRES_AUTHENTICATION", "Rated matches require authenticated players");
          const targetRoom = getGameRoom(msg.roomId ?? "");
          const targetMode = msg.mode === "create" ? msg.roomMode ?? "normal"
            : getGameRoom(msg.roomId ?? "")?.roomMode;
          if (targetMode === "normal" && msg.role !== "spectator" && !identity)
            throw new MultiplayerIdentityError((targetRoom?.matchType ?? msg.matchType) === "RATED" ? "RATED_MATCH_REQUIRES_AUTHENTICATION" : "AUTH_REQUIRED", "Sign in to occupy a player seat");
          if (targetRoom && (msg.role === "P1" || msg.role === "P2"))
            assertSeatIdentity(targetRoom, msg.role, identity, msg.resumeToken ??
              (identity && targetRoom.participantsLocked && targetRoom.seatIdentities[msg.role]?.userId === identity.userId
                ? targetRoom.seatTokens[msg.role] ?? "" : ""));
          const targetRoomId = msg.mode === "create" ? (msg.roomId ?? randomUUID()) : msg.roomId;
          if (!targetRoomId) {
            sendMessage(socket, {
              type: "joinRejected",
              reason: "test_room_disabled",
              message: "Room not found",
            });
            return;
          }
          const requestedRoomMode = msg.roomMode ?? "normal";
          if (
            msg.mode === "create" &&
            requestedRoomMode === "test" &&
            !canCreateTestRoom(msg.debugToken)
          ) {
            sendMessage(socket, {
              type: "joinRejected",
              reason: "room_not_found",
              message: "Test rooms are disabled or require a valid debug token",
            });
            return;
          }

          const enter = async () => {
          const existing = socketMeta.get(socket);
          const sameMembership = msg.mode === "join" && existing?.channel === "fate" &&
            existing.roomId === targetRoomId && existing.role === msg.role &&
            existing.authIdentity?.userId === identity?.userId;
          if (existing && !sameMembership) {
            await detachExistingConnection(existing, "switch_room");
          }

          await enqueueRoomCommand(fateRoomKey(targetRoomId), async () => {
            if (socket.readyState !== WebSocket.OPEN) return;
            const connId = sameMembership ? existing.connId : randomUUID();
            const matchedRoom = getGameRoom(targetRoomId);
            const matchedSeat = msg.role === "P1" || msg.role === "P2" ? msg.role : null;
            const resumeToken = matchedSeat && identity && (matchedRoom?.reservedUserIds?.[matchedSeat] === identity.userId ||
              (!msg.resumeToken && matchedRoom?.participantsLocked && matchedRoom.seatIdentities[matchedSeat]?.userId === identity.userId))
              ? matchedRoom.seatTokens[matchedSeat] ?? randomUUID() : msg.resumeToken ?? randomUUID();

            const requestedSeat =
              msg.role === "P1" || msg.role === "P2" ? (msg.role as PlayerId) : null;
            let room: GameRoom | undefined;
            let seat: PlayerId | null = null;
            let resumed = false;

            if (msg.mode === "create") {
              if (getGameRoom(targetRoomId)) {
                sendMessage(socket, {
                  type: "joinRejected",
                  reason: "room_exists",
                  message: "Room already exists",
                });
                return;
              }
              const hostSeat: PlayerId = requestedSeat ?? "P1";
              const hostConnForState = requestedSeat ? connId : null;
              await lifecycle.cleanup({ activeRoomIds: getActiveFateRoomIds() });
              if (socket.readyState !== WebSocket.OPEN) return;
              try {
                room = await lifecycle.createRoom(
                  {
                    hostSeat,
                    hostConnId: hostConnForState,
                    roomMode: requestedRoomMode,
                    matchType: msg.matchType,
                    lobbyName: msg.lobbyName ?? defaultLobbyName(identity ? identityDisplayName(identity) : undefined),
                    gameMode: msg.gameMode,
                  },
                  targetRoomId,
                  identity?.userId ?? null,
                );
              } catch (error) {
                if (error instanceof MatchTypeError) {
                  sendStructuredError(socket, error.code, error.message);
                  return;
                }
                sendStructuredError(
                  socket,
                  "MATCH_PERSISTENCE_UNAVAILABLE",
                  "Unable to create persistent room",
                );
                return;
              }
              if (socket.readyState !== WebSocket.OPEN) {
                await lifecycle.removeRoom(room);
                return;
              }
              room.hostConnId = connId;
              room.hostSeat = hostSeat;
              if (requestedRoomMode === "test") {
                room.testControllerConnId = connId;
              }
              room.state = {
                ...room.state,
                hostPlayerId: hostSeat,
                seats: requestedSeat ? room.state.seats : { P1: false, P2: false },
              };
            } else {
              room = getGameRoom(targetRoomId);
              if (!room) {
                const interrupted = await interruptedRoom(targetRoomId);
                const finished = !interrupted && await finishedRoom(targetRoomId);
                sendMessage(socket, {
                  type: "joinRejected",
                  reason: interrupted ? "match_interrupted" : finished ? "match_finished" : "room_not_found",
                  message: interrupted ? "MATCH_INTERRUPTED" : finished ? "MATCH_FINISHED" : "Room not found",
                });
                return;
              }
            }

            if (!room) {
              sendMessage(socket, {
                type: "joinRejected",
                reason: "room_not_found",
                message: "Room not found",
              });
              return;
            }

            if (
              msg.mode === "join" &&
              room.roomMode === "test" &&
              !room.testControllerConnId &&
              requestedSeat === room.hostSeat &&
              !canCreateTestRoom(msg.debugToken)
            ) {
              sendMessage(socket, {
                type: "joinRejected",
                reason: "test_room_disabled",
                message: "A valid debug token is required to claim this test room",
              });
              return;
            }

            if (room.interruptionReason) {
              sendMessage(socket, { type: "joinRejected", reason: "match_interrupted", message: "MATCH_INTERRUPTED" });
              return;
            }

            if (requestedSeat) {
              seat = requestedSeat;
              assertSeatIdentity(room, seat, identity, resumeToken);
              resumed = room.seatTokens[seat] === resumeToken;
              if (!canAssignSeat(room, seat, connId, resumeToken)) {
                sendMessage(socket, {
                  type: "joinRejected",
                  reason: "role_taken",
                  message: "Requested role is already taken",
                });
                return;
              }
              // A successful resume replaces transport ownership, including a still-live old socket.
              for (const [oldSocket, oldMeta] of socketMeta) {
                if (oldSocket !== socket && oldMeta.channel === "fate" && oldMeta.roomId === room.id && oldMeta.seat === seat) {
                  socketMeta.delete(oldSocket);
                  removeSocketFromRoom(room.id, oldSocket);
                  sendStructuredError(oldSocket, "SEAT_CONNECTION_REPLACED", "Seat resumed on another connection");
                }
              }
              clearSeatGrace(room.id, seat);
              lifecycle.participantConnected(room, seat);
              const assigned = assignSeat(room, seat, connId, resumeToken);
              if (!room.participantsLocked) room.seatIdentities[seat] = identity;
              if (!assigned) {
                sendMessage(socket, {
                  type: "joinRejected",
                  reason: "role_taken",
                  message: "Requested role is already taken",
                });
                return;
              }
              if (
                room.roomMode === "test" &&
                room.hostSeat === seat &&
                room.hostConnId === connId
              ) {
                room.testControllerConnId = connId;
              }
              if (!resumed && !room.participantsLocked) applyFigureSetToRoom(room, seat, msg.figureSet as HeroSelection | undefined);
            } else {
              room.spectators.add(connId);
            }

            if (!room.hostConnId && !room.reservedUserIds) {
              room.hostConnId = connId;
              if (requestedSeat) {
                room.hostSeat = requestedSeat;
                room.state = { ...room.state, hostPlayerId: requestedSeat };
              }
            }

            touchGameRoom(room);

            socketMeta.set(socket, {
              connectionId: matchmakingConnectionId,
              channel: "fate",
              roomId: room.id,
              role: msg.role,
              seat,
              connId,
              resumeToken,
              authIdentity: identity,
              name: identity ? identityDisplayName((seat ? room.seatIdentities[seat] : null) ?? identity) : msg.name,
            });
            addSocketToRoom(room.id, socket);
            if (seat) await lifecycle.syncParticipant(room, seat, msg.name, resumed);

            logFate(serverLogger!, {
              tag: "fate:join",
              roomId: room.id,
              matchId: room.matchId,
              userId: identity?.userId,
              role: msg.role,
              connectionId: matchmakingConnectionId,
              seat,
            });

            sendMessage(socket, {
              type: "joinAck",
              roomId: room.id,
              role: msg.role,
              seat: seat ?? undefined,
              roomMode: room.roomMode,
              matchType: room.matchType,
              isHost: room.hostConnId === connId,
              resumeToken,
            });

            broadcastRoomState(room);
            void deliverChatHistory(socket);
            await autoStartMatchedRoom(lifecycle, room);
          });
          };
          if (matchmaking && identity && (msg.mode === "create" || msg.role !== "spectator") && targetMode !== "test")
            await matchmaking.withCompetitor(identity.userId, targetRoomId, enter);
          else await enter();
          return;
        }
        case "switchRole": {
          const suppliedIdentity = msg.accessToken === undefined ? undefined
            : await verifyIdentity(msg.accessToken);
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate") {
            sendMessage(socket, { type: "error", message: "Must join a room first" });
            return;
          }
          const change = () => enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate") {
              sendMessage(socket, {
                type: "error",
                message: "Must join a room first",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }

            if (suppliedIdentity !== undefined) {
              if (current.authIdentity && current.authIdentity.userId !== suppliedIdentity?.userId)
                throw new MultiplayerIdentityError("RESUME_IDENTITY_MISMATCH", "Connection identity cannot change");
              current.authIdentity = suppliedIdentity;
              current.name = suppliedIdentity ? identityDisplayName(suppliedIdentity) : current.name;
            }

            const transition = buildSwitchRoleTransition(room, current, msg.role);
            if (!transition.ok) {
              sendMessage(socket, {
                type: "error",
                message: transition.message,
                code: transition.code,
              });
              return;
            }

            clearSeatGraceByToken(transition.previousResumeToken);
            if (transition.nextMeta.seat) {
              clearSeatGrace(room.id, transition.nextMeta.seat);
            }
            applySeatMutationSnapshot(room, transition.nextRoom);
            socketMeta.set(socket, transition.nextMeta);
            await lifecycle.syncVacantSeats(room);
            if (transition.nextMeta.seat)
              await lifecycle.syncParticipant(
                room,
                transition.nextMeta.seat,
                transition.nextMeta.name,
              );

            sendMessage(socket, {
              type: "joinAck",
              roomId: room.id,
              role: transition.nextMeta.role,
              roomMode: room.roomMode,
              matchType: room.matchType,
              seat: transition.nextMeta.seat ?? undefined,
              isHost: room.hostConnId === transition.nextMeta.connId,
              resumeToken: transition.nextMeta.resumeToken,
            });
            broadcastRoomState(room);
            void deliverChatHistory(socket);
          });
          const actor = suppliedIdentity ?? meta.authIdentity;
          if (matchmaking && actor && msg.role !== "spectator" && getGameRoom(meta.roomId)?.roomMode !== "test")
            await matchmaking.withCompetitor(actor.userId, meta.roomId, change);
          else await change();
          return;
        }
        case "leaveRoom": {
          const existing = socketMeta.get(socket);
          const roomId = existing?.roomId ?? null;
          if (!existing) {
            sendMessage(socket, { type: "leftRoom", roomId });
            return;
          }
          await detachExistingConnection(existing, "leave");
          sendMessage(socket, { type: "leftRoom", roomId });
          return;
        }
        case "setGameMode": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate") {
            sendMessage(socket, { type: "error", message: "Must join a room first" });
            return;
          }
          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate") {
              sendMessage(socket, {
                type: "error",
                message: "Must join a room first",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }
            if (!isGameModeId(msg.mode)) {
              sendMessage(socket, {
                type: "error",
                message: "Invalid game mode",
                code: "invalid_game_mode",
              });
              return;
            }
            if (room.hostConnId !== current.connId) {
              sendMessage(socket, {
                type: "error",
                message: "Only the host can change game mode",
                code: "not_host",
              });
              return;
            }
            if (isGameModeLocked(room)) {
              sendMessage(socket, {
                type: "error",
                message: "Game mode is locked",
                code: "mode_locked",
              });
              return;
            }

            setRoomGameMode(room, msg.mode);
            lifecycle.recordModeAction(room, current.seat ?? room.hostSeat);
            await lifecycle.syncGameMode(room);
            broadcastRoomState(room);
          });
          return;
        }
        case "draftChoice": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate" || !meta.seat) {
            sendMessage(socket, {
              type: "error",
              message: "Only seated players can draft",
              code: "not_seated",
            });
            return;
          }
          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate" || !current.seat) {
              sendMessage(socket, {
                type: "error",
                message: "Only seated players can draft",
                code: "not_seated",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }
            await runDraftChoice(lifecycle, room, current.seat, msg.choice, socket);
          });
          return;
        }
        case "draftBanHero":
        case "draftPickHero": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate" || !meta.seat) {
            sendMessage(socket, {
              type: "error",
              message: "Only seated players can draft",
              code: "not_seated",
            });
            return;
          }
          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate" || !current.seat) {
              sendMessage(socket, {
                type: "error",
                message: "Only seated players can draft",
                code: "not_seated",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }
            await runDraftHero(lifecycle, room, current.seat, msg.type, msg.heroId, socket);
          });
          return;
        }
        case "testRoomCommand": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate") {
            sendStructuredError(socket, "NOT_SEATED", "Must join a room first");
            return;
          }
          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate") {
              sendStructuredError(socket, "NOT_SEATED", "Must join a room first");
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendStructuredError(socket, "ROOM_NOT_FOUND", "Room not found");
              return;
            }
            if (!getTestRoomCapabilities().enabled) {
              sendStructuredError(socket, "TEST_ROOMS_DISABLED", "Test rooms are disabled");
              return;
            }
            if (room.roomMode !== "test" || room.testControllerConnId !== current.connId) {
              sendStructuredError(
                socket,
                "FORBIDDEN",
                "Only the test-room controller can use sandbox commands",
              );
              return;
            }

            if (msg.command.type === "debugDeleteRoom") {
              const sockets = roomSockets.get(room.id);
              clearSeatGrace(room.id, "P1");
              clearSeatGrace(room.id, "P2");
              deleteGameRoom(room.id);
              roomSockets.delete(room.id);
              if (sockets) {
                for (const roomSocket of sockets) {
                  socketMeta.delete(roomSocket);
                  sendMessage(roomSocket, {
                    type: "leftRoom",
                    roomId: room.id,
                  });
                }
              }
              logFate(serverLogger!, {
                tag: "fate:testRoomDeleted",
                roomId: room.id,
              });
              return;
            }

            const result = applyTestRoomCommand(room, msg.command);
            if (!result.command.ok) {
              sendActionRejected(socket, result.command);
              logFate(serverLogger!, {
                tag: "fate:testCommandRejected",
                roomId: room.id,
                actionType: msg.command.type,
                code: result.command.code,
                message: result.command.message,
              });
              return;
            }

            if (result.snapshot) {
              sendMessage(socket, {
                type: "testRoomSnapshot",
                snapshot: result.snapshot,
              });
            }
            if (result.command.stateChanged) {
              broadcastRoomState(room);
              broadcastActionResult({
                gameId: room.id,
                ok: true,
                events: result.command.events,
                streamId: result.command.streamId,
                revision: result.command.revision,
              });
            }
            logFate(serverLogger!, {
              tag: "fate:testCommandAccepted",
              roomId: room.id,
              actionType: msg.command.type,
              revision: result.command.revision,
            });
          });
          return;
        }
        case "setReady": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate" || !meta.seat) {
            sendMessage(socket, {
              type: "error",
              message: "Only seated players can ready up",
              code: "not_seated",
            });
            return;
          }
          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate" || !current.seat) {
              sendMessage(socket, {
                type: "error",
                message: "Only seated players can ready up",
                code: "not_seated",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }
            if (room.state.phase !== "lobby") {
              sendMessage(socket, {
                type: "error",
                message: "Ready-up is only available in the lobby",
                code: "not_lobby",
              });
              return;
            }
            if (room.draftState) {
              sendMessage(socket, {
                type: "error",
                message: "Ready-up is locked after draft starts",
                code: "mode_locked",
              });
              return;
            }

            const action: GameAction = {
              type: "setReady",
              player: current.seat,
              ready: msg.ready,
            };
            await applyAndBroadcast(lifecycle, room, action, current.seat, socket);
          });
          return;
        }
        case "startGame": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate") {
            sendMessage(socket, { type: "error", message: "Must join a room first" });
            return;
          }
          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate") {
              sendMessage(socket, {
                type: "error",
                message: "Must join a room first",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }
            if (room.hostConnId !== current.connId) {
              sendMessage(socket, {
                type: "error",
                message: "Only the host can start the game",
                code: "not_host",
              });
              return;
            }
            if (room.state.phase !== "lobby") {
              sendMessage(socket, {
                type: "error",
                message: "Game can only be started from the lobby",
                code: "not_lobby",
              });
              return;
            }
            if (room.state.pendingRoll) {
              sendMessage(socket, {
                type: "error",
                message: "Initiative roll already in progress",
                code: "pending_roll",
              });
              return;
            }

            const playersReady = room.state.playersReady;
            if (!room.seats.P1 || !room.seats.P2 || !playersReady.P1 || !playersReady.P2) {
              sendMessage(socket, {
                type: "error",
                message: "Both players must be seated and ready",
                code: "not_ready",
              });
              return;
            }

            await startFromLobby(lifecycle, room, current.seat ?? room.hostSeat, socket);
          });
          return;
        }
        case "resolvePendingRoll": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate" || !meta.seat) {
            sendMessage(socket, {
              type: "error",
              message: "Only seated players can roll",
              code: "not_seated",
            });
            return;
          }
          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate" || !current.seat) {
              sendMessage(socket, {
                type: "error",
                message: "Only seated players can roll",
                code: "not_seated",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }

            const pending = room.state.pendingRoll;
            if (!pending || pending.player !== current.seat) {
              sendMessage(socket, {
                type: "error",
                message: "Not your pending roll",
                code: "pending_roll",
              });
              return;
            }

            const action: GameAction = {
              type: "resolvePendingRoll",
              pendingRollId: msg.pendingRollId,
              choice: msg.choice,
              player: current.seat,
            };
            await applyAndBroadcast(lifecycle, room, action, current.seat, socket, true);
          });
          return;
        }
        case "requestMoveOptions": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate") {
            sendMessage(socket, { type: "error", message: "Must join a room first" });
            return;
          }
          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate") {
              sendMessage(socket, {
                type: "error",
                message: "Must join a room first",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }
            const action: GameAction = {
              type: "requestMoveOptions",
              unitId: msg.unitId,
              mode: msg.mode,
            };
            await applyRoomAction(lifecycle, socket, room, current, action);
          });
          return;
        }
        case "action": {
          const meta = socketMeta.get(socket);
          if (!meta || meta.channel !== "fate") {
            sendMessage(socket, { type: "error", message: "Must join a room first" });
            return;
          }
          if (
            msg.action.type === "lobbyInit" ||
            msg.action.type === "setReady" ||
            msg.action.type === "startGame"
          ) {
            sendMessage(socket, {
              type: "error",
              message: "Invalid action type for this channel",
            });
            return;
          }

          await enqueueRoomCommand(fateRoomKey(meta.roomId), async () => {
            const current = socketMeta.get(socket);
            if (!current || current.channel !== "fate") {
              sendMessage(socket, {
                type: "error",
                message: "Must join a room first",
              });
              return;
            }
            const room = getGameRoom(current.roomId);
            if (!room) {
              sendMessage(socket, { type: "error", message: "Room not found" });
              return;
            }

            const normalizedAction =
              msg.action.type === "resolvePendingRoll"
                ? {
                    ...msg.action,
                    player:
                      room.roomMode === "test" && room.testControllerConnId === current.connId
                        ? (room.state.pendingRoll?.player ?? current.seat ?? msg.action.player)
                        : (current.seat ?? msg.action.player),
                  }
                : msg.action;

            // applyRoomAction rejects unseated callers before forwarding to rules;
            // seated callers have an authoritative player in the normalized action.
            await applyRoomAction(lifecycle, socket, room, current, normalizedAction as GameAction);
          });
          return;
        }
        case "chatSend":
          await sendRoomChat(socket, msg.channel, { text: msg.text });
          return;
        case "chatQuick":
          await sendRoomChat(socket, msg.channel, { phrase: msg.phrase });
          return;
        case "chatReport":
          await reportRoomChat(socket, msg.messageId, msg.reason, msg.comment);
          return;
        case "chatBlock":
          await blockRoomChatAuthor(socket, msg.messageId);
          return;
        case "chatSticker":
          await sendRoomChat(socket, msg.channel, { sticker: msg.sticker });
          return;
        default:
          sendStructuredError(socket, "BAD_REQUEST", "Unknown message type");
      }
    }

    let messages = Promise.resolve();
    async function handleIncomingMessage(data: RawData) {
      if (computePayloadBytes(data) > MAX_WS_PAYLOAD_BYTES) {
        sendStructuredError(socket, "PAYLOAD_TOO_LARGE", "Payload too large");
        return;
      }
      if (!consumeSocketRateBudget(socket)) {
        sendStructuredError(socket, "RATE_LIMITED", "Too many messages");
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawDataToString(data));
      } catch {
        sendStructuredError(socket, "BAD_REQUEST", "Invalid JSON");
        return;
      }

      // Answered ahead of the command queue: a slow command must not look like a dead link.
      if ((parsedJson as { type?: unknown } | null)?.type === "heartbeat") {
        sendMessage(socket, { type: "heartbeatAck" });
        return;
      }

      const parsed = ClientMessageSchema.safeParse(parsedJson);
      if (!parsed.success) {
        const invalidName = parsed.error.issues.some(issue => issue.path[0] === "lobbyName");
        sendStructuredError(socket, invalidName ? "INVALID_LOBBY_NAME" : parsed.error.issues.some((issue) => issue.path[0] === "matchType") ? "INVALID_MATCH_TYPE" : "INVALID_PAYLOAD", invalidName ? "Invalid lobby name" : "Invalid message payload");
        return;
      }

      try {
        const started = performance.now();
        const processing = messages.then(async () => {
          const observation: { result: OperationResult; errorCode?: string } = { result: "success" };
          commandObservations.set(socket, observation);
          const command = parsed.data.type === "action" ? parsed.data.action.type : parsed.data.type;
          const commandLogger = connectionLogger.child({ commandCorrelationId: randomUUID(), command });
          try {
            await handleParsedMessage(parsed.data);
          } catch (error) {
            observation.result = error instanceof MultiplayerIdentityError ? "rejected" : "error";
            if (error instanceof MultiplayerIdentityError) observation.errorCode = error.code;
            else commandLogger.error({ event: "game_command_failed", err: error,
              userId: authenticatedUserId, roomId: socketMeta.get(socket)?.roomId,
              matchId: getGameRoom(socketMeta.get(socket)?.roomId ?? "")?.matchId }, "WebSocket command failed");
            throw error;
          } finally {
            const meta = socketMeta.get(socket);
            const room = getGameRoom(meta?.roomId ?? "");
            metrics.observeCommand(command, commandNames, observation.result, elapsedSeconds(started));
            commandLogger.debug({ event: "game_command_complete", result: observation.result,
              userId: meta?.authIdentity?.userId ?? authenticatedUserId, roomId: meta?.roomId,
              matchId: room?.matchId, revision: room?.revision, errorCode: observation.errorCode,
              durationMs: elapsedSeconds(started) * 1000 }, "WebSocket command complete");
            commandObservations.delete(socket);
          }
        });
        messages = processing.catch(() => undefined);
        await processing;
      } catch (error) {
        if (error instanceof MultiplayerIdentityError) {
          sendStructuredError(socket, error.code, error.message);
          if (error.code === "ACCOUNT_BLOCKED") socket.close(1008, "ACCOUNT_BLOCKED");
          return;
        }
        sendStructuredError(socket, "BAD_REQUEST", "Failed to process message");
      }
    }

    socket.on("message", (data) => {
      linkAlive = true;
      void handleIncomingMessage(data);
    });

    // A lost network sends no FIN: without pings this socket would hold the seat as
    // connected and the reconnect window would never start.
    let linkAlive = true;
    socket.on("pong", () => { linkAlive = true; });
    const heartbeat = setInterval(() => {
      if (socket.readyState !== WebSocket.OPEN) return;
      if (!linkAlive) {
        socket.terminate();
        return;
      }
      linkAlive = false;
      socket.ping();
    }, wsHeartbeatIntervalMs());
    heartbeat.unref();

    async function handleSocketTermination(kind: "close" | "error") {
      clearInterval(heartbeat);
      metrics.socketClosed(socket);
      accounts.remove(socket);
      if (matchmakingUserId) matchmaking?.disconnect(matchmakingUserId, matchmakingConnectionId);
      const meta = socketMeta.get(socket);
      if (!meta) {
        socketRateState.delete(socket);
        return;
      }

      try {
        await detachExistingConnection(meta, "disconnect");
      } catch {
        server.log.error({
          tag: "fate:disconnect_error",
          roomId: meta.roomId,
          kind,
        });
      }
    }

    socket.on("close", () => {
      connectionLogger.info({ event: "websocket_disconnected", userId: authenticatedUserId }, "WebSocket disconnected");
      void handleSocketTermination("close");
    });

    socket.on("error", () => {
      void handleSocketTermination("error");
    });
  });
}
