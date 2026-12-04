import { useI18n } from "../i18n";

/*
 * Terms, Refund and Privacy pages for the payment provider's seller review (docs/payments.md).
 * They are in English on purpose: Paddle reviews them in English, and legal wording should not
 * be machine-translated. Update UPDATED whenever the text changes.
 */

const SELLER = "Maksym Zienienkov";
const CONTACT = "fatechessdev@gmail.com";
const UPDATED = "Last updated: December 5, 2026";

type LegalKind = "terms" | "privacy" | "refunds";

const DOCUMENTS: Record<LegalKind, { title: string; sections: Array<[string, string[]]> }> = {
  terms: {
    title: "Terms of Service",
    sections: [
      [
        "1. Who we are",
        [
          `FATE is an online turn-based tactical board game operated by ${SELLER} ("we"). Contact: ${CONTACT}.`,
          "Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns.",
        ],
      ],
      [
        "2. Your account",
        [
          "You need an account to play rated matches and to buy Essence. Keep your password safe; you are responsible for what happens under your account. We may suspend accounts that cheat, abuse other players or break these terms.",
        ],
      ],
      [
        "3. Essence and cosmetic items",
        [
          "Essence is the game's only currency. It can be earned by playing (matches, daily tasks, achievements) or bought in packs. It is spent in the Shop on cosmetic items: frames, seals, dice, backdrops, titles and sticker packs.",
          "Essence and items are a limited, non-transferable licence to use content inside FATE. They have no cash value, cannot be exchanged for money, sold or transferred to another account, and never affect gameplay.",
          "Prices are shown before you pay. Paddle may add sales tax or VAT for your country.",
        ],
      ],
      ["4. Refunds", ["Refunds are described in our Refund Policy at /refunds."]],
      [
        "5. Availability and changes",
        [
          "The game is provided as is. We work to keep it running but cannot promise it will always be available or free of errors. We may change, add or retire features and items; if we ever shut the game down we will announce it in advance.",
        ],
      ],
      [
        "6. Liability",
        [
          "To the extent the law allows, our liability for any claim related to FATE is limited to the amount you paid us in the 12 months before the claim. Nothing in these terms limits rights you have as a consumer under the law of your country.",
        ],
      ],
      [
        "7. Governing law",
        [
          "The law of Ukraine applies to these terms, without depriving you of the protection of the mandatory consumer law of the country where you live.",
        ],
      ],
    ],
  },
  refunds: {
    title: "Refund Policy",
    sections: [
      [
        "Essence packs",
        [
          "Purchases are processed by Paddle.com, our Merchant of Record. You can request a refund within 14 days of purchase by contacting Paddle through the link in your receipt email, or by writing to us at " +
            `${CONTACT}.`,
          "We refund an Essence pack in full if you ask within 14 days of purchase and the Essence it gave has not been spent. Essence received from a pack, including any bonus, counts as spent once your balance drops below that amount.",
          "Where the law of your country gives you further refund rights, those rights apply in addition to this policy.",
          "When a purchase is refunded or charged back, the Essence it gave is removed from your balance. If some of it was already spent, the balance goes to zero and the account may be reviewed.",
        ],
      ],
      [
        "Cosmetic items",
        [
          "Items bought with Essence stay yours after a refund. Essence earned by playing is never removed.",
        ],
      ],
    ],
  },
  privacy: {
    title: "Privacy Policy",
    sections: [
      [
        "What we collect",
        [
          "Account data: your username, email address and a hashed password. Game data: matches, moves, ratings, chat messages and the cosmetics you own. Technical data: IP address and device information used for security (sign-in protection) and abuse prevention.",
        ],
      ],
      [
        "Payments",
        [
          "Payments are handled by Paddle.com as Merchant of Record. We never see or store your card details. Paddle shares with us what we need to deliver your purchase (an order and transaction id, the item, the amount and the country).",
        ],
      ],
      [
        "How we use it",
        [
          "To run the game and your account, send account emails (sign-up confirmation, password reset, new-device codes), keep matches fair and keep the service secure. We do not sell your data and do not use it for advertising.",
        ],
      ],
      [
        "Who processes it",
        [
          "Render (server hosting), Neon (database), Vercel (website hosting), Brevo (email delivery) and Paddle (payments). They process data only to provide these services to us.",
        ],
      ],
      [
        "Your rights",
        [
          `You can ask for a copy of your data, its correction or the deletion of your account by writing to ${CONTACT}. Data is kept while your account exists and deleted within 90 days after the account is deleted, except where the law requires us to keep payment records.`,
        ],
      ],
    ],
  },
};

/** Terms, Refund and Privacy pages, linked from the Essence pack picker. */
export function LegalPage({ kind }: { kind: LegalKind }) {
  const { t } = useI18n();
  const document = DOCUMENTS[kind];
  return (
    <article className="legal-page" lang="en" dir="ltr" data-testid={`legal-${kind}`}>
      <p className="section-kicker">{t("legal.kicker")}</p>
      <h1 className="fate-brand text-2xl">{document.title}</h1>
      <p className="mt-1 text-sm text-muted">{UPDATED}</p>
      {document.sections.map(([heading, paragraphs]) => (
        <section key={heading} className="mt-5">
          <h2 className="font-display text-lg font-semibold">{heading}</h2>
          {paragraphs.map((paragraph) => (
            <p key={paragraph} className="mt-2 text-sm leading-relaxed">
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </article>
  );
}

export function TermsPage() {
  return <LegalPage kind="terms" />;
}
export function RefundsPage() {
  return <LegalPage kind="refunds" />;
}
export function PrivacyPage() {
  return <LegalPage kind="privacy" />;
}
