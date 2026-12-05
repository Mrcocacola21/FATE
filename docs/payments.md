# Buying essence for real money

Players can top up «Есенція» (essence) with real money. There is only one currency: money buys
the same essence that matches, daily tasks and achievements pay out. Everything it buys is
cosmetic, so paying never affects play.

The provider is **Paddle Billing**, a merchant of record. Paddle sells to the player, collects
VAT and sales tax, and handles refunds, chargebacks and invoices. Paddle then pays you out.

The feature is **off by default**. While `PAYMENTS_ENABLED` is unset or `false`, every payment
route answers `404 PAYMENTS_DISABLED` and nothing touches the payment tables. In the Shop, «+»
then shows the old «packs are coming later» note.

## How it works

```
Shop «+» → pack picker (GET /api/payments/packs) → POST /api/payments/checkout {packId}
        → PaymentOrder (PENDING) → server creates a Paddle transaction for the pack's price,
          custom_data = {orderId, userId} (set server-side; the buyer cannot change it)
        → the browser opens that transaction in the Paddle.js overlay
Paddle → POST /api/payments/webhook (Paddle-Signature) → verify over the raw body
        → PaymentEvent recorded once per Paddle event_id
        → transaction.completed: custom_data.userId and the price must match the order,
          then EssenceService.credit(PURCHASE, key purchase:<userId>:<orderId>), order PAID
        → adjustment.* refund (approved, full) / chargeback: debit (REFUND), order REFUNDED
        → transaction.canceled: order FAILED
overlay "checkout.completed" → /shop?payment=<orderId> → the web polls the order every 2 s,
        then refreshes the wallet and shows «+2 200»
```

- The browser never credits anything. Essence moves only on a webhook whose signature checks out.
- **Idempotency.** Each Paddle `event_id` is stored once in `PaymentEvent`. A redelivery answers
  `200 {outcome: "duplicate"}`. Each order is credited at most once: the order row is locked,
  only a `PENDING`/`FAILED` order can be credited, and the ledger key `purchase:<userId>:<orderId>`
  is unique.
- **Logging.** Every webhook is a `PaymentEvent` row with type and outcome: `credited`,
  `refunded`, `failed`, `ignored`, `rejected`, `review` or `unknown-order`. It also gets a
  `payments:webhook` log line. `rejected`, `review` and `unknown-order` are logged as warnings.
  Refused signatures are logged and not stored. No card or address data is kept.
- **Signature.** The `Paddle-Signature` header looks like `ts=…;h1=…`, where `h1` is the
  HMAC-SHA256 of `"<ts>:<raw body>"` under the webhook secret. During secret rotation several
  `h1` values are accepted. The timestamp window is 5 minutes, not Paddle's suggested 5 seconds,
  because a Render free instance can take most of a minute to wake up. Replays inside the window
  change nothing.

### Refunds and chargebacks

The balance never goes negative, because the database CHECK `essence >= 0` stays.

- **Full refund (approved) or chargeback.** As much of the order's essence as the player still
  has is taken back. Whatever was already spent is recorded on the order as
  `PaymentOrder.shortfall`, and the server logs a `payments:review` warning. Chargebacks are also
  marked `chargeback = true`.
- **Refund still pending approval.** Nothing moves until Paddle approves it.
- **Partial refund, or a chargeback reversed in your favour.** Nothing moves. The webhook outcome
  is `review` (a warning in the logs), and you decide by hand.
- **Refund before payment.** If a refund arrives before the payment webhook (out-of-order
  delivery), the order becomes `REFUNDED`. The later payment is ignored, so nothing is credited.

To find orders that need a look:

```sql
SELECT id, "userId", "packId", essence, shortfall, chargeback, "refundedAt"
FROM "PaymentOrder" WHERE status = 'REFUNDED' AND (shortfall > 0 OR chargeback);
SELECT * FROM "PaymentEvent" WHERE outcome IN ('review', 'rejected', 'unknown-order');
```

Cosmetics bought with that essence are kept.

## Packs

Packs are defined in `packages/server/src/payments/catalog.ts`. The base rate is about 400
essence per dollar.

| Pack id         | Essence | Bonus        | Price  |
| --------------- | ------- | ------------ | ------ |
| `essence-1200`  | 1 200   | —            | $2.99  |
| `essence-2200`  | 2 200   | +200 (10%)   | $4.99  |
| `essence-4800`  | 4 800   | +800 (20%)   | $9.99  |
| `essence-10000` | 10 000  | +2000 (25%)  | $19.99 |

Keep the smallest pack at $2.99 or more. Below that, Paddle's fixed fee ($0.50 per transaction
plus 5%) eats most of the price. Create **the same prices** in Paddle. The picker shows the
catalog price unless localized prices are on (see below).

### Optional, off by default

- `PAYMENTS_FIRST_PURCHASE_BONUS=true`: a player's first paid order credits double essence. The
  picker shows it («First purchase: double essence»). The doubled amount is stored on the order,
  so a refund takes the bonus back too.
- `PAYMENTS_LOCALIZED_PRICES=true`: the picker asks Paddle's pricing preview what each pack costs
  in the buyer's country (by IP) and shows that. If Paddle does not answer, it falls back to the
  catalog price. Regional prices themselves are set in Paddle, per price, as **price overrides
  by country** (for example lower prices for UA, IN, BR or TR). Paddle charges them at checkout
  whether or not this flag is on; the flag only makes the picker show them.

## Environment

### Render (server)

| Variable                        | Value                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------- |
| `PAYMENTS_ENABLED`              | `true` turns buying essence on. Anything else keeps it off.                                         |
| `PAYMENTS_PROVIDER`             | `paddle` (`test` is for local development and is refused in production).                           |
| `PAYMENTS_WEBHOOK_SECRET`       | The notification destination's secret key (`pdl_ntfset_…`).                                        |
| `PAYMENTS_PRICE_IDS`            | `essence-1200=pri_…,essence-2200=pri_…,essence-4800=pri_…,essence-10000=pri_…`                    |
| `PADDLE_ENVIRONMENT`            | `sandbox` or `production`.                                                                          |
| `PADDLE_API_KEY`                | Server API key (`pdl_sdbx_apikey_…` for sandbox, `pdl_live_apikey_…` for live). **Secret.**        |
| `PADDLE_CLIENT_TOKEN`           | Client-side token (`test_…` for sandbox, `live_…` for live). Public by design.                      |
| `PAYMENTS_RETURN_URL`           | Optional. Default: `${WEB_ORIGIN}/shop?payment={orderId}`.                                         |
| `PAYMENTS_FIRST_PURCHASE_BONUS` | Optional, `true`/`false`.                                                                          |
| `PAYMENTS_LOCALIZED_PRICES`     | Optional, `true`/`false`.                                                                          |

The server refuses to start if payments are on but misconfigured. That includes a key or token
that does not belong to `PADDLE_ENVIRONMENT`. Deploy the migration
`20261204135418_essence_payments` (`start:deploy` runs it) before switching the flag on.

### Vercel (web)

Nothing new. The client-side token and the environment reach the browser through
`GET /api/payments/packs`, so switching sandbox to live needs only the Render variables.

## Paddle sandbox setup

Sign up at <https://sandbox-login.paddle.com/signup>. The sandbox is free and separate from live.

1. **Product and prices.** Catalog → Products → New product, «FATE Essence», tax category
   *Standard digital goods*. Add four **one-time** prices in USD: 1 200 essence $2.99, 2 200
   essence $4.99, 4 800 essence $9.99 and 10 000 essence $19.99. Copy each `pri_…` id into
   `PAYMENTS_PRICE_IDS`. Optional: add country price overrides here for regional pricing.
2. **Notification destination.** Developer tools → Notifications → New destination:
   - URL: `https://<your-render-host>/api/payments/webhook`
   - Type: webhook. Events: `transaction.completed`, `transaction.canceled`,
     `adjustment.created`, `adjustment.updated`.
   - Copy its **secret key** into `PAYMENTS_WEBHOOK_SECRET`.
3. **API key.** Developer tools → Authentication → API keys → New key with permissions
   *Transactions: write* and *Prices: read*. Put it in `PADDLE_API_KEY`.
4. **Client-side token.** Developer tools → Authentication → Client-side tokens → New. Put it in
   `PADDLE_CLIENT_TOKEN`.
5. **Default payment link.** Checkout → Checkout settings → Default payment link: your web
   address, e.g. `https://<your-domain>/shop`. Paddle requires one for transactions created by
   the API, and the domain must be approved (in sandbox any domain works).
6. **Render.** Set the variables above with `PADDLE_ENVIRONMENT=sandbox` and
   `PAYMENTS_ENABLED=true`, then redeploy.
7. **Try it.** Pay in the Shop with the test card `4242 4242 4242 4242`, any future expiry and
   CVC `100`. «+N» should appear within seconds, and a `PaymentEvent` row should say `credited`.
   Then refund the transaction in the dashboard (Transactions → … → Refund) and approve it: the
   balance drops and the order becomes `REFUNDED`. Developer tools → Notifications shows every
   delivery and lets you replay one.

### Going live

Repeat steps 1–5 in the live dashboard (<https://vendors.paddle.com>), which has different ids,
keys and secret. Then set `PADDLE_ENVIRONMENT=production` and the live values on Render.

## What Paddle's seller review asks for

Paddle checks the website before it turns on live payments. Have these ready:

- **Your own domain** serving the game. A `*.vercel.app` address is usually refused, so attach a
  domain in Vercel first. It must match the default payment link.
- **Terms of Service, Refund Policy and Privacy Policy** pages on that domain. They live at
  `/terms`, `/refunds` and `/privacy` (`packages/web/src/pages/LegalPage.tsx`), linked from the
  foot of every page and from the pack picker. The seller, contact email, Ukrainian governing law, the refund rule
  (14 days, unspent Essence) and the 90-day data deletion are filled in; update the
  "Last updated" date with any change. The Terms name Paddle as merchant of record, as Paddle
  requires.
- **A clear product description.** What is sold (a virtual currency for cosmetic items only, no
  gameplay advantage, no cash value), the prices, and how it is delivered (instantly to the
  account). The public **pricing page** `/pricing` (`packages/web/src/pages/PricingPage.tsx`)
  shows this with every pack and price, needs no account, and stays up while buying is off
  (`GET /api/payments/catalog` answers with `available: false`). Give `<domain>/pricing` as the
  review form's pricing page, and say the same in its product description.
- **Your identity and payout details.** For payouts to Ukraine, Paddle pays to a bank account
  or Payoneer. A private person (ФОП or not) can usually sell, but expect an ID check. Check
  Paddle's current list of supported seller countries and its acceptable-use policy (virtual
  currencies for games are allowed when they are not redeemable for money) before applying.

## Local development and tests

The `test` provider is a full stand-in. Checkout opens a page served by this server
(`/api/payments/sandbox/:orderId`) with **Pay**, **Refund** and **Fail** buttons. Each button
sends a webhook signed with an HMAC scheme like Paddle's (`fate-signature: t=<unix>,v1=<hex>`)
through the normal webhook path, then redirects back to the Shop.

```bash
PAYMENTS_ENABLED=true PAYMENTS_PROVIDER=test PAYMENTS_WEBHOOK_SECRET=local-dev-webhook-secret \
  npm run dev
```

To try the real Paddle sandbox locally, point a tunnel (for example `cloudflared` or `ngrok`) at
the server and use its URL as the notification destination.

Tests:

- `packages/server/src/tests/unit/payments.test.ts`: config flag, signatures, idempotency, refund shortfall, out-of-order events.
- `packages/server/src/tests/unit/paddle.test.ts`:
  - the `Paddle-Signature` check against the official SDK;
  - event mapping;
  - the checkout carries `custom_data`;
  - mismatched user or price is rejected;
  - pending, full and partial refunds, and chargebacks;
  - the first-purchase bonus, localized prices and configuration.
- `packages/server/src/tests/payments.test.ts` (contract): disabled flag → 404, bad signature → 400, raw-body webhook, duplicates.
- `packages/server/src/tests/payments.integration.test.ts` (PostgreSQL): sandbox checkout, racing redeliveries, chargeback debit.

## Code map

- `packages/server/src/payments/`:
  - catalog and config;
  - the `PaymentProvider` interface;
  - `testProvider.ts`;
  - `paddleProvider.ts`: transaction creation through `@paddle/paddle-node-sdk`, signature check, event mapping.
- `packages/server/src/services/paymentService.ts`: checkout, webhook application, order read.
- `packages/server/src/repositories/paymentRepository.ts`: `PaymentOrder`, `PaymentEvent`.
- `packages/server/src/routes/paymentRoutes.ts`: `/api/payments/*`; the webhook keeps the raw body.
- `packages/web/src/cosmetics/EssencePacks.tsx`: the pack picker and the return dialog.
- `packages/web/src/cosmetics/paddleCheckout.ts`: Paddle.js loading and the overlay.
- `packages/web/src/pages/LegalPage.tsx`: Terms, Refunds and Privacy pages.
- `packages/web/src/pages/PricingPage.tsx`: the public price list at `/pricing`.
