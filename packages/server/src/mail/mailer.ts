import nodemailer from "nodemailer";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** The one seam account email goes through; the provider is chosen by configuration. */
export interface Mailer {
  readonly driver: MailDriver;
  send(message: MailMessage): Promise<void>;
}

export type MailDriver = "log" | "smtp" | "brevo";

export type SmtpSettings =
  | { url: string }
  | { host: string; port: number; secure: boolean; user?: string; pass?: string };

export interface MailConfig {
  driver: MailDriver;
  from: string;
  smtp?: SmtpSettings;
  /** The Brevo API key, for the HTTPS driver (hosts that block outbound SMTP ports). */
  brevoApiKey?: string;
}

export class MailConfigurationError extends Error {}

const DEV_FROM = "FATE <no-reply@localhost>";

export function readMailConfig(env: NodeJS.ProcessEnv = process.env): MailConfig {
  const driver =
    env.MAIL_DRIVER?.trim() ||
    (env.BREVO_API_KEY?.trim() ? "brevo" : env.SMTP_URL || env.SMTP_HOST ? "smtp" : "log");
  if (driver !== "log" && driver !== "smtp" && driver !== "brevo")
    throw new MailConfigurationError("MAIL_DRIVER must be log, smtp or brevo");
  const from = env.MAIL_FROM?.trim() || (driver === "log" ? DEV_FROM : "");
  if (!from)
    throw new MailConfigurationError(`MAIL_FROM is required for the ${driver} mail driver`);
  if (driver === "log") return { driver, from };
  if (driver === "brevo") {
    const key = env.BREVO_API_KEY?.trim();
    if (!key)
      throw new MailConfigurationError("BREVO_API_KEY is required for the brevo mail driver");
    if (!parseAddress(from).email)
      throw new MailConfigurationError("MAIL_FROM must hold an address, e.g. FATE <a@b.c>");
    return { driver, from, brevoApiKey: key };
  }
  if (env.SMTP_URL?.trim()) {
    try {
      const url = new URL(env.SMTP_URL.trim());
      if (!["smtp:", "smtps:"].includes(url.protocol) || !url.hostname) throw new Error();
    } catch {
      throw new MailConfigurationError("SMTP_URL must be an smtp:// or smtps:// URL");
    }
    return { driver, from, smtp: { url: env.SMTP_URL.trim() } };
  }
  const host = env.SMTP_HOST?.trim();
  if (!host) throw new MailConfigurationError("SMTP_URL or SMTP_HOST is required for smtp");
  const port = env.SMTP_PORT === undefined ? 587 : Number(env.SMTP_PORT);
  if (!Number.isInteger(port) || port <= 0 || port > 65535)
    throw new MailConfigurationError("SMTP_PORT must be a TCP port");
  if (env.SMTP_SECURE !== undefined && !["true", "false"].includes(env.SMTP_SECURE))
    throw new MailConfigurationError("SMTP_SECURE must be true or false");
  return {
    driver,
    from,
    smtp: {
      host,
      port,
      secure: env.SMTP_SECURE === undefined ? port === 465 : env.SMTP_SECURE === "true",
      user: env.SMTP_USER?.trim() || undefined,
      pass: env.SMTP_PASS || undefined,
    },
  };
}

export interface OutboxEntry extends MailMessage {
  from: string;
  sentAt: Date;
}

/** Messages the log driver "sent", newest last. Tests read codes and links from here. */
export const mailOutbox: OutboxEntry[] = [];
const OUTBOX_LIMIT = 200;

/** Development/test driver: nothing leaves the process; the message is logged and kept in memory. */
export class LogMailer implements Mailer {
  readonly driver = "log" as const;
  constructor(
    private readonly from: string,
    private readonly log: (text: string) => void = () => undefined,
  ) {}

  async send(message: MailMessage): Promise<void> {
    mailOutbox.push({ ...message, from: this.from, sentAt: new Date() });
    if (mailOutbox.length > OUTBOX_LIMIT) mailOutbox.splice(0, mailOutbox.length - OUTBOX_LIMIT);
    this.log(`[mail:log] to=${message.to} subject=${message.subject}\n${message.text}`);
  }
}

export class SmtpMailer implements Mailer {
  readonly driver = "smtp" as const;
  private readonly transport: nodemailer.Transporter;

  constructor(
    private readonly from: string,
    settings: SmtpSettings,
  ) {
    this.transport =
      "url" in settings
        ? nodemailer.createTransport(settings.url)
        : nodemailer.createTransport({
            host: settings.host,
            port: settings.port,
            secure: settings.secure,
            // A host that blocks SMTP would otherwise hang the request for minutes.
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 15_000,
            ...(settings.user ? { auth: { user: settings.user, pass: settings.pass } } : {}),
          });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, ...message });
  }
}

/** "FATE <a@b.c>" or "a@b.c" -> its display name and address. */
export function parseAddress(value: string): { name?: string; email: string } {
  const match = /^\s*(?:"?([^"<]*?)"?\s*)?<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/.exec(value);
  if (match) return { ...(match[1]?.trim() ? { name: match[1].trim() } : {}), email: match[2] };
  const bare = value.trim();
  return { email: /^[^\s@]+@[^\s@]+$/.test(bare) ? bare : "" };
}

/** Brevo's transactional email API over HTTPS: works where outbound SMTP ports are blocked. */
export class BrevoMailer implements Mailer {
  readonly driver = "brevo" as const;
  constructor(
    private readonly from: string,
    private readonly apiKey: string,
    private readonly request: typeof fetch = fetch,
    private readonly timeoutMs = 10_000,
  ) {}

  async send(message: MailMessage): Promise<void> {
    const response = await this.request("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": this.apiKey,
      },
      body: JSON.stringify({
        sender: parseAddress(this.from),
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      throw new Error(`Brevo refused the email: ${response.status} ${detail}`);
    }
  }
}

export function createMailer(config: MailConfig, log?: (text: string) => void): Mailer {
  if (config.driver === "brevo" && config.brevoApiKey)
    return new BrevoMailer(config.from, config.brevoApiKey);
  if (config.driver === "smtp" && config.smtp) return new SmtpMailer(config.from, config.smtp);
  return new LogMailer(config.from, log);
}
