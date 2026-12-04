import { AppError } from "../errors/appError";
import type { EssencePack } from "./catalog";

/** What a payment provider adapter must do; everything else (orders, essence) is shared. */
export interface PaymentProvider {
  readonly name: string;
  /** Opens a hosted checkout for one order and returns where to send the player. */
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>;
  /**
   * Checks the webhook's signature over the exact raw body and maps it to a provider-neutral
   * event. Throws `webhookSignatureInvalid()` when the signature is missing, wrong or stale.
   */
  verifyWebhook(rawBody: string, headers: WebhookHeaders): ProviderEvent;
}

export type WebhookHeaders = Record<string, string | string[] | undefined>;

export interface CheckoutRequest {
  orderId: string;
  userId: string;
  pack: EssencePack;
  /** The provider's price id for this pack; null for the test provider. */
  priceId: string | null;
  /** Where the provider sends the player afterwards. */
  returnUrl: string;
}

export interface CheckoutSession {
  /** The provider's checkout or transaction id, kept on the order for support lookups. */
  checkoutId: string;
  url: string;
}

/**
 * paid: money captured, credit the essence. refunded / chargeback: take it back.
 * failed: the checkout will never be paid. other: logged and ignored.
 */
export type ProviderEventKind = "paid" | "refunded" | "chargeback" | "failed" | "other";

export interface ProviderEvent {
  /** Unique per delivery subject at the provider; repeats of the same event share it. */
  eventId: string;
  /** The provider's own event type, for the log. */
  type: string;
  kind: ProviderEventKind;
  /** Our order id, passed to the provider as custom data at checkout. */
  orderId: string | null;
  /** The provider's payment/transaction id. */
  transactionId: string | null;
}

export const webhookSignatureInvalid = () =>
  new AppError("WEBHOOK_SIGNATURE_INVALID", 400, "The webhook signature is missing or invalid.");

export function headerValue(headers: WebhookHeaders, name: string): string | undefined {
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}
