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

export type MailDriver = "log" | "smtp";

export type SmtpSettings =
  | { url: string }
  | { host: string; port: number; secure: boolean; user?: string; pass?: string };

export interface MailConfig {
  driver: MailDriver;
  from: string;
  smtp?: SmtpSettings;
}

export class MailConfigurationError extends Error {}

const DEV_FROM = "FATE <no-reply@localhost>";

export function readMailConfig(env: NodeJS.ProcessEnv = process.env): MailConfig {
  const driver = env.MAIL_DRIVER?.trim() || (env.SMTP_URL || env.SMTP_HOST ? "smtp" : "log");
  if (driver !== "log" && driver !== "smtp")
    throw new MailConfigurationError("MAIL_DRIVER must be log or smtp");
  const from = env.MAIL_FROM?.trim() || (driver === "log" ? DEV_FROM : "");
  if (!from) throw new MailConfigurationError("MAIL_FROM is required for the smtp mail driver");
  if (driver === "log") return { driver, from };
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
            ...(settings.user ? { auth: { user: settings.user, pass: settings.pass } } : {}),
          });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, ...message });
  }
}

export function createMailer(config: MailConfig, log?: (text: string) => void): Mailer {
  if (config.driver === "smtp" && config.smtp) return new SmtpMailer(config.from, config.smtp);
  return new LogMailer(config.from, log);
}
