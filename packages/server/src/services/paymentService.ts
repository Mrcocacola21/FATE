import { AppError } from "../errors/appError";
import { ESSENCE_PACKS, findPack } from "../payments/catalog";
import type { PaymentProvider, ProviderEvent, WebhookHeaders } from "../payments/provider";
import type {
  PaymentDb,
  PaymentOrderRow,
  PaymentRepository,
} from "../repositories/paymentRepository";
import { essenceKey, type EssenceService } from "./essenceService";
import type { EssenceDb } from "../repositories/essenceRepository";

export const paymentsDisabled = () =>
  new AppError("PAYMENTS_DISABLED", 404, "Buying essence is not available.");
export const paymentPackNotFound = () =>
  new AppError("PAYMENT_PACK_NOT_FOUND", 404, "There is no such essence pack.");
export const paymentOrderNotFound = () =>
  new AppError("PAYMENT_ORDER_NOT_FOUND", 404, "There is no such order.");

export interface PaymentLog {
  info(details: Record<string, unknown>, message: string): void;
  warn(details: Record<string, unknown>, message: string): void;
}

/** What happened to one webhook; also stored on its PaymentEvent row. */
export type WebhookOutcome =
  | "credited"
  | "refunded"
  | "failed"
  | "ignored"
  | "unknown-order"
  | "rejected"
  | "review"
  | "duplicate";

export function toPaymentOrderDto(order: PaymentOrderRow) {
  return {
    id: order.id,
    packId: order.packId,
    essence: order.essence,
    amountMinor: order.amountMinor,
    currency: order.currency,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
  };
}

/**
 * Buying essence for real money. The browser only ever starts a checkout and reads an order;
 * essence moves solely on the provider's signed webhook, once per order:
 *   - paid → credit `order.essence` with reason PURCHASE, key `purchase:<userId>:<orderId>`;
 *   - refunded / chargeback → take it back with reason REFUND, key `refund:<userId>:<orderId>`,
 *     but never below a zero balance. Essence already spent is recorded on the order as
 *     `shortfall` and logged as a warning for a human to review (docs/payments.md).
 * Each provider event is recorded once (PaymentEvent), so redeliveries are no-ops.
 */
export class PaymentService {
  constructor(
    private readonly orders: PaymentRepository,
    private readonly essence: EssenceService,
    private readonly provider: PaymentProvider,
    private readonly options: {
      priceIds: Record<string, string>;
      returnUrl: string;
      /** Doubles the essence of a player's first paid order. */
      firstPurchaseBonus?: boolean;
    },
    private readonly log: PaymentLog,
  ) {}

  get providerName() {
    return this.provider.name;
  }

  /**
   * The packs, with the checkout settings the browser needs. For a signed-in player,
   * `firstPurchaseBonus` says whether their next paid order is doubled; with localized
   * prices on, `localizedPrice` is what the provider would charge this buyer.
   */
  async packs(userId: string | null = null, customerIp: string | null = null) {
    const priceIds = ESSENCE_PACKS.map((pack) => this.options.priceIds[pack.id]).filter(
      (id): id is string => Boolean(id),
    );
    const localized =
      customerIp && this.provider.localizedPrices && priceIds.length
        ? await this.provider.localizedPrices(priceIds, customerIp)
        : null;
    const firstPurchaseBonus =
      Boolean(this.options.firstPurchaseBonus) &&
      (userId === null || !(await this.orders.hasPaidOrder(userId)));
    return {
      provider: this.provider.name,
      checkout: this.provider.clientConfig?.() ?? null,
      firstPurchaseBonus,
      packs: ESSENCE_PACKS.map((pack) => ({
        ...pack,
        localizedPrice: localized?.[this.options.priceIds[pack.id] ?? ""] ?? null,
      })),
    };
  }

  async startCheckout(userId: string, packId: string) {
    const pack = findPack(packId);
    if (!pack) throw paymentPackNotFound();
    const order = await this.orders.createOrder({
      userId,
      packId: pack.id,
      provider: this.provider.name,
      essence: pack.essence,
      amountMinor: pack.amountMinor,
      currency: pack.currency,
    });
    const session = await this.provider.createCheckout({
      orderId: order.id,
      userId,
      pack,
      priceId: this.options.priceIds[pack.id] ?? null,
      returnUrl: this.options.returnUrl.replace("{orderId}", order.id),
    });
    await this.orders.updateOrder(order.id, {
      providerCheckoutId: session.checkoutId,
      ...(session.transactionId ? { providerTransactionId: session.transactionId } : {}),
    });
    this.log.info(
      { tag: "payments:checkout", orderId: order.id, userId, packId: pack.id },
      "Essence checkout opened",
    );
    return {
      orderId: order.id,
      url: session.url,
      transactionId: session.transactionId ?? null,
      provider: this.provider.name,
    };
  }

  async order(userId: string, orderId: string) {
    const order = /^[0-9a-f-]{36}$/i.test(orderId) ? await this.orders.findOrder(orderId) : null;
    if (!order || order.userId !== userId) throw paymentOrderNotFound();
    return toPaymentOrderDto(order);
  }

  /** Verifies, records and applies one webhook. Throws WEBHOOK_SIGNATURE_INVALID before any write. */
  async handleWebhook(rawBody: string, headers: WebhookHeaders) {
    let event: ProviderEvent;
    try {
      event = this.provider.verifyWebhook(rawBody, headers);
    } catch (error) {
      this.log.warn({ tag: "payments:webhook", provider: this.provider.name }, "Webhook refused");
      throw error;
    }
    const provider = this.provider.name;
    const result = await this.orders.run(async (db) => {
      const fresh = await this.orders.claimEvent(db, {
        provider,
        eventId: event.eventId,
        type: event.type,
        orderId: null,
        outcome: "received",
      });
      if (!fresh) return { outcome: "duplicate" as WebhookOutcome, orderId: event.orderId };
      const order = await this.findOrder(db, event);
      const outcome: WebhookOutcome = order ? await this.apply(db, order, event) : "unknown-order";
      await this.orders.setEventOutcome(db, provider, event.eventId, outcome, order?.id ?? null);
      return { outcome, orderId: order?.id ?? null };
    });
    const details = {
      tag: "payments:webhook",
      provider,
      eventId: event.eventId,
      type: event.type,
      orderId: result.orderId,
      outcome: result.outcome,
    };
    if (["unknown-order", "rejected", "review"].includes(result.outcome))
      this.log.warn(details, "Webhook needs review");
    else this.log.info(details, "Webhook handled");
    return result;
  }

  private async findOrder(db: PaymentDb, event: ProviderEvent) {
    if (event.orderId) {
      const order = await this.orders.lockOrder(db, event.orderId);
      if (order && order.provider === this.provider.name) return order;
    }
    if (event.transactionId)
      return this.orders.lockOrderByTransaction(db, this.provider.name, event.transactionId);
    return null;
  }

  private async apply(
    db: PaymentDb,
    order: PaymentOrderRow,
    event: ProviderEvent,
  ): Promise<WebhookOutcome> {
    const now = new Date();
    switch (event.kind) {
      case "paid": {
        // A refund can arrive first (out-of-order delivery); such an order is never credited.
        if (order.status !== "PENDING" && order.status !== "FAILED") return "ignored";
        // The provider says who and what was paid for; both must match the order we made.
        const expectedPrice = this.options.priceIds[order.packId];
        if (
          (event.userId != null && event.userId !== order.userId) ||
          (event.priceId != null && expectedPrice !== undefined && event.priceId !== expectedPrice)
        )
          return "rejected";
        let essence = order.essence;
        if (this.options.firstPurchaseBonus) {
          await this.orders.lockUser(db, order.userId);
          if (!(await this.orders.hasPaidOrder(order.userId, db))) essence *= 2;
        }
        await this.essence.credit(
          order.userId,
          essence,
          "PURCHASE",
          essenceKey("PURCHASE", order.userId, order.id),
          db as EssenceDb,
        );
        await this.orders.updateOrder(
          order.id,
          {
            status: "PAID",
            paidAt: now,
            // What was credited, so a refund takes back the bonus too.
            essence,
            ...(event.transactionId ? { providerTransactionId: event.transactionId } : {}),
          },
          db,
        );
        return "credited";
      }
      case "refunded":
      case "chargeback": {
        const chargeback = event.kind === "chargeback";
        if (order.status === "REFUNDED") {
          if (chargeback && !order.chargeback)
            await this.orders.updateOrder(order.id, { chargeback: true }, db);
          return "ignored";
        }
        if (order.status !== "PAID") {
          await this.orders.updateOrder(order.id, { status: "REFUNDED", refundedAt: now, chargeback }, db);
          return "refunded";
        }
        const taken = await this.essence.debitUpTo(
          order.userId,
          order.essence,
          "REFUND",
          essenceKey("REFUND", order.userId, order.id),
          db as EssenceDb,
        );
        await this.orders.updateOrder(
          order.id,
          { status: "REFUNDED", refundedAt: now, chargeback, shortfall: taken.shortfall },
          db,
        );
        if (taken.shortfall > 0 || chargeback)
          this.log.warn(
            {
              tag: "payments:review",
              orderId: order.id,
              userId: order.userId,
              chargeback,
              shortfall: taken.shortfall,
            },
            "Refunded order needs review",
          );
        return "refunded";
      }
      case "review":
        return "review";
      case "failed":
        if (order.status !== "PENDING") return "ignored";
        await this.orders.updateOrder(order.id, { status: "FAILED" }, db);
        return "failed";
      default:
        return "ignored";
    }
  }
}
