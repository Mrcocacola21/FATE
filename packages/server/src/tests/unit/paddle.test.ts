import assert from "node:assert/strict";
import { test } from "node:test";
import { Paddle, WebhooksValidator } from "@paddle/paddle-node-sdk";
import { readPaymentsConfig } from "../../payments/config";
import {
  PaddlePaymentProvider,
  mapPaddleEvent,
  signPaddlePayload,
  verifyPaddleSignature,
  type PaddleApi,
} from "../../payments/paddleProvider";
import { PaymentService } from "../../services/paymentService";
import { ALICE, BOB, memoryEssence } from "../essenceTestSupport";
import { memoryPayments, quietLog } from "../paymentTestSupport";

const SECRET = "pdl_ntfset_test_secret_0123456789";
const PRICES = {
  "essence-1200": "pri_1200",
  "essence-2200": "pri_2200",
  "essence-4800": "pri_4800",
  "essence-10000": "pri_10000",
};

function fakePaddle() {
  const created: Array<{ priceId: string; customData: Record<string, string> }> = [];
  let failPreview = false;
  const api: PaddleApi = {
    async createTransaction(priceId, customData) {
      created.push({ priceId, customData });
      return { id: `txn_${created.length}`, checkoutUrl: null };
    },
    async previewPrices(priceIds) {
      if (failPreview) throw new Error("Paddle is down");
      return priceIds.map((priceId) => ({ priceId, formatted: `₴${priceId.slice(4)}` }));
    },
  };
  return { api, created, breakPreview: () => (failPreview = true) };
}

function paddleFixture(options: { firstPurchaseBonus?: boolean; localizedPrices?: boolean } = {}) {
  const essence = memoryEssence({ [ALICE]: 0, [BOB]: 0 });
  const payments = memoryPayments();
  const paddle = fakePaddle();
  const provider = new PaddlePaymentProvider(SECRET, paddle.api, {
    environment: "sandbox",
    clientToken: "test_client_token",
    localizedPrices: options.localizedPrices ?? false,
  });
  const log = quietLog();
  const service = new PaymentService(
    payments.repository,
    essence.service,
    provider,
    { priceIds: PRICES, returnUrl: "http://localhost:5173/shop?payment={orderId}", ...options },
    log,
  );
  let counter = 0;
  const send = (eventType: string, data: Record<string, unknown>) => {
    const rawBody = JSON.stringify({
      event_id: `evt_${++counter}`,
      event_type: eventType,
      occurred_at: new Date().toISOString(),
      notification_id: `ntf_${counter}`,
      data,
    });
    return service.handleWebhook(rawBody, {
      "paddle-signature": signPaddlePayload(SECRET, rawBody, Date.now()),
    });
  };
  const completed = (txn: string, orderId: string, userId = ALICE, priceId = "pri_1200") =>
    send("transaction.completed", {
      id: txn,
      status: "completed",
      custom_data: { orderId, userId },
      items: [{ price: { id: priceId }, quantity: 1 }],
    });
  const adjustment = (txn: string, fields: Record<string, unknown>) =>
    send("adjustment.updated", { id: `adj_${txn}`, transaction_id: txn, ...fields });
  return { essence, payments, paddle, service, log, send, completed, adjustment };
}

test("Paddle-Signature: our check agrees with the official SDK, rotation and staleness included", async () => {
  const body = JSON.stringify({ event_id: "evt_1", event_type: "transaction.completed", data: {} });
  const now = Date.now();
  const header = signPaddlePayload(SECRET, body, now);
  assert(verifyPaddleSignature(SECRET, body, header, now));
  new Paddle("pdl_sdbx_apikey_unused"); // installs the SDK's crypto runtime; makes no request
  assert(await new WebhooksValidator().isValidSignature(body, SECRET, header), "SDK agrees");
  // During secret rotation Paddle signs with both secrets.
  const old = signPaddlePayload("old-secret-0123456789abcdef", body, now).split(";")[1];
  assert(verifyPaddleSignature(SECRET, body, `${header.split(";")[0]};${old};${header.split(";")[1]}`, now));
  assert(!verifyPaddleSignature(SECRET, `${body} `, header, now));
  assert(!verifyPaddleSignature("another-secret-0123456789", body, header, now));
  assert(!verifyPaddleSignature(SECRET, body, header, now + 301_000));
  assert(!verifyPaddleSignature(SECRET, body, "ts=abc;h1=00", now));
});

test("Paddle events map to paid, refunded, chargeback and review", () => {
  const paid = mapPaddleEvent("evt", "transaction.completed", {
    id: "txn_1",
    custom_data: { orderId: "o", userId: "u" },
    items: [{ price: { id: "pri_1" } }],
  });
  assert.deepEqual(
    { ...paid },
    { eventId: "evt", type: "transaction.completed", kind: "paid", orderId: "o", userId: "u", transactionId: "txn_1", priceId: "pri_1" },
  );
  const kind = (data: Record<string, unknown>) => mapPaddleEvent("e", "adjustment.updated", data).kind;
  assert.equal(kind({ action: "refund", status: "pending_approval", type: "full" }), "other");
  assert.equal(kind({ action: "refund", status: "approved", type: "full" }), "refunded");
  assert.equal(kind({ action: "refund", status: "rejected", type: "full" }), "other");
  assert.equal(kind({ action: "refund", status: "approved", type: "partial" }), "review");
  assert.equal(kind({ action: "chargeback", status: "approved" }), "chargeback");
  assert.equal(kind({ action: "chargeback_reverse", status: "approved" }), "review");
  assert.equal(mapPaddleEvent("e", "transaction.canceled", { id: "t" }).kind, "failed");
  assert.equal(mapPaddleEvent("e", "transaction.payment_failed", { id: "t" }).kind, "other");
  assert.equal(mapPaddleEvent("e", "customer.created", {}).kind, "other");
});

test("Paddle checkout: a server-made transaction carrying the order and user; the overlay opens it", async () => {
  const { service, paddle, payments } = paddleFixture();
  const checkout = await service.startCheckout(ALICE, "essence-4800");
  assert.deepEqual(paddle.created, [
    { priceId: "pri_4800", customData: { orderId: checkout.orderId, userId: ALICE } },
  ]);
  assert.equal(checkout.transactionId, "txn_1");
  assert.equal(checkout.provider, "paddle");
  assert.equal(payments.orders()[0]!.providerTransactionId, "txn_1");
  const packs = await service.packs(ALICE, "203.0.113.7");
  assert.deepEqual(packs.checkout, { environment: "sandbox", clientToken: "test_client_token" });
  assert.equal(packs.packs[0]!.localizedPrice, null, "localized prices are off by default");
});

test("Paddle webhooks: credit once, refuse a mismatched user or price, refund and chargeback", async () => {
  const { service, essence, completed, adjustment, payments } = paddleFixture();
  const a = await service.startCheckout(ALICE, "essence-1200");
  assert.equal((await completed("txn_1", a.orderId, BOB)).outcome, "rejected", "custom_data user differs");
  assert.equal((await completed("txn_1", a.orderId, ALICE, "pri_10000")).outcome, "rejected", "price differs");
  assert.equal(essence.balances()[ALICE], 0);
  assert.equal((await completed("txn_1", a.orderId)).outcome, "credited");
  assert.equal((await completed("txn_1", a.orderId)).outcome, "ignored", "a second completed event");
  assert.equal(essence.balances()[ALICE], 1200);

  assert.equal((await adjustment("txn_1", { action: "refund", status: "pending_approval", type: "full" })).outcome, "ignored");
  assert.equal(essence.balances()[ALICE], 1200, "a refund waiting for approval moves nothing");
  assert.equal((await adjustment("txn_1", { action: "refund", status: "approved", type: "full" })).outcome, "refunded");
  assert.equal(essence.balances()[ALICE], 0);

  const b = await service.startCheckout(ALICE, "essence-1200");
  await completed("txn_2", b.orderId);
  assert.equal((await adjustment("txn_2", { action: "refund", status: "approved", type: "partial" })).outcome, "review");
  assert.equal(essence.balances()[ALICE], 1200, "a partial refund is left to a human");
  assert.equal((await adjustment("txn_2", { action: "chargeback", status: "approved" })).outcome, "refunded");
  assert.equal(essence.balances()[ALICE], 0);
  assert.equal(payments.orders().find((o) => o.id === b.orderId)!.chargeback, true);
});

test("first-purchase bonus: off by default; when on, only a player's first paid order is doubled", async () => {
  const off = paddleFixture();
  const plain = await off.service.startCheckout(ALICE, "essence-1200");
  await off.completed("txn_1", plain.orderId);
  assert.equal(off.essence.balances()[ALICE], 1200);
  assert.equal((await off.service.packs(BOB)).firstPurchaseBonus, false);

  const on = paddleFixture({ firstPurchaseBonus: true });
  assert.equal((await on.service.packs(ALICE)).firstPurchaseBonus, true);
  const first = await on.service.startCheckout(ALICE, "essence-1200");
  const second = await on.service.startCheckout(ALICE, "essence-1200");
  await on.completed("txn_1", first.orderId);
  await on.completed("txn_2", second.orderId);
  assert.equal(on.essence.balances()[ALICE], 2400 + 1200);
  assert.equal((await on.service.order(ALICE, first.orderId)).essence, 2400);
  assert.equal((await on.service.packs(ALICE)).firstPurchaseBonus, false);
  // A refund takes back what was credited, bonus included.
  await on.adjustment("txn_1", { action: "refund", status: "approved", type: "full" });
  assert.equal(on.essence.balances()[ALICE], 1200);
});

test("localized prices come from Paddle's pricing preview and fall back quietly", async () => {
  const { service, paddle } = paddleFixture({ localizedPrices: true });
  const packs = await service.packs(null, "203.0.113.7");
  assert.equal(packs.packs.find((p) => p.id === "essence-2200")!.localizedPrice, "₴2200");
  paddle.breakPreview();
  const fallback = await service.packs(null, "203.0.113.7");
  assert(fallback.packs.every((p) => p.localizedPrice === null));
});

test("Paddle configuration: keys required and matching the environment", () => {
  const base = {
    PAYMENTS_ENABLED: "true",
    PAYMENTS_PROVIDER: "paddle",
    PAYMENTS_WEBHOOK_SECRET: SECRET,
    PAYMENTS_PRICE_IDS: Object.entries(PRICES).map(([pack, price]) => `${pack}=${price}`).join(","),
  };
  assert.throws(() => readPaymentsConfig(base), /PADDLE_API_KEY/);
  assert.throws(
    () => readPaymentsConfig({ ...base, PADDLE_API_KEY: "pdl_live_apikey_x", PADDLE_CLIENT_TOKEN: "test_x" }),
    /must both belong/,
  );
  assert.throws(
    () => readPaymentsConfig({ ...base, PAYMENTS_PRICE_IDS: "essence-1200=pri_1", PADDLE_API_KEY: "pdl_sdbx_apikey_x", PADDLE_CLIENT_TOKEN: "test_x" }),
    /missing essence-2200/,
  );
  const config = readPaymentsConfig({
    ...base,
    PADDLE_API_KEY: "pdl_sdbx_apikey_x",
    PADDLE_CLIENT_TOKEN: "test_x",
    PAYMENTS_FIRST_PURCHASE_BONUS: "true",
  });
  assert(config.enabled);
  assert.equal(config.paddle?.environment, "sandbox");
  assert.equal(config.firstPurchaseBonus, true);
  assert.equal(config.paddle?.localizedPrices, false);
});
