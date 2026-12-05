import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { documented, hiddenRest, protectedErrors } from "../openapi/contract";
import { parseInput } from "../validation/parseRequest";
import { AuthError } from "../auth/authErrors";
import { accessTokenPreHandler } from "../auth/authMiddleware";
import type { AccountAccessLoader } from "../auth/accountAccess";
import { readAuthConfig } from "../auth/config";
import { TokenService } from "../auth/tokens";
import { EssenceRepository } from "../repositories/essenceRepository";
import { EssenceService } from "../services/essenceService";
import { PaymentRepository } from "../repositories/paymentRepository";
import { PaymentService, paymentOrderNotFound, paymentsDisabled } from "../services/paymentService";
import { readPaymentsConfig, type PaymentsConfig } from "../payments/config";
import { TestPaymentProvider } from "../payments/testProvider";
import { PaddlePaymentProvider, paddleSdkApi } from "../payments/paddleProvider";
import type { PaymentProvider } from "../payments/provider";
import { bearerToken } from "../auth/bearer";
import { essenceCatalog, findPack } from "../payments/catalog";
import { registerApiErrorHandler } from "./apiErrorHandler";

export const checkoutSchema = z.object({ packId: z.string().min(1).max(32) }).strict();
export const orderParamsSchema = z.object({ orderId: z.string().uuid() }).strict();

/** The largest webhook body accepted; provider events are a few kilobytes. */
const WEBHOOK_BODY_LIMIT = 256 * 1024;

export interface PaymentRouteOptions {
  config?: PaymentsConfig;
  loadAccount?: AccountAccessLoader;
  essence?: EssenceService;
  /** Tests pass a service built on in-memory repositories. */
  payments?: PaymentService;
  /** The sandbox pages need the test provider itself to sign their webhooks. */
  testProvider?: TestPaymentProvider;
}

/**
 * Buying essence for real money (docs/payments.md). Off unless PAYMENTS_ENABLED=true: then
 * every route here but the public price list answers 404 PAYMENTS_DISABLED and nothing touches the database.
 */
export async function paymentRoutes(
  server: FastifyInstance,
  options: PaymentRouteOptions = {},
): Promise<void> {
  const config = options.config ?? readPaymentsConfig();
  server.decorateRequest("authUserId", null);
  let tokens: TokenService | undefined;
  const authenticate = accessTokenPreHandler(
    () => (tokens ??= new TokenService(readAuthConfig())),
    options.loadAccount,
  );

  let testProvider = options.testProvider;
  let payments = options.payments;
  const getPayments = (): PaymentService => {
    if (!config.enabled) throw paymentsDisabled();
    if (payments) return payments;
    let provider: PaymentProvider | undefined;
    if (config.provider === "test")
      provider = testProvider ??= new TestPaymentProvider(config.webhookSecret, config.publicApiUrl);
    else if (config.provider === "paddle" && config.paddle)
      provider = new PaddlePaymentProvider(
        config.webhookSecret,
        paddleSdkApi(config.paddle),
        config.paddle,
      );
    if (!provider) throw paymentsDisabled();
    payments = new PaymentService(
      new PaymentRepository(),
      options.essence ?? new EssenceService(new EssenceRepository()),
      provider,
      {
        priceIds: config.priceIds,
        returnUrl: config.returnUrl,
        firstPurchaseBonus: config.firstPurchaseBonus,
      },
      server.log,
    );
    return payments;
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
    "/payments/catalog",
    documented(
      {
        operationId: "getEssenceCatalog",
        tag: "Economy",
        summary: "Return the public price list of essence packs",
        description:
          "The packs and their prices in minor units (cents) of `currency`, for the public pricing page. Answers even while buying essence is off; `available` says whether it is on.",
        response: "EssenceCatalog",
        errors: { 429: ["RATE_LIMITED"] },
      },
      { rateLimit: { max: 60, timeWindow: "1 minute" } },
    ),
    async () => ({ catalog: essenceCatalog(config.enabled) }),
  );

  server.get(
    "/payments/packs",
    documented(
      {
      operationId: "getEssencePacks",
      tag: "Economy",
      summary: "Return the essence packs sold for real money",
      description:
        "Prices are in minor units (cents) of `currency`; the provider's checkout may show them converted to the buyer's currency, with tax (`localizedPrice`, when the provider can tell). `checkout` holds what the browser needs to open the provider's overlay. With a bearer token, `firstPurchaseBonus` says whether your next order is doubled. 404 PAYMENTS_DISABLED while buying essence is off.",
        response: "EssencePacks",
        auth: "optionalBearer",
        errors: { 401: ["UNAUTHORIZED"], 404: ["PAYMENTS_DISABLED"], 429: ["RATE_LIMITED"] },
      },
      { rateLimit: { max: 30, timeWindow: "1 minute" } },
    ),
    async (request) => {
      const service = getPayments();
      const token = bearerToken(request.headers.authorization, false);
      const userId = token
        ? (tokens ??= new TokenService(readAuthConfig())).verifyAccessToken(token).sub
        : null;
      return { payments: await service.packs(userId, clientIp(request)) };
    },
  );

  server.post(
    "/payments/checkout",
    {
      preHandler: async (request) => {
        getPayments();
        await authenticate(request);
      },
      bodyLimit: 1024,
      ...documented(
        {
          operationId: "startEssenceCheckout",
          tag: "Economy",
          summary: "Start buying an essence pack",
          description:
            "Creates a pending order and returns the provider's hosted checkout URL. Essence is credited only when the provider's webhook confirms payment; poll GET /payments/orders/{orderId} or the wallet.",
          body: checkoutSchema,
          response: "EssenceCheckout",
          auth: "bearer",
          errors: {
            ...protectedErrors,
            400: ["VALIDATION_ERROR"],
            404: ["PAYMENTS_DISABLED", "PAYMENT_PACK_NOT_FOUND"],
            429: ["RATE_LIMITED"],
          },
        },
        { rateLimit: { max: 10, timeWindow: "1 minute" } },
      ),
    },
    async (request) => {
      if (!request.authUserId) throw new AuthError("UNAUTHORIZED");
      const { packId } = parseInput(checkoutSchema, request.body);
      return { checkout: await getPayments().startCheckout(request.authUserId, packId) };
    },
  );

  server.get(
    "/payments/orders/:orderId",
    {
      preHandler: async (request) => {
        getPayments();
        await authenticate(request);
      },
      ...documented({
        operationId: "getEssenceOrder",
        tag: "Economy",
        summary: "Return one of your essence orders",
        description:
          "`status` is PENDING until the provider confirms payment, then PAID (essence credited), or REFUNDED / FAILED.",
        params: orderParamsSchema,
        response: "EssenceOrder",
        auth: "bearer",
        errors: {
          ...protectedErrors,
          400: ["VALIDATION_ERROR"],
          404: ["PAYMENTS_DISABLED", "PAYMENT_ORDER_NOT_FOUND"],
        },
      }),
    },
    async (request) => {
      if (!request.authUserId) throw new AuthError("UNAUTHORIZED");
      const { orderId } = parseInput(orderParamsSchema, request.params);
      return { order: await getPayments().order(request.authUserId, orderId) };
    },
  );

  // The signature covers the exact bytes the provider sent, so this route keeps the raw body.
  await server.register(async (webhook) => {
    webhook.removeAllContentTypeParsers();
    webhook.addContentTypeParser(
      "*",
      { parseAs: "string", bodyLimit: WEBHOOK_BODY_LIMIT },
      (_request, body, done) => done(null, body),
    );
    webhook.post(
      "/payments/webhook",
      documented({
        operationId: "receivePaymentWebhook",
        tag: "Economy",
        summary: "Receive a payment provider's webhook",
        description:
          "Called by the payment provider, not by players. The signature header is checked over the raw body; each provider event is applied once, so redeliveries answer 200 with `outcome: duplicate`.",
        response: "PaymentWebhookReceipt",
        errors: {
          400: ["WEBHOOK_SIGNATURE_INVALID", "VALIDATION_ERROR"],
          404: ["PAYMENTS_DISABLED"],
          503: ["DATABASE_UNAVAILABLE"],
        },
      }),
      async (request) => {
        const service = getPayments();
        const raw = typeof request.body === "string" ? request.body : "";
        const result = await service.handleWebhook(raw, request.headers);
        return { webhook: { outcome: result.outcome } };
      },
    );
  });

  if (config.enabled && config.provider === "test") {
    const returnUrl = config.returnUrl;
    await server.register(async (sandbox) => {
      // The sandbox buttons post empty HTML forms.
      sandbox.removeAllContentTypeParsers();
      sandbox.addContentTypeParser("*", { parseAs: "string", bodyLimit: 1024 }, (_r, _b, done) =>
        done(null, null),
      );
      registerSandbox(sandbox, getPayments, returnUrl, () => {
        getPayments();
        return testProvider!;
      });
    });
  }
}

/** The buyer's address for price localization only; never trusted for anything else. */
function clientIp(request: { headers: Record<string, unknown>; ip: string }): string {
  const forwarded = request.headers["x-forwarded-for"];
  const first = typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : undefined;
  return first || request.ip;
}

/**
 * The test provider's hosted checkout, served by this server. Development and tests only:
 * readPaymentsConfig refuses PAYMENTS_PROVIDER=test in production.
 */
function registerSandbox(
  server: FastifyInstance,
  getPayments: () => PaymentService,
  returnUrl: string,
  getProvider: () => TestPaymentProvider,
) {
  const lookup = async (orderId: string) => {
    const { orderId: id } = parseInput(orderParamsSchema, { orderId });
    const order = await new PaymentRepository().findOrder(id);
    if (!order || order.provider !== "test") throw paymentOrderNotFound();
    return order;
  };

  server.get("/payments/sandbox/:orderId", hiddenRest, async (request, reply) => {
    const order = await lookup((request.params as { orderId: string }).orderId);
    const pack = findPack(order.packId);
    const price = `${(order.amountMinor / 100).toFixed(2)} ${order.currency}`;
    reply.type("text/html; charset=utf-8");
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>FATE sandbox checkout</title>
<style>body{font-family:system-ui;background:#16130f;color:#eadfca;display:grid;place-items:center;min-height:100vh;margin:0}
main{border:1px solid #6b5a3a;padding:24px 28px;max-width:360px}button{font:inherit;padding:8px 14px;margin-right:8px;cursor:pointer}
small{color:#a99c80}</style></head><body><main>
<h1>Sandbox checkout</h1><p>${pack?.essence ?? order.essence} essence — ${price}</p>
<p><small>Test provider: no real money moves. Order ${order.id}, status ${order.status}.</small></p>
<form method="post" action="${order.id}/pay" style="display:inline"><button>Pay</button></form>
<form method="post" action="${order.id}/refund" style="display:inline"><button>Refund</button></form>
<form method="post" action="${order.id}/fail" style="display:inline"><button>Fail</button></form>
</main></body></html>`;
  });

  for (const [action, type] of [
    ["pay", "payment.paid"],
    ["refund", "payment.refunded"],
    ["fail", "payment.failed"],
  ] as const) {
    server.post(`/payments/sandbox/:orderId/${action}`, hiddenRest, async (request, reply) => {
      const order = await lookup((request.params as { orderId: string }).orderId);
      const signed = getProvider().signedEvent(type, {
        orderId: order.id,
        transactionId: order.providerTransactionId ?? `test_txn_${order.id}`,
      });
      await getPayments().handleWebhook(signed.rawBody, signed.headers);
      return reply.code(303).redirect(returnUrl.replace("{orderId}", order.id));
    });
  }
}
