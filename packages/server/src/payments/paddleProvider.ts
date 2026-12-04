import { createHmac, timingSafeEqual } from "node:crypto";
import { Environment, Paddle } from "@paddle/paddle-node-sdk";
import type { PaddleConfig } from "./config";
import {
  headerValue,
  webhookSignatureInvalid,
  type CheckoutRequest,
  type CheckoutSession,
  type PaymentProvider,
  type ProviderEvent,
  type ProviderEventKind,
  type WebhookHeaders,
} from "./provider";

export const PADDLE_SIGNATURE_HEADER = "paddle-signature";
/**
 * Paddle suggests 5 seconds. Render's free instances can take most of a minute to wake, and
 * the timestamp is checked only once the handler runs, so the window is wider. Replaying a
 * captured webhook within it changes nothing: every event is applied once (PaymentEvent).
 */
export const PADDLE_SIGNATURE_TOLERANCE_SECONDS = 300;

/** The two Paddle Billing calls FATE makes; the SDK in production, a fake in tests. */
export interface PaddleApi {
  createTransaction(
    priceId: string,
    customData: Record<string, string>,
  ): Promise<{ id: string; checkoutUrl: string | null }>;
  previewPrices(
    priceIds: string[],
    customerIp: string,
  ): Promise<Array<{ priceId: string; formatted: string }>>;
}

export function paddleSdkApi(config: PaddleConfig): PaddleApi {
  const paddle = new Paddle(config.apiKey, {
    environment: config.environment === "production" ? Environment.production : Environment.sandbox,
  });
  return {
    async createTransaction(priceId, customData) {
      const transaction = await paddle.transactions.create({
        items: [{ priceId, quantity: 1 }],
        customData,
        collectionMode: "automatic",
      });
      return { id: transaction.id, checkoutUrl: transaction.checkout?.url ?? null };
    },
    async previewPrices(priceIds, customerIp) {
      const preview = await paddle.pricingPreview.preview({
        items: priceIds.map((priceId) => ({ priceId, quantity: 1 })),
        customerIpAddress: customerIp,
      });
      return preview.details.lineItems.map((line) => ({
        priceId: line.price.id,
        formatted: line.formattedTotals.total,
      }));
    },
  };
}

interface PaddleNotification {
  event_id?: unknown;
  event_type?: unknown;
  data?: Record<string, unknown>;
}

/**
 * Paddle Billing. Checkout: the server creates a transaction for the pack's price, with our
 * order id and user id in `custom_data` (set server-side, so the buyer cannot change them),
 * and the browser opens it in the Paddle.js overlay. Webhooks are verified against the
 * `Paddle-Signature` header (`ts=…;h1=…`, HMAC-SHA256 of `"<ts>:<raw body>"`).
 *
 *   transaction.completed                   → paid (custom_data and price checked against the order)
 *   transaction.canceled                    → failed
 *   adjustment.* refund, approved, full     → refunded
 *   adjustment.* refund, approved, partial  → review (nothing moves; logged for a human)
 *   adjustment.* chargeback                 → chargeback
 *   adjustment.* chargeback_reverse         → review
 *   anything else                           → other (logged, ignored)
 */
export class PaddlePaymentProvider implements PaymentProvider {
  readonly name = "paddle";

  constructor(
    private readonly secret: string,
    private readonly api: PaddleApi,
    private readonly config: Pick<PaddleConfig, "environment" | "clientToken" | "localizedPrices">,
    private readonly now: () => number = Date.now,
  ) {}

  async createCheckout(request: CheckoutRequest): Promise<CheckoutSession> {
    if (!request.priceId) throw new Error(`No Paddle price for ${request.pack.id}`);
    const transaction = await this.api.createTransaction(request.priceId, {
      orderId: request.orderId,
      userId: request.userId,
    });
    return { checkoutId: transaction.id, transactionId: transaction.id, url: transaction.checkoutUrl };
  }

  clientConfig() {
    return { environment: this.config.environment, clientToken: this.config.clientToken };
  }

  async localizedPrices(priceIds: string[], customerIp: string) {
    if (!this.config.localizedPrices) return null;
    try {
      const lines = await this.api.previewPrices(priceIds, customerIp);
      return Object.fromEntries(lines.map((line) => [line.priceId, line.formatted]));
    } catch {
      return null; // The catalog price is a fine fallback; never block the picker on this.
    }
  }

  verifyWebhook(rawBody: string, headers: WebhookHeaders): ProviderEvent {
    const header = headerValue(headers, PADDLE_SIGNATURE_HEADER);
    if (!header || !verifyPaddleSignature(this.secret, rawBody, header, this.now()))
      throw webhookSignatureInvalid();
    let body: PaddleNotification;
    try {
      body = JSON.parse(rawBody) as PaddleNotification;
    } catch {
      throw webhookSignatureInvalid();
    }
    if (typeof body.event_id !== "string" || typeof body.event_type !== "string" || !body.data)
      throw webhookSignatureInvalid();
    return mapPaddleEvent(body.event_id, body.event_type, body.data);
  }
}

const text = (value: unknown) => (typeof value === "string" && value.length > 0 ? value : null);

export function mapPaddleEvent(
  eventId: string,
  type: string,
  data: Record<string, unknown>,
): ProviderEvent {
  const base = { eventId, type, orderId: null, transactionId: null } as const;
  if (type.startsWith("transaction.")) {
    const custom = (data.custom_data ?? {}) as Record<string, unknown>;
    const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
    const price = (items[0]?.price ?? {}) as Record<string, unknown>;
    const kind: ProviderEventKind =
      type === "transaction.completed" ? "paid" : type === "transaction.canceled" ? "failed" : "other";
    return {
      ...base,
      kind,
      orderId: text(custom.orderId),
      userId: text(custom.userId),
      transactionId: text(data.id),
      priceId: items.length === 1 ? text(price.id) ?? text(items[0]?.price_id) : null,
    };
  }
  if (type === "adjustment.created" || type === "adjustment.updated") {
    const action = data.action;
    const status = data.status;
    let kind: ProviderEventKind = "other";
    if (action === "refund" && status === "approved") kind = data.type === "partial" ? "review" : "refunded";
    else if (action === "chargeback") kind = "chargeback";
    else if (action === "chargeback_reverse") kind = "review";
    return { ...base, kind, transactionId: text(data.transaction_id) };
  }
  return { ...base, kind: "other" };
}

/** `ts=1671552777;h1=<hex>`; during secret rotation Paddle may send several h1 values. */
export function verifyPaddleSignature(
  secret: string,
  rawBody: string,
  header: string,
  nowMs: number,
): boolean {
  let timestamp = Number.NaN;
  const hashes: string[] = [];
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key === "ts") timestamp = Number(value);
    else if (key === "h1") hashes.push(value);
  }
  if (!Number.isSafeInteger(timestamp) || hashes.length === 0) return false;
  if (Math.abs(nowMs / 1000 - timestamp) > PADDLE_SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest();
  return hashes.some(
    (hash) => /^[0-9a-f]{64}$/.test(hash) && timingSafeEqual(expected, Buffer.from(hash, "hex")),
  );
}

export function signPaddlePayload(secret: string, rawBody: string, nowMs: number): string {
  const timestamp = Math.floor(nowMs / 1000);
  const digest = createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest("hex");
  return `ts=${timestamp};h1=${digest}`;
}
