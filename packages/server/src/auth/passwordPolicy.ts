/**
 * Local password checks: no external API and no network. The list holds passwords that top
 * every public breach list, plus base words that only gain digits or symbols at the end.
 */
const COMMON_PASSWORDS = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "0987654321",
  "87654321",
  "00000000",
  "11111111",
  "12341234",
  "11223344",
  "123123123",
  "12121212",
  "66666666",
  "88888888",
  "99999999",
  "password",
  "password1",
  "password12",
  "password123",
  "passw0rd",
  "p@ssw0rd",
  "p@ssword",
  "qwerty12",
  "qwerty123",
  "qwertyui",
  "qwertyuiop",
  "1q2w3e4r",
  "1q2w3e4r5t",
  "q1w2e3r4",
  "1qaz2wsx",
  "zaq12wsx",
  "qazwsxedc",
  "asdfghjk",
  "asdfghjkl",
  "zxcvbnm1",
  "zxcvbnma",
  "asdasdasd",
  "qweqweqwe",
  "123qweasd",
  "qwe123qwe",
  "abc12345",
  "abcd1234",
  "a1b2c3d4",
  "iloveyou",
  "iloveyou1",
  "loveyou1",
  "lovelove",
  "babygirl",
  "princess",
  "sunshine",
  "superman",
  "batman12",
  "trustno1",
  "football",
  "football1",
  "baseball",
  "liverpool",
  "chelsea1",
  "arsenal1",
  "starwars",
  "whatever",
  "computer",
  "internet",
  "samsung1",
  "michelle",
  "jennifer",
  "corvette",
  "mercedes",
  "pokemon1",
  "minecraft",
  "fortnite",
  "welcome1",
  "welcome123",
  "admin123",
  "administrator",
  "letmein1",
  "changeme",
  "changeme1",
  "dragon12",
  "monkey12",
  "master12",
  "shadow12",
  "michael1",
  "charlie1",
  "freedom1",
  "hello123",
  "hellohello",
  "jordan23",
  "secret12",
  "test1234",
  "testtest",
  "guest123",
  "qwerty1234",
  "1234qwer",
  "qwer1234",
  "aaaaaaaa",
  "abcdefgh",
  "abcdefg1",
  "йцукенгш",
  "йцукен123",
  "пароль123",
  "parol123",
  "parolparol",
  "fate1234",
  "fatefate",
  "grimoire",
  "grimoire1",
]);

const COMMON_BASES = new Set([
  "password",
  "passw0rd",
  "qwerty",
  "qwertyuiop",
  "iloveyou",
  "admin",
  "welcome",
  "letmein",
  "monkey",
  "dragon",
  "master",
  "football",
  "baseball",
  "superman",
  "batman",
  "princess",
  "sunshine",
  "shadow",
  "michael",
  "charlie",
  "freedom",
  "starwars",
  "pokemon",
  "minecraft",
  "fortnite",
  "hello",
  "secret",
  "test",
  "guest",
  "login",
  "user",
  "abc",
  "abcd",
  "asdf",
  "zxcv",
  "parol",
  "пароль",
  "fate",
  "grimoire",
]);

export type PasswordWeakness =
  | "PASSWORD_TOO_COMMON"
  | "PASSWORD_MATCHES_IDENTITY"
  | "PASSWORD_TOO_SIMPLE";

/** Null when acceptable; otherwise why the password is too weak. Length is checked by the schema. */
export function passwordWeakness(
  password: string,
  identity: { email?: string; username?: string },
): PasswordWeakness | null {
  const lowered = password.trim().toLowerCase();
  const compact = lowered.replace(/\s+/g, "");
  // "Password2024!" and "qwerty!!!" are a common word with an ending.
  const base = compact.replace(/[\d\W_]+$/u, "");
  if (COMMON_PASSWORDS.has(compact) || COMMON_BASES.has(base) || COMMON_BASES.has(compact))
    return "PASSWORD_TOO_COMMON";
  const email = identity.email?.trim().toLowerCase() ?? "";
  const local = email.split("@")[0] ?? "";
  const username = identity.username?.trim().toLowerCase() ?? "";
  for (const value of [email, local, username]) {
    if (
      value.length >= 4 &&
      (compact.includes(value.replace(/\s+/g, "")) || value.includes(compact))
    )
      return "PASSWORD_MATCHES_IDENTITY";
  }
  const distinct = new Set([...compact]).size;
  if (distinct < 5 || /^\d+$/.test(compact) || isRun(compact)) return "PASSWORD_TOO_SIMPLE";
  return null;
}

/** abcdefgh, 98765432: every character one step from the last. */
function isRun(value: string): boolean {
  if (value.length < 4) return false;
  const step = value.charCodeAt(1) - value.charCodeAt(0);
  if (Math.abs(step) !== 1) return false;
  for (let i = 2; i < value.length; i++)
    if (value.charCodeAt(i) - value.charCodeAt(i - 1) !== step) return false;
  return true;
}
