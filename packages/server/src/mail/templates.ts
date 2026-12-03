import type { MailMessage } from "./mailer";

type MailLanguage = "uk" | "en";

/** Email text follows the account's language where it is Ukrainian, otherwise English. */
export function mailLanguage(preferredLanguage: string | null | undefined): MailLanguage {
  return preferredLanguage === "uk" ? "uk" : "en";
}

const copy = {
  uk: {
    resetSubject: "FATE — відновлення пароля",
    resetIntro: "Хтось (сподіваємося, ви) попросив відновити пароль до вашого акаунта FATE.",
    resetAction: "Встановити новий пароль",
    resetExpiry: "Посилання діє 30 хвилин і спрацює лише один раз.",
    resetIgnore:
      "Якщо ви не просили відновлення — просто проігноруйте цей лист, пароль не зміниться.",
    deviceSubject: (code: string) => `FATE — код входу ${code}`,
    deviceIntro: "Хтось увійшов у ваш акаунт FATE з нового пристрою:",
    deviceCode: "Код підтвердження",
    deviceAction: "Підтвердити цей пристрій",
    deviceExpiry: "Код і посилання діють 15 хвилин.",
    deviceIgnore:
      "Якщо це були не ви — не вводьте код і змініть пароль: ваш пароль, схоже, відомий комусь іще.",
    verifySubject: (code: string) => `FATE — код підтвердження пошти ${code}`,
    verifyIntro: "Щоб завершити реєстрацію у FATE, введіть цей код на сторінці входу:",
    verifyExpiry: "Код діє 15 хвилин і спрацює лише один раз.",
    verifyIgnore: "Якщо ви не реєструвалися у FATE — просто проігноруйте цей лист.",
  },
  en: {
    resetSubject: "FATE — reset your password",
    resetIntro: "Someone (hopefully you) asked to reset the password of your FATE account.",
    resetAction: "Set a new password",
    resetExpiry: "The link works once and expires in 30 minutes.",
    resetIgnore: "If you did not ask for this, ignore this email; your password stays the same.",
    deviceSubject: (code: string) => `FATE — sign-in code ${code}`,
    deviceIntro: "Someone signed in to your FATE account from a new device:",
    deviceCode: "Verification code",
    deviceAction: "Confirm this device",
    deviceExpiry: "The code and the link expire in 15 minutes.",
    deviceIgnore:
      "If this was not you, do not enter the code and change your password: someone else seems to know it.",
    verifySubject: (code: string) => `FATE — email confirmation code ${code}`,
    verifyIntro: "To finish creating your FATE account, enter this code on the sign-in page:",
    verifyExpiry: "The code works once and expires in 15 minutes.",
    verifyIgnore: "If you did not sign up for FATE, ignore this email.",
  },
} as const;

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function layout(paragraphs: string[], action: { label: string; href: string } | null, extra = "") {
  const body = paragraphs.map((text) => `<p style="margin:0 0 14px">${escape(text)}</p>`);
  return `<!doctype html><html><body style="margin:0;background:#16120d;padding:32px 12px;font-family:Georgia,serif;color:#e8dcc2">
<div style="max-width:480px;margin:0 auto;border:1px solid #7a6233;padding:28px 24px;background:#1f1a13">
<p style="margin:0 0 18px;letter-spacing:.3em;color:#c9a55a;font-size:13px">FATE</p>
${body[0]}${extra}
${action ? `<p style="margin:22px 0"><a href="${escape(action.href)}" style="display:inline-block;padding:10px 18px;border:1px solid #c9a55a;color:#f3e6c4;text-decoration:none">${escape(action.label)}</a></p>` : '<div style="height:18px"></div>'}
${body.slice(1).join("\n")}
</div></body></html>`;
}

export function passwordResetMail(to: string, language: MailLanguage, link: string): MailMessage {
  const c = copy[language];
  return {
    to,
    subject: c.resetSubject,
    text: [c.resetIntro, "", `${c.resetAction}: ${link}`, "", c.resetExpiry, c.resetIgnore].join(
      "\n",
    ),
    html: layout([c.resetIntro, c.resetExpiry, c.resetIgnore], {
      label: c.resetAction,
      href: link,
    }),
  };
}

export function newDeviceMail(
  to: string,
  language: MailLanguage,
  code: string,
  link: string,
  userAgent: string | null,
): MailMessage {
  const c = copy[language];
  const device = userAgent ?? "—";
  const codeBlock = `<p style="margin:0 0 6px;color:#a8977a;font-size:13px">${escape(device)}</p>
<p style="margin:18px 0 4px;color:#a8977a;font-size:13px">${escape(c.deviceCode)}</p>
<p style="margin:0;font-size:30px;letter-spacing:.35em;color:#f3e6c4">${code}</p>`;
  return {
    to,
    subject: c.deviceSubject(code),
    text: [
      c.deviceIntro,
      device,
      "",
      `${c.deviceCode}: ${code}`,
      `${c.deviceAction}: ${link}`,
      "",
      c.deviceExpiry,
      c.deviceIgnore,
    ].join("\n"),
    html: layout(
      [c.deviceIntro, c.deviceExpiry, c.deviceIgnore],
      { label: c.deviceAction, href: link },
      codeBlock,
    ),
  };
}

export function emailVerificationMail(
  to: string,
  language: MailLanguage,
  code: string,
): MailMessage {
  const c = copy[language];
  const codeBlock = `<p style="margin:18px 0 4px;color:#a8977a;font-size:13px">${escape(c.deviceCode)}</p>
<p style="margin:0;font-size:30px;letter-spacing:.35em;color:#f3e6c4">${code}</p>`;
  return {
    to,
    subject: c.verifySubject(code),
    text: [c.verifyIntro, "", `${c.deviceCode}: ${code}`, "", c.verifyExpiry, c.verifyIgnore].join(
      "\n",
    ),
    html: layout([c.verifyIntro, c.verifyExpiry, c.verifyIgnore], null, codeBlock),
  };
}
