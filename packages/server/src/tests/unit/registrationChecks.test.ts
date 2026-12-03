import assert from "node:assert/strict";
import { test } from "node:test";
import { checkEmailDomain, type DomainResolver } from "../../auth/emailDomain";
import { passwordWeakness } from "../../auth/passwordPolicy";
import { emailVerificationMail } from "../../mail/templates";

const identity = { email: "lena.smith@example.com", username: "LenaTheBold" };

test("common passwords and common words with an ending are refused", () => {
  for (const password of [
    "password",
    "Password123",
    "qwerty!!!",
    "P@ssw0rd",
    "Iloveyou2024",
    "12345678",
    "dragon_99",
    "ПАРОЛЬ123",
  ])
    assert.equal(passwordWeakness(password, identity), "PASSWORD_TOO_COMMON", password);
});

test("passwords built from the email or username are refused", () => {
  for (const password of [
    "lenathebold1",
    "my lena.smith pass",
    "lena.smith@example.com",
    "xLENATHEBOLDx",
  ])
    assert.equal(passwordWeakness(password, identity), "PASSWORD_MATCHES_IDENTITY", password);
  // Short handles are not matched inside unrelated passwords.
  assert.equal(passwordWeakness("bob-lantern-river", { username: "bob" }), null);
});

test("passwords without variety are refused", () => {
  for (const password of ["aaaaaaaaaa", "abababab", "9182736455", "abcdefghij", "zyxwvuts"])
    assert.equal(passwordWeakness(password, identity), "PASSWORD_TOO_SIMPLE", password);
});

test("ordinary strong passwords pass", () => {
  for (const password of [
    "lantern under quiet hills",
    "Fate-browser-test-password-123!",
    "x7#Kq9!mPz",
  ])
    assert.equal(passwordWeakness(password, identity), null, password);
});

function resolver(answers: {
  mx?: () => Promise<{ exchange: string; priority: number }[]>;
  a?: () => Promise<string[]>;
  aaaa?: () => Promise<string[]>;
}): DomainResolver {
  const none = () => Promise.reject(Object.assign(new Error("no data"), { code: "ENODATA" }));
  return {
    resolveMx: answers.mx ?? none,
    resolve4: answers.a ?? none,
    resolve6: answers.aaaa ?? none,
  };
}
const missing = () => Promise.reject(Object.assign(new Error("nx"), { code: "ENOTFOUND" }));

test("email domains: MX or an address accepts, a missing domain refuses", async () => {
  const mx = resolver({ mx: async () => [{ exchange: "mx.mail.test", priority: 10 }] });
  assert.equal(await checkEmailDomain("a@mail.org", mx), "ok");
  assert.equal(
    await checkEmailDomain("a@mail.org", resolver({ a: async () => ["192.0.2.1"] })),
    "ok",
  );
  const gone = resolver({ mx: missing, a: missing, aaaa: missing });
  assert.equal(await checkEmailDomain("a@no-such-domain.org", gone), "undeliverable");
  assert.equal(await checkEmailDomain("a@nomail.org", resolver({})), "undeliverable");
  const nullMx = resolver({ mx: async () => [{ exchange: ".", priority: 0 }] });
  assert.equal(await checkEmailDomain("a@nullmx.org", nullMx), "undeliverable");
});

test("email domains fail open on lookup errors and timeouts, and skip reserved names", async () => {
  const broken = resolver({
    mx: () => Promise.reject(Object.assign(new Error("servfail"), { code: "ESERVFAIL" })),
  });
  assert.equal(await checkEmailDomain("a@flaky.org", broken), "unknown");
  const slow = resolver({ mx: () => new Promise(() => undefined) });
  assert.equal(await checkEmailDomain("a@slow.org", slow, 20), "unknown");
  const never = resolver({ mx: () => assert.fail("reserved names are not looked up") });
  for (const email of ["p@example.com", "p@journey.test", "p@box.localhost", "p@x.example"])
    assert.equal(await checkEmailDomain(email, never), "ok", email);
});

test("the sign-up email carries the code in the account's language", () => {
  const uk = emailVerificationMail("p@example.com", "uk", "042917");
  assert.match(uk.subject, /042917/);
  assert.match(uk.text, /Код підтвердження: 042917/);
  assert(!uk.html.includes("<a "));
  assert.match(
    emailVerificationMail("p@example.com", "en", "000111").text,
    /Verification code: 000111/,
  );
});
