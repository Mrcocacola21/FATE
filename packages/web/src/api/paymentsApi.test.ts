import assert from "node:assert/strict";
import test from "node:test";
import { parseEssenceCheckout, parseEssenceOrder, parseEssencePacks } from "./paymentsApi";

test("essence packs, checkouts and orders are read defensively", () => {
  const pack = { id: "essence-1200", essence: 1200, bonus: 200, amountMinor: 999, currency: "USD" };
  assert.deepEqual(
    parseEssencePacks({ payments: { provider: "test", packs: [pack, { id: "x", essence: -1 }] } }),
    [pack],
  );
  assert.throws(() => parseEssencePacks({ payments: {} }));

  assert.deepEqual(
    parseEssenceCheckout({ checkout: { orderId: "o", url: "https://pay.example/c", provider: "test" } }),
    { orderId: "o", url: "https://pay.example/c", provider: "test" },
  );
  // Only an http(s) checkout is ever opened.
  assert.throws(() =>
    parseEssenceCheckout({ checkout: { orderId: "o", url: "javascript:alert(1)", provider: "test" } }),
  );

  const order = { id: "o", packId: "essence-500", essence: 500, status: "PAID" };
  assert.deepEqual(parseEssenceOrder({ order: { ...order, amountMinor: 499 } }), order);
  assert.throws(() => parseEssenceOrder({ order: { ...order, status: "LOST" } }));
});
