import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { registerQueryValidation } from "../validation/queryValidation";
import { paymentRoutes } from "../routes/paymentRoutes";
import { TokenService } from "../auth/tokens";
import { readAuthConfig } from "../auth/config";
import { signPayload } from "../payments/testProvider";
import type { PaymentsConfig } from "../payments/config";
import { assertDocumentedResponse } from "./assertDocumentedResponse";
import { ALICE } from "./essenceTestSupport";
import { TEST_WEBHOOK_SECRET, paymentFixture } from "./paymentTestSupport";

const loadAccount = async (id: string) => ({ id, role: "USER" as const, blockedAt: null });

function withSecrets() {
  Object.assign(process.env, {
    JWT_ACCESS_SECRET: "payments-contract-access-secret-01234567890123456",
    JWT_REFRESH_SECRET: "payments-contract-refresh-secret-0123456789012345",
  });
  const tokens = new TokenService(readAuthConfig());
  return { authorization: `Bearer ${tokens.signAccessToken(ALICE)}` };
}

test("the public price list answers with payments off and on", async () => {
  for (const enabled of [false, true]) {
    const server = Fastify();
    registerQueryValidation(server);
    // The price list never reaches the provider, so an "on" config needs nothing else here.
    const config = (enabled ? { enabled: true } : { enabled: false }) as PaymentsConfig;
    await server.register(paymentRoutes, { prefix: "/api", config, loadAccount });
    try {
      const response = await server.inject({ url: "/api/payments/catalog" });
      assert.equal(response.statusCode, 200, response.body);
      assertDocumentedResponse("EssenceCatalog", response.json());
      const { catalog } = response.json();
      assert.equal(catalog.available, enabled);
      assert.equal(catalog.currency, "USD");
      assert.deepEqual(
        catalog.packs.map((pack: { id: string; amountMinor: number }) => [pack.id, pack.amountMinor]),
        [
          ["essence-1200", 299],
          ["essence-2200", 499],
          ["essence-4800", 999],
          ["essence-10000", 1999],
        ],
      );
    } finally {
      await server.close();
    }
  }
});

test("with payments off every payment route answers 404 PAYMENTS_DISABLED", async () => {
  const headers = withSecrets();
  const server = Fastify();
  registerQueryValidation(server);
  await server.register(paymentRoutes, { prefix: "/api", config: { enabled: false }, loadAccount });
  try {
    const calls = [
      server.inject({ url: "/api/payments/packs" }),
      server.inject({ method: "POST", url: "/api/payments/checkout", headers, payload: { packId: "essence-1200" } }),
      server.inject({ url: "/api/payments/orders/00000000-0000-4000-8000-000000000001", headers }),
      server.inject({ method: "POST", url: "/api/payments/webhook", payload: "{}", headers: { "content-type": "application/json" } }),
      server.inject({ url: "/api/payments/sandbox/00000000-0000-4000-8000-000000000001" }),
    ];
    const responses = await Promise.all(calls);
    for (const response of responses.slice(0, 4)) {
      assert.equal(response.statusCode, 404, response.body);
      assert.equal(response.json().error.code, "PAYMENTS_DISABLED");
    }
    assert.equal(responses[4]!.statusCode, 404, "no sandbox without the test provider");
  } finally {
    await server.close();
  }
});

test("packs, checkout, order polling and the signed webhook over HTTP", async () => {
  const headers = withSecrets();
  const fixture = paymentFixture();
  const server = Fastify();
  registerQueryValidation(server);
  await server.register(paymentRoutes, {
    prefix: "/api",
    loadAccount,
    payments: fixture.service,
    testProvider: fixture.provider,
    config: {
      enabled: true,
      provider: "test",
      webhookSecret: TEST_WEBHOOK_SECRET,
      priceIds: {},
      returnUrl: "http://localhost:5173/shop?payment={orderId}",
      publicApiUrl: "http://localhost:3000",
    },
  });
  try {
    const packs = await server.inject({ url: "/api/payments/packs" });
    assert.equal(packs.statusCode, 200);
    assertDocumentedResponse("EssencePacks", packs.json());
    assert.deepEqual(
      packs.json().payments.packs.map((pack: { essence: number }) => pack.essence),
      [1200, 2200, 4800, 10000],
    );

    const anonymous = await server.inject({ method: "POST", url: "/api/payments/checkout", payload: { packId: "essence-1200" } });
    assert.equal(anonymous.statusCode, 401);
    const unknown = await server.inject({ method: "POST", url: "/api/payments/checkout", headers, payload: { packId: "nope" } });
    assert.equal(unknown.json().error.code, "PAYMENT_PACK_NOT_FOUND");

    const checkout = await server.inject({ method: "POST", url: "/api/payments/checkout", headers, payload: { packId: "essence-4800" } });
    assert.equal(checkout.statusCode, 200, checkout.body);
    assertDocumentedResponse("EssenceCheckout", checkout.json());
    const { orderId } = checkout.json().checkout;

    const pending = await server.inject({ url: `/api/payments/orders/${orderId}`, headers });
    assertDocumentedResponse("EssenceOrder", pending.json());
    assert.equal(pending.json().order.status, "PENDING");

    // A forged webhook: refused, nothing credited.
    const forged = JSON.stringify({ id: "evt-x", type: "payment.paid", data: { orderId, transactionId: "t" } });
    const bad = await server.inject({
      method: "POST",
      url: "/api/payments/webhook",
      payload: forged,
      headers: { "content-type": "application/json", "fate-signature": signPayload("not-the-secret-0123456", forged, Date.now()) },
    });
    assert.equal(bad.statusCode, 400);
    assert.equal(bad.json().error.code, "WEBHOOK_SIGNATURE_INVALID");
    assert.equal(fixture.essence.balances()[ALICE], 0);

    // The real one, delivered twice: the raw body is verified byte for byte, applied once.
    const signed = fixture.provider.signedEvent("payment.paid", { orderId, transactionId: "txn-9" }, "evt-9");
    for (const expected of ["credited", "duplicate"]) {
      const delivered = await server.inject({
        method: "POST",
        url: "/api/payments/webhook",
        payload: signed.rawBody,
        headers: { "content-type": "application/json", ...(signed.headers as Record<string, string>) },
      });
      assert.equal(delivered.statusCode, 200, delivered.body);
      assertDocumentedResponse("PaymentWebhookReceipt", delivered.json());
      assert.equal(delivered.json().webhook.outcome, expected);
    }
    assert.equal(fixture.essence.balances()[ALICE], 4800);
    const paid = await server.inject({ url: `/api/payments/orders/${orderId}`, headers });
    assert.equal(paid.json().order.status, "PAID");
  } finally {
    await server.close();
  }
});
