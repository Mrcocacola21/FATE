import { ESSENCE_PACKS } from "./catalog";

export const PAYMENT_PROVIDERS = ["test", "paddle"] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];

export class PaymentsConfigurationError extends Error {}

export type PaymentsConfig =
  | { enabled: false }
  | {
      enabled: true;
      provider: PaymentProviderName;
      webhookSecret: string;
      /** The provider's price id for each pack id; empty for the test provider. */
      priceIds: Record<string, string>;
      /** Where the player lands after checkout; `{orderId}` is replaced. */
      returnUrl: string;
      /** The public base URL of this server, for the test provider's sandbox checkout page. */
      publicApiUrl: string;
      /** Doubles the essence of a player's first paid order (PAYMENTS_FIRST_PURCHASE_BONUS). */
      firstPurchaseBonus: boolean;
      /** Paddle Billing settings; present when provider is "paddle". */
      paddle?: PaddleConfig;
    };

export interface PaddleConfig {
  environment: "sandbox" | "production";
  /** Server-side API key (pdl_sdbx_apikey_… / pdl_live_apikey_…). Secret. */
  apiKey: string;
  /** Client-side token for Paddle.js (test_… / live_…). Public by design. */
  clientToken: string;
  /** Show each buyer the price Paddle would charge in their country (pricing preview). */
  localizedPrices: boolean;
}

/**
 * PAYMENTS_ENABLED is off unless it is exactly "true", so a deploy without the payment
 * variables keeps working and every payment route answers 404 PAYMENTS_DISABLED.
 * Only fixed messages and variable names may escape this reader.
 */
export function readPaymentsConfig(env: NodeJS.ProcessEnv = process.env): PaymentsConfig {
  const flag = env.PAYMENTS_ENABLED;
  if (flag !== undefined && flag !== "" && !["true", "false"].includes(flag))
    throw new PaymentsConfigurationError("PAYMENTS_ENABLED must be true or false");
  if (flag !== "true") return { enabled: false };

  const provider = env.PAYMENTS_PROVIDER ?? "test";
  if (!(PAYMENT_PROVIDERS as readonly string[]).includes(provider))
    throw new PaymentsConfigurationError(
      `PAYMENTS_PROVIDER must be one of: ${PAYMENT_PROVIDERS.join(", ")}`,
    );
  if (provider === "test" && env.NODE_ENV === "production")
    throw new PaymentsConfigurationError(
      "PAYMENTS_PROVIDER=test is for local development and tests only",
    );

  const webhookSecret = env.PAYMENTS_WEBHOOK_SECRET?.trim() ?? "";
  if (webhookSecret.length < 16)
    throw new PaymentsConfigurationError(
      "PAYMENTS_WEBHOOK_SECRET must be set (16+ characters) when payments are enabled",
    );

  const priceIds = parsePriceIds(env.PAYMENTS_PRICE_IDS ?? "");
  if (provider !== "test")
    for (const pack of ESSENCE_PACKS)
      if (!priceIds[pack.id])
        throw new PaymentsConfigurationError(`PAYMENTS_PRICE_IDS is missing ${pack.id}`);

  const webOrigin =
    env.WEB_ORIGIN ?? (env.NODE_ENV === "production" ? undefined : "http://localhost:5173");
  const returnUrl = env.PAYMENTS_RETURN_URL ?? (webOrigin ? `${webOrigin}/shop?payment={orderId}` : "");
  if (!isHttpUrl(returnUrl.replace("{orderId}", "x")))
    throw new PaymentsConfigurationError("PAYMENTS_RETURN_URL must be an http(s) URL");

  const publicApiUrl = env.PAYMENTS_PUBLIC_API_URL ?? `http://localhost:${env.PORT ?? "3000"}`;
  if (!isHttpUrl(publicApiUrl))
    throw new PaymentsConfigurationError("PAYMENTS_PUBLIC_API_URL must be an http(s) URL");

  const firstPurchaseBonus = readBoolean(env, "PAYMENTS_FIRST_PURCHASE_BONUS");
  const paddle = provider === "paddle" ? readPaddleConfig(env) : undefined;

  return {
    enabled: true,
    provider: provider as PaymentProviderName,
    firstPurchaseBonus,
    ...(paddle ? { paddle } : {}),
    webhookSecret,
    priceIds,
    returnUrl,
    publicApiUrl: publicApiUrl.replace(/\/+$/, ""),
  };
}

function readBoolean(env: NodeJS.ProcessEnv, name: string): boolean {
  const value = env[name];
  if (value === undefined || value === "") return false;
  if (value !== "true" && value !== "false")
    throw new PaymentsConfigurationError(`${name} must be true or false`);
  return value === "true";
}

function readPaddleConfig(env: NodeJS.ProcessEnv): PaddleConfig {
  const environment = env.PADDLE_ENVIRONMENT ?? "sandbox";
  if (environment !== "sandbox" && environment !== "production")
    throw new PaymentsConfigurationError("PADDLE_ENVIRONMENT must be sandbox or production");
  const apiKey = env.PADDLE_API_KEY?.trim() ?? "";
  const clientToken = env.PADDLE_CLIENT_TOKEN?.trim() ?? "";
  if (!apiKey) throw new PaymentsConfigurationError("PADDLE_API_KEY must be set for Paddle");
  if (!clientToken)
    throw new PaymentsConfigurationError("PADDLE_CLIENT_TOKEN must be set for Paddle");
  // A sandbox key against live Paddle (or the reverse) fails every call; catch it at start-up.
  const sandboxKey = apiKey.includes("_sdbx_");
  const sandboxToken = clientToken.startsWith("test_");
  if (sandboxKey !== (environment === "sandbox") || sandboxToken !== (environment === "sandbox"))
    throw new PaymentsConfigurationError(
      "PADDLE_API_KEY and PADDLE_CLIENT_TOKEN must both belong to PADDLE_ENVIRONMENT",
    );
  return {
    environment,
    apiKey,
    clientToken,
    localizedPrices: readBoolean(env, "PAYMENTS_LOCALIZED_PRICES"),
  };
}

/** `essence-500=pri_123,essence-1200=pri_456` → `{ "essence-500": "pri_123", ... }`. */
function parsePriceIds(raw: string): Record<string, string> {
  const ids: Record<string, string> = {};
  for (const entry of raw.split(",").map((part) => part.trim()).filter(Boolean)) {
    const [packId, priceId] = entry.split("=").map((part) => part.trim());
    if (!packId || !priceId || !ESSENCE_PACKS.some((pack) => pack.id === packId))
      throw new PaymentsConfigurationError(
        "PAYMENTS_PRICE_IDS must look like essence-500=<price id>,essence-1200=<price id>",
      );
    ids[packId] = priceId;
  }
  return ids;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
