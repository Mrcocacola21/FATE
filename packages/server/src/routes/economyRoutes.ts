import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { COSMETIC_KINDS } from "rules";
import { documented, protectedErrors, readErrors } from "../openapi/contract";
import { parseInput } from "../validation/parseRequest";
import { AuthError } from "../auth/authErrors";
import { accessTokenPreHandler } from "../auth/authMiddleware";
import type { AccountAccessLoader } from "../auth/accountAccess";
import { readAuthConfig } from "../auth/config";
import { TokenService } from "../auth/tokens";
import { CosmeticInventoryRepository } from "../repositories/cosmeticInventoryRepository";
import { CosmeticInventoryService } from "../services/cosmeticInventoryService";
import { EssenceRepository } from "../repositories/essenceRepository";
import { EssenceService } from "../services/essenceService";
import { ShopService } from "../services/shopService";
import { RewardService } from "../services/rewardService";
import { RewardRepository } from "../repositories/rewardRepository";
import { DAILY_TIERS } from "../economy/rewards";
import { registerApiErrorHandler } from "./apiErrorHandler";

export const shopPurchaseSchema = z
  .object({
    kind: z.enum(COSMETIC_KINDS),
    itemId: z.string().min(1).max(64),
  })
  .strict();
export const achievementParamsSchema = z
  .object({ achievementId: z.string().regex(/^[a-z0-9-]{1,64}$/) })
  .strict();
export const secretParamsSchema = z
  .object({ secretId: z.string().regex(/^[a-z0-9-]{1,64}$/) })
  .strict();
export const dailyRerollSchema = z.object({ tier: z.enum(DAILY_TIERS) }).strict();

/** Tests pass their own services and account loader; production builds them on first use. */
export interface EconomyRouteOptions {
  loadAccount?: AccountAccessLoader;
  essence?: EssenceService;
  inventory?: CosmeticInventoryService;
  shop?: ShopService;
  rewards?: RewardService;
}

/** The Shop and, with it, everything that moves essence on the player's request. */
export async function economyRoutes(
  server: FastifyInstance,
  options: EconomyRouteOptions = {},
): Promise<void> {
  server.decorateRequest("authUserId", null);
  let tokens: TokenService | undefined;
  const authenticate = accessTokenPreHandler(
    () => (tokens ??= new TokenService(readAuthConfig())),
    options.loadAccount,
  );
  let essence = options.essence;
  let inventory = options.inventory;
  let shop = options.shop;
  const getEssence = () => (essence ??= new EssenceService(new EssenceRepository()));
  const getInventory = () =>
    (inventory ??= new CosmeticInventoryService(new CosmeticInventoryRepository()));
  const getShop = () => (shop ??= new ShopService(getEssence(), getInventory()));
  let rewards = options.rewards;
  const getRewards = () =>
    (rewards ??= new RewardService(new RewardRepository(), getEssence(), getInventory()));
  const owner = (userId: string | null) => {
    if (!userId) throw new AuthError("UNAUTHORIZED");
    return userId;
  };

  server.addHook("onRequest", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
  });
  registerApiErrorHandler(server);
  await server.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new AuthError("RATE_LIMITED"),
  });

  server.get(
    "/shop",
    {
      ...documented({
        operationId: "getShop",
        tag: "Economy",
        summary: "Return what the Shop sells today",
        description:
          "Prices are in essence. Permanent items are always for sale; the daily counter (one lot discounted) turns at 00:00 UTC; the weekly relic, when there is one, turns on Monday 00:00 UTC. Times are epoch milliseconds.",
        response: "ShopOffer",
      }),
    },
    async () => ({ shop: getShop().offer() }),
  );

  server.post(
    "/shop/purchase",
    {
      preHandler: authenticate,
      bodyLimit: 1024,
      ...documented(
        {
          operationId: "purchaseShopItem",
          tag: "Economy",
          summary: "Buy a cosmetic from the Shop for essence",
          description:
            "Charges today's price and grants the item in one transaction. An item that is not on the counter today, or that you already own, is refused and nothing is charged.",
          body: shopPurchaseSchema,
          response: "ShopPurchase",
          auth: "bearer",
          errors: {
            ...protectedErrors,
            ...readErrors,
            400: ["VALIDATION_ERROR"],
            409: ["INSUFFICIENT_ESSENCE", "SHOP_ITEM_UNAVAILABLE", "COSMETIC_ALREADY_OWNED"],
            429: ["RATE_LIMITED"],
          },
        },
        { rateLimit: { max: 20, timeWindow: "1 minute" } },
      ),
    },
    async (request) => {
      if (!request.authUserId) throw new AuthError("UNAUTHORIZED");
      const { kind, itemId } = parseInput(shopPurchaseSchema, request.body);
      return { purchase: await getShop().purchase(request.authUserId, kind, itemId) };
    },
  );
  server.get(
    "/achievements",
    {
      preHandler: authenticate,
      ...documented({
        operationId: "getOwnAchievements",
        tag: "Economy",
        summary: "Return your achievements, their progress and rewards",
        description:
          "Progress is counted from your finished matches and, for ranks, your best rating after calibration. A completed achievement is claimed with POST /achievements/{achievementId}/claim. `earned` is the essence claimed so far.",
        response: "Achievements",
        auth: "bearer",
        errors: { ...protectedErrors, ...readErrors },
      }),
    },
    async (request) => ({
      achievements: await getRewards().achievements(owner(request.authUserId)),
    }),
  );

  server.post(
    "/achievements/:achievementId/claim",
    {
      preHandler: authenticate,
      ...documented(
        {
          operationId: "claimAchievement",
          tag: "Economy",
          summary: "Claim a completed achievement's essence and item",
          description:
            "Pays the essence and grants the item in one transaction. Each achievement pays once.",
          params: achievementParamsSchema,
          response: "AchievementClaim",
          auth: "bearer",
          errors: {
            ...protectedErrors,
            400: ["VALIDATION_ERROR"],
            404: ["USER_NOT_FOUND", "ACHIEVEMENT_NOT_FOUND"],
            409: ["ACHIEVEMENT_NOT_COMPLETE", "ACHIEVEMENT_ALREADY_CLAIMED"],
            429: ["RATE_LIMITED"],
          },
        },
        { rateLimit: { max: 30, timeWindow: "1 minute" } },
      ),
    },
    async (request) => {
      const userId = owner(request.authUserId);
      const { achievementId } = parseInput(achievementParamsSchema, request.params);
      return { claim: await getRewards().claimAchievement(userId, achievementId) };
    },
  );

  server.post(
    "/achievements/secrets/:secretId",
    {
      preHandler: authenticate,
      ...documented(
        {
          operationId: "discoverSecret",
          tag: "Economy",
          summary: "Record a secret only the client can see",
          description:
            "For secrets found in the interface (a tap, the local hour). Only a short allowlist is accepted; the reward is claimed like any achievement. `isNew` is false when it was already found.",
          params: secretParamsSchema,
          response: "SecretDiscovery",
          auth: "bearer",
          errors: {
            ...protectedErrors,
            400: ["VALIDATION_ERROR"],
            404: ["USER_NOT_FOUND", "SECRET_NOT_FOUND"],
            429: ["RATE_LIMITED"],
          },
        },
        { rateLimit: { max: 10, timeWindow: "1 minute" } },
      ),
    },
    async (request) => {
      const userId = owner(request.authUserId);
      const { secretId } = parseInput(secretParamsSchema, request.params);
      return { secret: await getRewards().discoverSecret(userId, secretId) };
    },
  );

  server.get(
    "/daily",
    {
      preHandler: authenticate,
      ...documented({
        operationId: "getOwnDailyTasks",
        tag: "Economy",
        summary: "Return today's three tasks and pay any that are done",
        description:
          "One task per tier (easy 25, medium 35, hard 40 essence). A finished task pays as soon as its match ends; reading this also pays anything still owed. Days turn at 00:00 UTC; `endsAt` is epoch milliseconds.",
        response: "DailyTasks",
        auth: "bearer",
        errors: { ...protectedErrors, ...readErrors },
      }),
    },
    async (request) => ({ daily: await getRewards().daily(owner(request.authUserId)) }),
  );

  server.post(
    "/daily/reroll",
    {
      preHandler: authenticate,
      bodyLimit: 256,
      ...documented(
        {
          operationId: "rerollDailyTask",
          tag: "Economy",
          summary: "Swap one unfinished task for another of its tier",
          description: "Once a day. The new task counts only matches finished after the swap.",
          body: dailyRerollSchema,
          response: "DailyTasks",
          auth: "bearer",
          errors: {
            ...protectedErrors,
            ...readErrors,
            400: ["VALIDATION_ERROR"],
            409: ["DAILY_REROLL_USED", "DAILY_TASK_DONE"],
            429: ["RATE_LIMITED"],
          },
        },
        { rateLimit: { max: 20, timeWindow: "1 minute" } },
      ),
    },
    async (request) => {
      const userId = owner(request.authUserId);
      const { tier } = parseInput(dailyRerollSchema, request.body);
      return { daily: await getRewards().rerollDaily(userId, tier) };
    },
  );
}
