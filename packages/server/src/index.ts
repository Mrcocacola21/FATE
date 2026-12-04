import { registerQueryValidation } from "./validation/queryValidation";
import { registerJsonParser } from "./validation/jsonParser";
import { registerOpenApi } from "./openapi/register";
import { AppError } from "./errors/appError";
import { registerApiErrorHandler, handleApiError } from "./routes/apiErrorHandler";
import { createMatchmakingService } from "./matchmaking/runtime";
import { matchmakingRoutes } from "./routes/matchmakingRoutes";
import { botRoutes } from "./routes/botRoutes";
// packages/server/src/index.ts

import Fastify, { type FastifyBaseLogger } from "fastify";
import { MatchLifecycle } from "./persistence/matchLifecycle";
import type { MatchPersistence } from "./services/matchService";
import type { MatchActionService } from "./services/matchActionService";
import cors, { type FastifyCorsOptionsDelegate } from "@fastify/cors";
import websocket from "@fastify/websocket";
import { registerRoutes } from "./routes";
import { MAX_WS_PAYLOAD_BYTES, refreshRoomChatFor, registerGameWebSocket } from "./ws";
import { noChatBlocks, type ChatBlockLookup } from "./chat/roomChat";
import { AccountConnections } from "./auth/accountConnections";
import { adminRoutes } from "./routes/adminRoutes";
import { isAllowedOrigin } from "./origin";
import { disconnectDatabase } from "./db/client";
import { authRoutes } from "./routes/authRoutes";
import { profileRoutes } from "./routes/profileRoutes";
import { economyRoutes } from "./routes/economyRoutes";
import { paymentRoutes } from "./routes/paymentRoutes";
import { friendRoutes } from "./routes/friendRoutes";
import { notificationRoutes } from "./routes/notificationRoutes";
import { NotificationRepository } from "./repositories/notificationRepository";
import { NotificationService, type FriendEvent } from "./services/notificationService";
import { FriendService } from "./services/friendService";
import { PresenceNotifier } from "./presence/presenceNotifier";
import { InviteService } from "./invites/inviteService";
import { inviteRoutes } from "./routes/inviteRoutes";
import { messageRoutes } from "./routes/messageRoutes";
import { DirectMessageRepository } from "./repositories/directMessageRepository";
import { DirectMessageService } from "./services/directMessageService";
import { CosmeticInventoryService } from "./services/cosmeticInventoryService";
import { CosmeticInventoryRepository } from "./repositories/cosmeticInventoryRepository";
import { freeStickersOnly, type StickerOwnership } from "./chat/stickerOwnership";
import { ChatModerationService, noChatModeration } from "./services/chatModerationService";
import { ChatReportRepository } from "./repositories/chatReportRepository";
import { matchRoutes } from "./routes/matchRoutes";
import { replayRoutes } from "./routes/replayRoutes";
import type { ReplayQueryService } from "./services/replayQueryService";
import { matchHistoryRoutes } from "./routes/matchHistoryRoutes";
import type { MatchHistoryService } from "./services/matchHistoryService";
import { statisticsRoutes } from "./routes/statisticsRoutes";
import { ratingRoutes, type RatingReads } from "./routes/ratingRoutes";
import { leaderboardRoutes } from "./routes/leaderboardRoutes";
import type { LeaderboardService } from "./services/leaderboardService";
import type { PlayerStatisticsService } from "./services/playerStatisticsService";
import { isTrustedAuthOrigin } from "./auth/httpSecurity";
import { ConnectionIdentityService } from "./auth/connectionIdentity";
import { ProductionConfigurationError, validateProductionEnvironment } from "./config";
import { checkDatabaseReadiness } from "./db/readiness";
import { registerHealthRoutes } from "./routes/healthRoutes";
import { MatchRecoveryService } from "./services/matchRecoveryService";
import { MatchRecoveryRepository } from "./repositories/matchRecoveryRepository";
import { AuthError } from "./auth/authErrors";
import { readObservabilityConfig } from "./config";
import { createLogger, safeError } from "./observability/logger";
import { requestId, registerRequestContext } from "./observability/requestContext";
import { applicationMetrics, type ApplicationMetrics } from "./observability/metrics";
import { getGameRoom, getGameRoomCount, listGameRooms } from "./store";
import { PresenceService } from "./presence/presenceService";
import { FriendRepository } from "./repositories/friendRepository";
import { ActiveMatchService } from "./services/activeMatchService";
import { MatchService } from "./services/matchService";
import type { DestinationStream } from "pino";

export async function buildServer(
  options: {
    documentationOnly?: boolean;
    serveDuringRecovery?: boolean;
    logStream?: DestinationStream;
    metrics?: ApplicationMetrics;
    databaseReadiness?: () => Promise<boolean>;
    roomSeed?: () => number;
    matchPersistence?: MatchPersistence;
    connectionIdentity?: Pick<ConnectionIdentityService, "verify"> &
      Partial<Pick<ConnectionIdentityService, "assertActive">>;
    actionHistory?: Pick<MatchActionService, "getCompletedMatchActionHistory">;
    matchHistory?: Pick<MatchHistoryService, "getUserMatchHistory">;
    playerStatistics?: Pick<PlayerStatisticsService, "getPlayerStatistics">;
    ratings?: RatingReads;
    matchmakingActiveMatch?: (userId: string) => Promise<boolean>;
    leaderboard?: Pick<LeaderboardService, "getLeaderboard">;
    replayQuery?: Pick<ReplayQueryService, "getMetadata" | "getState">;
    matchRecovery?: Pick<MatchRecoveryService, "recover"> | false;
    interruptedRoom?: (roomId: string) => Promise<boolean>;
    finishedRoom?: (roomId: string) => Promise<boolean>;
    chatBlocks?: ChatBlockLookup;
    chatModeration?: import("./services/chatModerationService").ChatModeration;
    stickerOwnership?: StickerOwnership;
  } = {},
) {
  const observability = readObservabilityConfig();
  const metrics = options.metrics ?? applicationMetrics;
  metrics.setRoomCollector(getGameRoomCount);
  const server = Fastify({
    frameworkErrors: handleApiError,
    logger: createLogger(options.logStream) as FastifyBaseLogger,
    requestIdHeader: false,
    genReqId: requestId,
    requestIdLogLabel: "requestId",
    disableRequestLogging: true,
  });
  registerRequestContext(server);

  registerApiErrorHandler(server);
  await registerOpenApi(server);
  registerQueryValidation(server);
  registerJsonParser(server);
  server.setNotFoundHandler((_request, reply) =>
    reply.code(404).send(new AppError("ROUTE_NOT_FOUND", 404, "Route not found.").toResponse()),
  );

  const corsOptions: FastifyCorsOptionsDelegate = (request, cb) =>
    cb(null, {
      origin: (origin, cb) => {
        const allowed = request.url.split("?")[0].startsWith("/api/auth/")
          ? isTrustedAuthOrigin(origin)
          : isAllowedOrigin(origin);
        if (allowed) return cb(null, true);
        cb(null, false);
      },
      credentials: true,
      exposedHeaders: ["X-Request-Id"],
    });
  await server.register(cors, { delegator: corsOptions });

  await server.register(websocket, { options: { maxPayload: MAX_WS_PAYLOAD_BYTES } });

  const lifecycle = new MatchLifecycle(server.log, options.matchPersistence, undefined, options.roomSeed, metrics);
  const identity = options.connectionIdentity ?? new ConnectionIdentityService();
  const connections = new AccountConnections();
  const presence = new PresenceService((userId) => connections.isOnline(userId), listGameRooms);
  let lastSeen: FriendRepository | undefined;
  const friendRepository = () => (lastSeen ??= new FriendRepository());
  const presenceNotifier = new PresenceNotifier(
    presence,
    connections,
    (userId) => friendRepository().presenceAudience(userId),
    server.log,
  );
  const invites = new InviteService(
    {
      findPlayerById: (userId) => friendRepository().findPlayerById(userId),
      blocksBetween: (a, b) => friendRepository().blocksBetween(a, b),
      findPair: (a, b) => friendRepository().findPair(a, b),
    },
    getGameRoom,
    connections,
    Date.now,
    server.log,
  );
  let moderationService: ChatModerationService | undefined;
  const chatModeration = () =>
    (moderationService ??= new ChatModerationService(new ChatReportRepository(), connections, undefined, server.log));
  // Who may send which sticker: the free ones are everyone's, a pack's need the pack.
  let stickerInventory: CosmeticInventoryService | undefined;
  const stickerOwnership: StickerOwnership =
    options.stickerOwnership ??
    (options.matchPersistence
      ? freeStickersOnly
      : {
          ownsSticker: (userId, sticker) =>
            (stickerInventory ??= new CosmeticInventoryService(
              new CosmeticInventoryRepository(),
            )).ownsSticker(userId, sticker),
        });
  let directMessages: DirectMessageService | undefined;
  const directMessageService = () =>
    (directMessages ??= new DirectMessageService(
      new DirectMessageRepository(),
      friendRepository(),
      connections,
      undefined,
      undefined,
      server.log,
      chatModeration(),
      stickerOwnership,
    ));
  let notifications: NotificationService | undefined;
  const notificationService = () =>
    (notifications ??= new NotificationService(new NotificationRepository(), connections, server.log));
  // "Last seen" is written when a player's last socket closes; a missing database only skips it.
  connections.onPresenceChange((userId, online) => {
    void presenceNotifier.sweep();
    if (online) return;
    void (async () => {
      try {
        await friendRepository().touchLastSeen(userId, new Date());
      } catch (error) {
        server.log.debug({ event: "presence_last_seen_failed", err: error }, "Could not store last seen");
      }
    })();
  });
  // Explicit memory persistence remains database-free; real persistence always reconciles.
  const persistentEligibility = !options.matchPersistence || options.matchPersistence instanceof MatchService;
  let activeMatches: ActiveMatchService | undefined;
  const resolveActiveMatch = async (userId: string, exceptRoomId?: string) => {
    if (!persistentEligibility) return null;
    activeMatches ??= new ActiveMatchService(lifecycle, server.log);
    return activeMatches.resolve(userId, exceptRoomId);
  };
  const matchmaking = createMatchmakingService(
    lifecycle,
    server.log,
    options.ratings,
    options.matchmakingActiveMatch ?? (async (userId, exceptRoomId) => {
      return !!(await resolveActiveMatch(userId, exceptRoomId));
    }),
    (userId) => identity.assertActive?.(userId) ?? Promise.resolve(),
  );
  let startupComplete = false;
  let shuttingDown = false;
  let startupWork: Promise<void> = Promise.resolve();
  server.decorate("waitForStartup", () => startupWork);
  server.decorate("beginShutdown", () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.log.info({ event: "server_shutdown_started" }, "Server shutdown started");
  });
  const recoverPersistentMatches =
    options.matchRecovery !== false &&
    (!!options.matchRecovery || (!options.matchPersistence && !!process.env.DATABASE_URL?.trim()));
  const interruptedRoom =
    options.interruptedRoom ??
    (recoverPersistentMatches
      ? (roomId: string) => new MatchRecoveryRepository().isInterruptedRoom(roomId)
      : async () => false);
  const finishStartup = async () => {
    if (options.documentationOnly) {
      startupComplete = true;
      return;
    }
    if (recoverPersistentMatches)
      await (options.matchRecovery || new MatchRecoveryService(undefined, undefined, undefined, metrics, server.log)).recover(lifecycle, server.log);
    if (shuttingDown) return;
    lifecycle.startRetries();
    matchmaking.start();
    presenceNotifier.start();
    invites.start();
    // Old private messages are deleted only where a real database backs the server.
    if (!options.matchPersistence && process.env.DATABASE_URL?.trim()) directMessageService().start();
    startupComplete = true;
    server.log.info({ event: "server_ready" }, "Startup and recovery complete");
  };
  server.addHook("onReady", async () => {
    startupWork = finishStartup();
    if (!options.serveDuringRecovery) await startupWork;
    else void startupWork.catch(error => {
      server.log.error({ event: "server_startup_failed", err: error }, "Startup failed; normal traffic remains unavailable");
    });
  });
  server.addHook("onRequest", async (request) => {
    if (startupComplete && !shuttingDown) return;
    if (["/health", "/api/health", "/ready", "/metrics"].includes(request.url.split("?")[0])) return;
    throw new AuthError("DATABASE_UNAVAILABLE");
  });
  server.addHook("preClose", async () => { server.beginShutdown(); });
  server.addHook("onClose", async () => {
    await startupWork.catch(() => undefined);
    presenceNotifier.stop();
    invites.stop();
    directMessages?.stop();
    await matchmaking.close();
    await lifecycle.close();
    await disconnectDatabase();
    server.log.info({ event: "server_shutdown_complete" }, "Server shutdown complete");
  });

  registerHealthRoutes(server, options.databaseReadiness ?? checkDatabaseReadiness, () => startupComplete && !shuttingDown);
  if (observability.metricsEnabled) server.get("/metrics", { schema: { hide: true } }, async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
    return reply.type(metrics.registry.contentType).send(await metrics.registry.metrics());
  });
  await registerRoutes(server, lifecycle, identity, matchmaking, interruptedRoom);
  await server.register(authRoutes, { prefix: "/api/auth", matchmaking });
  await server.register(adminRoutes, {
    prefix: "/api/admin",
    revokeRuntime: (userId: string) => {
      matchmaking.invalidateAccount(userId);
      connections.revoke(userId);
    },
    chatModeration,
  });
  await server.register(matchmakingRoutes, { prefix: "/api", identity, matchmaking });
  await server.register(botRoutes, { prefix: "/api", identity, matchmaking, lifecycle });
  await server.register(profileRoutes, { prefix: "/api" });
  await server.register(economyRoutes, { prefix: "/api" });
  await server.register(paymentRoutes, { prefix: "/api" });
  await server.register(friendRoutes, {
    prefix: "/api",
    presence: presence.presenceFor.bind(presence),
    events: { friendEvent: (event: FriendEvent) => notificationService().friendEvent(event) },
    blocksChanged: (userIds: [string, string]) => refreshRoomChatFor(userIds),
  });
  await server.register(notificationRoutes, { prefix: "/api", notifications: notificationService });
  await server.register(inviteRoutes, { prefix: "/api", invites });
  await server.register(messageRoutes, { prefix: "/api", messages: directMessageService });
  await server.register(matchRoutes, {
    prefix: "/api",
    identity,
    actionHistory: options.actionHistory,
    resolveActiveMatch,
  });
  await server.register(matchHistoryRoutes, { prefix: "/api", matchHistory: options.matchHistory });
  await server.register(statisticsRoutes, {
    prefix: "/api",
    playerStatistics: options.playerStatistics,
  });
  await server.register(ratingRoutes, { prefix: "/api", ratings: options.ratings });
  await server.register(leaderboardRoutes, { prefix: "/api", leaderboard: options.leaderboard });
  await server.register(replayRoutes, {
    prefix: "/api",
    identity,
    replayQuery: options.replayQuery,
  });
  const finishedRoom =
    options.finishedRoom ??
    (options.matchPersistence
      ? async () => false
      : (roomId: string) => new MatchRecoveryRepository().isFinishedRoom(roomId));
  // In-memory test servers have no database to read blocks from.
  let chatBlockService: FriendService | undefined;
  const chatBlocks: ChatBlockLookup =
    options.chatBlocks ??
    (options.matchPersistence
      ? noChatBlocks
      : {
          blocksAmong: (userIds) => friendRepository().blocksAmong(userIds),
          // The Friends page's block, so friendships end and both sides hear of it.
          block: (blockerId, blockedId) =>
            (chatBlockService ??= new FriendService(friendRepository(), presence.presenceFor.bind(presence), {
              friendEvent: (event: FriendEvent) => notificationService().friendEvent(event),
            })).block(blockerId, blockedId),
        });
  registerGameWebSocket(
    server, lifecycle, identity, matchmaking, interruptedRoom, connections, metrics, finishedRoom, chatBlocks,
    options.chatModeration ??
      (options.matchPersistence
        ? noChatModeration
        : { mutedUntil: (userId) => chatModeration().mutedUntil(userId), report: (input) => chatModeration().report(input) }),
    stickerOwnership,
  );

  return server;
}

async function start() {
  validateProductionEnvironment();
  if (process.env.NODE_ENV === "production" && !(await checkDatabaseReadiness())) {
    throw new ProductionConfigurationError(
      "Production database readiness check failed; server has not started",
    );
  }
  const port = Number(process.env.PORT ?? 3000);
  const host = "0.0.0.0";

  const server = await buildServer({ serveDuringRecovery: true });
  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    server.log.info({ event: "shutdown_signal_received", signal }, "Shutdown signal received");
    server.beginShutdown();
    void server.close().catch(error => {
      server.log.error({ event: "server_shutdown_failed", err: error }, "Graceful shutdown failed");
      process.exitCode = 1;
    });
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  const fatal = (error: unknown) => {
    server.log.fatal({ event: "process_fatal", err: error }, "Fatal process error");
    server.beginShutdown();
    const deadline = setTimeout(() => process.exit(1), 15000);
    void server.close().catch(() => undefined).finally(() => { clearTimeout(deadline); process.exit(1); });
  };
  process.once("uncaughtException", fatal);
  process.once("unhandledRejection", fatal);
  try {
    const address = await server.listen({ port, host });
    server.log.info({ event: "server_started", address }, "Server listening");
    await server.waitForStartup();
  } catch (error) {
    await server.close();
    throw error;
  }
}

if (require.main === module) {
  void start().catch((error: unknown) => {
    // A fatal startup event must remain visible even with LOG_LEVEL=silent or invalid config.
    process.stderr.write(JSON.stringify({ level: 60, time: Date.now(), event: "server_startup_failed",
      err: safeError(error), msg: error instanceof ProductionConfigurationError ? error.message : "Server startup failed" }) + "\n");
    process.exit(1);
  });
}

declare module "fastify" { interface FastifyInstance { beginShutdown(): void; waitForStartup(): Promise<void> } }
