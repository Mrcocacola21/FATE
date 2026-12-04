import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { configureTestDatabase } from "./testDatabase";

/**
 * Buying essence against real PostgreSQL, end to end through the HTTP API and the test
 * provider: checkout, the sandbox «Pay» button, racing webhook redeliveries, refund debit.
 */
async function run() {
  configureTestDatabase();
  const secret = "payments-integration-webhook-secret-0123";
  Object.assign(process.env, {
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    WEB_ORIGIN: "http://localhost:5173",
    JWT_ACCESS_SECRET: "payments-integration-access-012345678901234567890",
    JWT_REFRESH_SECRET: "payments-integration-refresh-01234567890123456789",
    PAYMENTS_ENABLED: "true",
    PAYMENTS_PROVIDER: "test",
    PAYMENTS_WEBHOOK_SECRET: secret,
  });
  const [{ PrismaClient }, { buildServer }, { TestPaymentProvider }, essenceModule, essenceRepo] =
    await Promise.all([
      import("@prisma/client"),
      import("../index"),
      import("../payments/testProvider"),
      import("../services/essenceService"),
      import("../repositories/essenceRepository"),
    ]);
  const database = new PrismaClient();
  const server = await buildServer();
  const provider = new TestPaymentProvider(secret, "http://localhost:3000");
  const essence = new essenceModule.EssenceService(new essenceRepo.EssenceRepository(database));
  const suffix = randomUUID().slice(0, 6);
  const email = `payments-${suffix}@example.test`;
  let userId = "";
  try {
    const registered = await server.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email, username: `Payer_${suffix}`, password: "payments test password" },
    });
    assert.equal(registered.statusCode, 201, registered.body);
    userId = registered.json().user.id;
    const headers = { authorization: `Bearer ${registered.json().accessToken}` };
    const balance = async () =>
      (await server.inject({ url: "/api/profile/essence", headers })).json().essence.balance;
    const checkout = async (packId: string) => {
      const response = await server.inject({
        method: "POST",
        url: "/api/payments/checkout",
        headers,
        payload: { packId },
      });
      assert.equal(response.statusCode, 200, response.body);
      return response.json().checkout as { orderId: string; url: string };
    };
    const webhook = (signed: { rawBody: string; headers: Record<string, unknown> }) =>
      server.inject({
        method: "POST",
        url: "/api/payments/webhook",
        payload: signed.rawBody,
        headers: { "content-type": "application/json", ...(signed.headers as Record<string, string>) },
      });

    // The sandbox page and its «Pay» button: the browser's path through a hosted checkout.
    const first = await checkout("essence-1200");
    const page = await server.inject({ url: new URL(first.url).pathname });
    assert.equal(page.statusCode, 200);
    assert.match(page.body, /Sandbox checkout/);
    const pay = await server.inject({ method: "POST", url: `${new URL(first.url).pathname}/pay` });
    assert.equal(pay.statusCode, 303);
    assert.equal(pay.headers.location, `http://localhost:5173/shop?payment=${first.orderId}`);
    assert.equal(await balance(), 1200);
    const polled = await server.inject({ url: `/api/payments/orders/${first.orderId}`, headers });
    assert.equal(polled.json().order.status, "PAID");

    // Eight racing redeliveries of one event, plus a second event for the same order: one credit.
    const second = await checkout("essence-2200");
    const paid = provider.signedEvent("payment.paid", { orderId: second.orderId, transactionId: `txn-${suffix}` });
    const again = provider.signedEvent("payment.paid", { orderId: second.orderId, transactionId: `txn-${suffix}` });
    const deliveries = await Promise.all([...Array.from({ length: 8 }, () => webhook(paid)), webhook(again)]);
    assert(deliveries.every((response) => response.statusCode === 200), deliveries.map((r) => r.body).join());
    const outcomes = deliveries.map((response) => response.json().webhook.outcome);
    assert.equal(outcomes.filter((outcome) => outcome === "credited").length, 1, outcomes.join());
    assert.equal(await balance(), 3400);
    assert.equal(
      await database.essenceTransaction.count({ where: { userId, reason: "PURCHASE" } }),
      2,
    );
    assert.equal(await database.paymentEvent.count({ where: { orderId: second.orderId } }), 2);

    // A forged webhook: 400, nothing recorded.
    const forged = JSON.stringify({ id: "forged", type: "payment.refunded", data: { orderId: second.orderId } });
    const refused = await webhook({ rawBody: forged, headers: { "fate-signature": "t=1,v1=00" } });
    assert.equal(refused.statusCode, 400);
    assert.equal(await database.paymentEvent.count({ where: { eventId: "forged" } }), 0);

    // Spend most of it, then the 2200 order is charged back: 2200 owed, 2000 left to take.
    await essence.debit(userId, 1400, "SHOP_PURCHASE", essenceModule.essenceKey("SHOP_PURCHASE", userId, "test", "x"));
    const chargeback = await webhook(
      provider.signedEvent("payment.chargeback", { orderId: null, transactionId: `txn-${suffix}` }),
    );
    assert.equal(chargeback.json().webhook.outcome, "refunded");
    assert.equal(await balance(), 0);
    const order = await database.paymentOrder.findUniqueOrThrow({ where: { id: second.orderId } });
    assert.equal(order.status, "REFUNDED");
    assert.equal(order.chargeback, true);
    assert.equal(order.shortfall, 200);
    const refund = await database.essenceTransaction.findFirstOrThrow({ where: { userId, reason: "REFUND" } });
    assert.equal(refund.amount, -2000);
    assert.equal(refund.idempotencyKey, `refund:${userId}:${second.orderId}`);

    console.log("Payments PostgreSQL integration passed: sandbox checkout, idempotent webhooks, refund shortfall");
  } finally {
    if (userId) {
      await database.paymentEvent.deleteMany({ where: { order: { userId } } });
      await database.paymentOrder.deleteMany({ where: { userId } });
    }
    await database.user.deleteMany({ where: { email } });
    await server.close();
    await database.$disconnect();
  }
}
run().catch((error) => {
  console.error(error);
  process.exit(1);
});
