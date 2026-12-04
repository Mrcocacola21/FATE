import { randomUUID } from "node:crypto";
import type {
  PaymentEventRecord,
  PaymentOrderRow,
  PaymentOrderUpdate,
  PaymentRepository,
} from "../repositories/paymentRepository";
import { PaymentService, type PaymentLog } from "../services/paymentService";
import { TestPaymentProvider } from "../payments/testProvider";
import { memoryEssence } from "./essenceTestSupport";

export const TEST_WEBHOOK_SECRET = "payments-test-webhook-secret-0123456789";

/** PaymentRepository in memory: one unit of work at a time, rolled back on a throw. */
export function memoryPayments() {
  let orders = new Map<string, PaymentOrderRow>();
  let events: Array<PaymentEventRecord & { receivedAt: Date }> = [];
  let queue: Promise<unknown> = Promise.resolve();
  const repository = {
    run<T>(work: (db: never) => Promise<T>): Promise<T> {
      const next = queue.then(async () => {
        const saved = { orders: new Map([...orders].map(([id, o]) => [id, { ...o }])), events: [...events] };
        try {
          return await work({} as never);
        } catch (error) {
          orders = saved.orders;
          events = saved.events;
          throw error;
        }
      });
      queue = next.catch(() => undefined);
      return next;
    },
    async createOrder(data: Pick<PaymentOrderRow, "userId" | "packId" | "provider" | "essence" | "amountMinor" | "currency">) {
      const order: PaymentOrderRow = {
        ...data,
        id: randomUUID(),
        providerCheckoutId: null,
        providerTransactionId: null,
        status: "PENDING",
        shortfall: 0,
        chargeback: false,
        createdAt: new Date(),
        paidAt: null,
        refundedAt: null,
      };
      orders.set(order.id, order);
      return { ...order };
    },
    async updateOrder(id: string, data: PaymentOrderUpdate) {
      const order = orders.get(id);
      if (!order) throw new Error("no order");
      Object.assign(order, data);
      return { ...order };
    },
    async lockUser() {},
    async hasPaidOrder(userId: string) {
      return [...orders.values()].some((o) => o.userId === userId && o.paidAt !== null);
    },
    async findOrder(id: string) {
      const order = orders.get(id);
      return order ? { ...order } : null;
    },
    async claimEvent(_db: never, event: PaymentEventRecord) {
      if (events.some((e) => e.provider === event.provider && e.eventId === event.eventId)) return false;
      events.push({ ...event, receivedAt: new Date() });
      return true;
    },
    async setEventOutcome(_db: never, provider: string, eventId: string, outcome: string, orderId: string | null) {
      const event = events.find((e) => e.provider === provider && e.eventId === eventId)!;
      event.outcome = outcome;
      event.orderId = orderId;
    },
    async lockOrder(_db: never, id: string) {
      return this.findOrder(id);
    },
    async lockOrderByTransaction(_db: never, provider: string, transactionId: string) {
      const order = [...orders.values()].find(
        (o) => o.provider === provider && o.providerTransactionId === transactionId,
      );
      return order ? { ...order } : null;
    },
  };
  return {
    repository: repository as unknown as PaymentRepository,
    orders: () => [...orders.values()],
    events: () => events,
  };
}

export function quietLog(): PaymentLog & { lines: Array<{ level: string; message: string; details: Record<string, unknown> }> } {
  const lines: Array<{ level: string; message: string; details: Record<string, unknown> }> = [];
  return {
    lines,
    info: (details, message) => lines.push({ level: "info", message, details }),
    warn: (details, message) => lines.push({ level: "warn", message, details }),
  };
}

/** A PaymentService on the test provider and in-memory stores. */
export function paymentFixture(balances?: Record<string, number>, now: () => number = Date.now) {
  const essence = memoryEssence(balances);
  const payments = memoryPayments();
  const provider = new TestPaymentProvider(TEST_WEBHOOK_SECRET, "http://localhost:3000", now);
  const log = quietLog();
  const service = new PaymentService(
    payments.repository,
    essence.service,
    provider,
    { priceIds: {}, returnUrl: "http://localhost:5173/shop?payment={orderId}" },
    log,
  );
  return { essence, payments, provider, log, service };
}
