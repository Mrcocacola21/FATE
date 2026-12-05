import assert from "node:assert/strict";
import test from "node:test";
import {
  parseEssenceCatalog,
  parseEssenceCheckout,
  parseEssenceOrder,
  parseEssencePacks,
} from "./paymentsApi";

test("essence packs, checkouts and orders are read defensively", () => {
  const pack = { id: "essence-2200", essence: 2200, bonus: 200, amountMinor: 499, currency: "USD" };
  assert.deepEqual(
    parseEssencePacks({
      payments: { provider: "test", checkout: null, packs: [pack, { id: "x", essence: -1 }] },
    }),
    {
      provider: "test",
      checkout: null,
      firstPurchaseBonus: false,
      packs: [{ ...pack, localizedPrice: null }],
    },
  );
  const paddle = parseEssencePacks({
    payments: {
      provider: "paddle",
      checkout: { environment: "sandbox", clientToken: "test_abc" },
      firstPurchaseBonus: true,
      packs: [{ ...pack, localizedPrice: "₴199.00" }],
    },
  });
  assert.deepEqual(paddle.checkout, { environment: "sandbox", clientToken: "test_abc" });
  assert.equal(paddle.firstPurchaseBonus, true);
  assert.equal(paddle.packs[0]!.localizedPrice, "₴199.00");
  assert.throws(() => parseEssencePacks({ payments: {} }));

  assert.deepEqual(
    parseEssenceCheckout({
      checkout: { orderId: "o", url: "https://pay.example/c", provider: "test" },
    }),
    { orderId: "o", url: "https://pay.example/c", transactionId: null, provider: "test" },
  );
  assert.deepEqual(
    parseEssenceCheckout({
      checkout: { orderId: "o", url: null, transactionId: "txn_1", provider: "paddle" },
    }),
    { orderId: "o", url: null, transactionId: "txn_1", provider: "paddle" },
  );
  assert.throws(() =>
    parseEssenceCheckout({
      checkout: { orderId: "o", url: null, transactionId: null, provider: "paddle" },
    }),
  );
  // Only an http(s) checkout is ever opened.
  assert.throws(() =>
    parseEssenceCheckout({
      checkout: { orderId: "o", url: "javascript:alert(1)", provider: "test" },
    }),
  );

  const order = { id: "o", packId: "essence-500", essence: 500, status: "PAID" };
  assert.deepEqual(parseEssenceOrder({ order: { ...order, amountMinor: 499 } }), order);
  assert.throws(() => parseEssenceOrder({ order: { ...order, status: "LOST" } }));
});

test("the public price list is read defensively", () => {
  const pack = { id: "essence-2200", essence: 2200, bonus: 200, amountMinor: 499, currency: "USD" };
  const catalog = parseEssenceCatalog({
    catalog: { available: false, currency: "USD", packs: [pack, { id: "broken" }] },
  });
  assert.equal(catalog.available, false);
  assert.deepEqual(catalog.packs, [{ ...pack, localizedPrice: null }]);
  assert.throws(() => parseEssenceCatalog({ catalog: { packs: [] } }));
  assert.throws(() => parseEssenceCatalog(null));
});
