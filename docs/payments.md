# Buying essence for real money

Players can top up «Есенція» (essence) with real money. There is only one currency: money buys
the same essence that matches, daily tasks and achievements pay out. Everything it buys is
cosmetic, so paying never affects play.

The feature is **off by default**. While `PAYMENTS_ENABLED` is unset or `false`, every payment
route answers `404 PAYMENTS_DISABLED` and nothing touches the payment tables. In the Shop, «+»
then shows the old «packs are coming later» note.

## How it works

```
Shop «+» → pack picker → POST /api/payments/checkout {packId}
        → PaymentOrder (PENDING) + provider hosted checkout URL → browser goes there
provider → POST /api/payments/webhook (signed)  → verify signature over the raw body
        → PaymentEvent recorded once per provider event id
        → paid:     EssenceService.credit(PURCHASE, key purchase:<userId>:<orderId>), order PAID
        → refunded / chargeback: EssenceService.debitUpTo(REFUND, key refund:<userId>:<orderId>), order REFUNDED
        → failed:   order FAILED
provider → back to /shop?payment=<orderId> → web polls GET /api/payments/orders/:orderId every 2 s,
        then refreshes the wallet and shows «+1 200»
```

- The browser never credits anything. Essence moves only on a webhook whose signature checks out.
- **Idempotency.** Each provider event id is stored once in `PaymentEvent`; a redelivery answers
  `200 {outcome: "duplicate"}`. Each order is credited at most once: the order row is locked,
  only a `PENDING`/`FAILED` order can be credited, and the ledger key `purchase:<userId>:<orderId>`
  is unique.
- **Logging.** Every webhook is a `PaymentEvent` row with type and outcome (`credited`,
  `refunded`, `failed`, `ignored`, `unknown-order`), plus a `payments:webhook` log line. Refused
  signatures are logged as warnings and not stored. No card or address data is kept.

### Refunds and chargebacks

The balance never goes negative, because the database CHECK `essence >= 0` stays. A refund or
chargeback takes back as much of the pack's essence as the player still has. Whatever was
already spent is recorded on the order as `PaymentOrder.shortfall`, and the server logs a
`payments:review` warning. Chargebacks are also marked `chargeback = true`.

To find orders that need a look:

```sql
SELECT id, "userId", "packId", shortfall, chargeback, "refundedAt"
FROM "PaymentOrder" WHERE status = 'REFUNDED' AND (shortfall > 0 OR chargeback);
```

What to do about them is your call: nothing, a warning, or blocking the account from the admin
panel. Cosmetics bought with that essence are kept. If a refund arrives before the payment
webhook (out-of-order delivery), the order becomes `REFUNDED` and the later `paid` event is
ignored, so nothing is credited.

## Packs

Packs are defined in `packages/server/src/payments/catalog.ts`:

| Pack id        | Essence | Bonus      | Price  |
| -------------- | ------- | ---------- | ------ |
| `essence-500`  | 500     | —          | $4.99  |
| `essence-1200` | 1 200   | +200 (20%) | $9.99  |
| `essence-2600` | 2 600   | +600 (30%) | $19.99 |
| `essence-6000` | 6 000   | +2000 (50%)| $39.99 |

The price in the catalog is what the picker shows. Create **the same prices** in the provider
dashboard. The provider's checkout may convert to the buyer's currency and add tax.

## Environment (Render)

| Variable                  | Meaning                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `PAYMENTS_ENABLED`        | `true` turns buying essence on. Anything else keeps it off.                                    |
| `PAYMENTS_PROVIDER`       | Which adapter to use. Only `test` exists until a provider is chosen. `test` is refused when `NODE_ENV=production`. |
| `PAYMENTS_WEBHOOK_SECRET` | The webhook signing secret from the provider dashboard (16+ characters).                       |
| `PAYMENTS_PRICE_IDS`      | `essence-500=<price id>,essence-1200=<price id>,essence-2600=<price id>,essence-6000=<price id>`. Required for a real provider. |
| `PAYMENTS_RETURN_URL`     | Optional. Where checkout returns. Default: `${WEB_ORIGIN}/shop?payment={orderId}`.             |
| `PAYMENTS_PUBLIC_API_URL` | Test provider only: this server's public URL for the sandbox checkout page. Default `http://localhost:$PORT`. |

With `NODE_ENV=production` the server refuses to start if payments are on but misconfigured.
Deploy the migration `20261204135418_essence_payments` (`start:deploy` runs it) before switching
the flag on.

## Provider dashboard checklist

Do this in the provider's **sandbox / test mode** first, then again in live mode.

1. Create one product, «FATE Essence», with four one-time prices matching the table above.
   Note each price id.
2. Add a webhook (notification destination):
   - URL: `https://<render-host>/api/payments/webhook`
   - Events: payment completed/paid, refunded (full), chargeback/dispute, payment failed.
     The adapter maps them to `paid`, `refunded`, `chargeback` and `failed`.
   - Copy the signing secret → `PAYMENTS_WEBHOOK_SECRET`.
3. Allow-list the web origin (`WEB_ORIGIN`) as a checkout/return domain if the provider asks.
   Set the success URL to `PAYMENTS_RETURN_URL`.
4. In Render, set the variables above and redeploy with `PAYMENTS_ENABLED=true`.
5. Make a sandbox purchase. The Shop should show «+N» within seconds, and a `PaymentEvent` row
   should say `credited`. Refund it from the dashboard: the balance drops, and the order is
   `REFUNDED`.

The provider-specific steps (exact event names, API keys, overlay script) are added here with
the adapter once the provider is chosen.

## Local development and tests

The `test` provider is a full stand-in. Checkout opens a page served by this server
(`/api/payments/sandbox/:orderId`) with **Pay**, **Refund** and **Fail** buttons. Each button
sends a webhook signed with the real HMAC scheme (`fate-signature: t=<unix>,v1=<hex
HMAC-SHA256("<t>.<raw body>")>`, ±5 minutes) through the normal webhook path, then redirects
back to the Shop.

```bash
PAYMENTS_ENABLED=true PAYMENTS_PROVIDER=test PAYMENTS_WEBHOOK_SECRET=local-dev-webhook-secret \
  npm run dev
```

Tests:

- `packages/server/src/tests/unit/payments.test.ts`: config flag, signatures, idempotency, refund shortfall, out-of-order events.
- `packages/server/src/tests/payments.test.ts` (contract): disabled flag → 404, bad signature → 400, raw-body webhook, duplicates.
- `packages/server/src/tests/payments.integration.test.ts` (PostgreSQL): sandbox checkout, racing redeliveries, chargeback debit.

## Code map

- `packages/server/src/payments/`: catalog, config, `PaymentProvider` interface, test provider.
- `packages/server/src/services/paymentService.ts`: checkout, webhook application, order read.
- `packages/server/src/repositories/paymentRepository.ts`: `PaymentOrder`, `PaymentEvent`.
- `packages/server/src/routes/paymentRoutes.ts`: `/api/payments/*`; the webhook keeps the raw body.
- `packages/web/src/cosmetics/EssencePacks.tsx`: pack picker and the return dialog.

To add a provider, implement `PaymentProvider` (`createCheckout` and `verifyWebhook`), add its
name to `PAYMENT_PROVIDERS`, and construct it in `paymentRoutes.ts`.
