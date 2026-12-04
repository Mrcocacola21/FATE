import assert from "node:assert/strict";
import { test } from "node:test";
import { readPaymentsConfig } from "../../payments/config";
import { signPayload, verifySignature } from "../../payments/testProvider";
import { essenceKey } from "../../services/essenceService";
import { ALICE } from "../essenceTestSupport";
import { TEST_WEBHOOK_SECRET, paymentFixture } from "../paymentTestSupport";

test("payments are off unless PAYMENTS_ENABLED=true, and the test provider never runs in production", () => {
  assert.deepEqual(readPaymentsConfig({}), { enabled: false });
  assert.deepEqual(readPaymentsConfig({ PAYMENTS_ENABLED: "false" }), { enabled: false });
  assert.throws(() => readPaymentsConfig({ PAYMENTS_ENABLED: "yes" }), /PAYMENTS_ENABLED/);
  assert.throws(() => readPaymentsConfig({ PAYMENTS_ENABLED: "true" }), /PAYMENTS_WEBHOOK_SECRET/);
  assert.throws(
    () =>
      readPaymentsConfig({
        PAYMENTS_ENABLED: "true",
        PAYMENTS_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
        NODE_ENV: "production",
      }),
    /test is for local development/,
  );
  const config = readPaymentsConfig({
    PAYMENTS_ENABLED: "true",
    PAYMENTS_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
  });
  assert(config.enabled);
  assert.equal(config.provider, "test");
  assert.equal(config.returnUrl, "http://localhost:5173/shop?payment={orderId}");
});

test("webhook signatures: right secret and fresh timestamp only", () => {
  const now = 1_800_000_000_000;
  const body = '{"id":"evt"}';
  const header = signPayload(TEST_WEBHOOK_SECRET, body, now);
  assert(verifySignature(TEST_WEBHOOK_SECRET, body, header, now));
  assert(!verifySignature(TEST_WEBHOOK_SECRET, `${body} `, header, now), "body changed");
  assert(!verifySignature("another-secret-0123456789abcdef", body, header, now), "wrong secret");
  assert(!verifySignature(TEST_WEBHOOK_SECRET, body, header, now + 301_000), "stale");
  assert(!verifySignature(TEST_WEBHOOK_SECRET, body, "t=1,v1=zz", now), "malformed");
});

test("a bad signature is refused before anything is recorded", async () => {
  const { service, payments, essence } = paymentFixture();
  const { orderId } = await service.startCheckout(ALICE, "essence-1200");
  const forged = JSON.stringify({ id: "evt-1", type: "payment.paid", data: { orderId, transactionId: "t" } });
  await assert.rejects(
    service.handleWebhook(forged, { "fate-signature": signPayload("wrong-secret-0123456789", forged, Date.now()) }),
    { code: "WEBHOOK_SIGNATURE_INVALID" },
  );
  await assert.rejects(service.handleWebhook(forged, {}), { code: "WEBHOOK_SIGNATURE_INVALID" });
  assert.equal(payments.events().length, 0);
  assert.equal(essence.balances()[ALICE], 0);
});

test("paid webhooks credit once per order, however often they arrive", async () => {
  const { service, provider, payments, essence } = paymentFixture();
  const checkout = await service.startCheckout(ALICE, "essence-2200");
  assert.match(checkout.url ?? "", /\/api\/payments\/sandbox\//);
  assert.equal((await service.order(ALICE, checkout.orderId)).status, "PENDING");

  const paid = provider.signedEvent("payment.paid", { orderId: checkout.orderId, transactionId: "txn-1" }, "evt-paid");
  const results = await Promise.all([1, 2, 3].map(() => service.handleWebhook(paid.rawBody, paid.headers)));
  assert.deepEqual(results.map((r) => r.outcome).sort(), ["credited", "duplicate", "duplicate"]);
  // A second, different "paid" event for the same order is logged and ignored.
  const again = provider.signedEvent("payment.paid", { orderId: checkout.orderId, transactionId: "txn-1" });
  assert.equal((await service.handleWebhook(again.rawBody, again.headers)).outcome, "ignored");

  assert.equal(essence.balances()[ALICE], 2200);
  const credit = essence.ledger().filter((row) => row.reason === "PURCHASE");
  assert.equal(credit.length, 1);
  assert.equal(credit[0]!.idempotencyKey, essenceKey("PURCHASE", ALICE, checkout.orderId));
  const order = await service.order(ALICE, checkout.orderId);
  assert.equal(order.status, "PAID");
  assert.equal(payments.events().length, 2);
  assert.deepEqual(payments.events().map((e) => e.outcome), ["credited", "ignored"]);
  await assert.rejects(service.order("00000000-0000-4000-8000-00000000000b", checkout.orderId), {
    code: "PAYMENT_ORDER_NOT_FOUND",
  });
});

test("a refund takes the essence back; spent essence is recorded as a shortfall, never a negative balance", async () => {
  const { service, provider, payments, essence, log } = paymentFixture({ [ALICE]: 100 });
  const send = (type: string, orderId: string) => {
    const event = provider.signedEvent(type, { orderId, transactionId: `txn-${orderId}` });
    return service.handleWebhook(event.rawBody, event.headers);
  };

  const whole = await service.startCheckout(ALICE, "essence-1200");
  await send("payment.paid", whole.orderId);
  assert.equal(essence.balances()[ALICE], 1300);
  assert.equal((await send("payment.refunded", whole.orderId)).outcome, "refunded");
  assert.equal(essence.balances()[ALICE], 100);
  assert.equal(payments.orders().find((o) => o.id === whole.orderId)!.shortfall, 0);
  assert.equal((await send("payment.refunded", whole.orderId)).outcome, "ignored");
  assert.equal(essence.balances()[ALICE], 100);

  // Paid, then 1250 spent in the shop, then charged back: only 50 is left to take.
  const spent = await service.startCheckout(ALICE, "essence-1200");
  await send("payment.paid", spent.orderId);
  await essence.service.debit(ALICE, 1250, "SHOP_PURCHASE", essenceKey("SHOP_PURCHASE", ALICE, "dice", "amber"));
  assert.equal((await send("payment.chargeback", spent.orderId)).outcome, "refunded");
  assert.equal(essence.balances()[ALICE], 0);
  const order = payments.orders().find((o) => o.id === spent.orderId)!;
  assert.equal(order.status, "REFUNDED");
  assert.equal(order.chargeback, true);
  assert.equal(order.shortfall, 1150);
  assert(log.lines.some((line) => line.level === "warn" && line.details.shortfall === 1150));
  const refunds = essence.ledger().filter((row) => row.reason === "REFUND");
  assert.deepEqual(refunds.map((row) => row.amount), [-1200, -50]);
});

test("a refund that arrives before payment means the order is never credited", async () => {
  const { service, provider, essence } = paymentFixture();
  const { orderId } = await service.startCheckout(ALICE, "essence-1200");
  for (const type of ["payment.refunded", "payment.paid"]) {
    const event = provider.signedEvent(type, { orderId, transactionId: "late" });
    await service.handleWebhook(event.rawBody, event.headers);
  }
  assert.equal(essence.balances()[ALICE], 0);
  assert.equal((await service.order(ALICE, orderId)).status, "REFUNDED");
});

test("unknown packs, unknown orders and failed checkouts", async () => {
  const { service, provider, payments } = paymentFixture();
  await assert.rejects(service.startCheckout(ALICE, "essence-1"), { code: "PAYMENT_PACK_NOT_FOUND" });
  const stray = provider.signedEvent("payment.paid", {
    orderId: "00000000-0000-4000-8000-0000000000ff",
    transactionId: null,
  });
  assert.equal((await service.handleWebhook(stray.rawBody, stray.headers)).outcome, "unknown-order");
  const { orderId } = await service.startCheckout(ALICE, "essence-1200");
  const failed = provider.signedEvent("payment.failed", { orderId, transactionId: null });
  assert.equal((await service.handleWebhook(failed.rawBody, failed.headers)).outcome, "failed");
  assert.equal((await service.order(ALICE, orderId)).status, "FAILED");
  const other = provider.signedEvent("payment.something", { orderId, transactionId: null });
  assert.equal((await service.handleWebhook(other.rawBody, other.headers)).outcome, "ignored");
  assert.equal(payments.events().length, 3);
});
