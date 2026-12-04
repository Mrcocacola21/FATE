import type { PaddleClientConfig } from "../api/paymentsApi";

/** Paddle.js v2, served by Paddle itself as its docs require (it is not on npm as a bundle). */
const PADDLE_JS = "https://cdn.paddle.com/paddle/v2/paddle.js";

interface PaddleEvent {
  name?: string;
}
interface PaddleGlobal {
  Environment: { set(environment: string): void };
  Initialize(options: { token: string; eventCallback: (event: PaddleEvent) => void }): void;
  Checkout: {
    open(options: {
      transactionId: string;
      settings: { displayMode: "overlay"; theme: "light" | "dark"; locale?: string };
    }): void;
    close(): void;
  };
}
declare global {
  interface Window {
    Paddle?: PaddleGlobal;
  }
}

/** Paddle checkout languages we can name; others let Paddle pick from the browser. */
const PADDLE_LOCALES: Record<string, string> = {
  en: "en",
  de: "de",
  es: "es",
  fr: "fr",
  ja: "ja",
  ko: "ko",
  pl: "pl",
  "pt-BR": "pt",
  tr: "tr",
  "zh-CN": "zh-Hans",
};

let loading: Promise<PaddleGlobal> | null = null;
let initialized: string | null = null;
/** Paddle.Initialize may run once per page, so the current checkout's handler lives here. */
let handler: ((event: PaddleEvent) => void) | null = null;

function loadPaddle(): Promise<PaddleGlobal> {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  loading ??= new Promise<PaddleGlobal>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = PADDLE_JS;
    script.async = true;
    script.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new Error("Paddle.js")));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Paddle.js could not be loaded"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * Opens Paddle's overlay for a transaction the server created. `onCompleted` fires once Paddle
 * has taken the payment (the essence itself still waits for the webhook); `onClosed` when the
 * buyer closes the overlay without paying.
 */
export async function openPaddleCheckout(options: {
  config: PaddleClientConfig;
  transactionId: string;
  language: string;
  onCompleted: () => void;
  onClosed: () => void;
}): Promise<void> {
  const paddle = await loadPaddle();
  if (initialized !== options.config.clientToken) {
    if (initialized !== null) throw new Error("Paddle is already set up with another token");
    if (options.config.environment === "sandbox") paddle.Environment.set("sandbox");
    paddle.Initialize({
      token: options.config.clientToken,
      eventCallback: (event) => handler?.(event),
    });
    initialized = options.config.clientToken;
  }
  let completed = false;
  handler = (event) => {
    if (event.name === "checkout.completed" && !completed) {
      completed = true;
      // Let Paddle's own receipt show for a moment, then hand over to the Shop's dialog.
      window.setTimeout(() => {
        paddle.Checkout.close();
        options.onCompleted();
      }, 1500);
    } else if (event.name === "checkout.closed" && !completed) options.onClosed();
  };
  const theme = document.documentElement.classList.contains("light") ? "light" : "dark";
  const locale = PADDLE_LOCALES[options.language];
  paddle.Checkout.open({
    transactionId: options.transactionId,
    settings: { displayMode: "overlay", theme, ...(locale ? { locale } : {}) },
  });
}
