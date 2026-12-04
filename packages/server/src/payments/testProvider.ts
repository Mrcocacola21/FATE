import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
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

/** Signatures older or newer than this are refused, so a captured webhook cannot be replayed later. */
export const SIGNATURE_TOLERANCE_SECONDS = 300;
export const TEST_SIGNATURE_HEADER = "fate-signature";

const TEST_EVENT_KINDS: Record<string, ProviderEventKind> = {
  "payment.paid": "paid",
  "payment.refunded": "refunded",
  "payment.chargeback": "chargeback",
  "payment.failed": "failed",
};

export interface TestWebhookBody {
  id: string;
  type: string;
  data: { orderId: string | null; transactionId: string | null };
}

/**
 * The sandbox adapter for local development and tests (refused in production). Checkout is a
 * page served by this server (`/api/payments/sandbox/:orderId`) whose «Pay» button sends a
 * webhook signed exactly like a real one: `fate-signature: t=<unix>,v1=<hex HMAC-SHA256 of
 * "<t>.<raw body>">`, the scheme Paddle and Stripe use.
 */
export class TestPaymentProvider implements PaymentProvider {
  readonly name = "test";

  constructor(
    private readonly secret: string,
    private readonly publicApiUrl: string,
    private readonly now: () => number = Date.now,
  ) {}

  async createCheckout(request: CheckoutRequest): Promise<CheckoutSession> {
    return {
      checkoutId: `test_chk_${randomUUID()}`,
      url: `${this.publicApiUrl}/api/payments/sandbox/${request.orderId}`,
    };
  }

  verifyWebhook(rawBody: string, headers: WebhookHeaders): ProviderEvent {
    const header = headerValue(headers, TEST_SIGNATURE_HEADER);
    if (!header || !verifySignature(this.secret, rawBody, header, this.now()))
      throw webhookSignatureInvalid();
    let body: TestWebhookBody;
    try {
      body = JSON.parse(rawBody) as TestWebhookBody;
    } catch {
      throw webhookSignatureInvalid();
    }
    if (typeof body?.id !== "string" || typeof body.type !== "string" || !body.data)
      throw webhookSignatureInvalid();
    return {
      eventId: body.id,
      type: body.type,
      kind: TEST_EVENT_KINDS[body.type] ?? "other",
      orderId: typeof body.data.orderId === "string" ? body.data.orderId : null,
      transactionId: typeof body.data.transactionId === "string" ? body.data.transactionId : null,
    };
  }

  /** Builds a signed webhook as the provider would send it; for the sandbox page and tests. */
  signedEvent(
    type: keyof typeof TEST_EVENT_KINDS | string,
    data: TestWebhookBody["data"],
    id = `test_evt_${randomUUID()}`,
  ): { rawBody: string; headers: WebhookHeaders } {
    const rawBody = JSON.stringify({ id, type, data } satisfies TestWebhookBody);
    return {
      rawBody,
      headers: { [TEST_SIGNATURE_HEADER]: signPayload(this.secret, rawBody, this.now()) },
    };
  }
}

export function signPayload(secret: string, rawBody: string, nowMs: number): string {
  const timestamp = Math.floor(nowMs / 1000);
  const digest = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

/** Parses `t=…,v1=…`, checks the timestamp window and compares the HMAC in constant time. */
export function verifySignature(
  secret: string,
  rawBody: string,
  header: string,
  nowMs: number,
): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const index = part.indexOf("=");
      return [part.slice(0, index).trim(), part.slice(index + 1).trim()];
    }),
  );
  const timestamp = Number(parts.t);
  const given = parts.v1;
  if (!Number.isSafeInteger(timestamp) || typeof given !== "string" || !/^[0-9a-f]{64}$/.test(given))
    return false;
  if (Math.abs(nowMs / 1000 - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  return timingSafeEqual(expected, Buffer.from(given, "hex"));
}
