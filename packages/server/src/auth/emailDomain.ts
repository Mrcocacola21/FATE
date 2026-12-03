import { promises as dns } from "node:dns";

export interface DomainResolver {
  resolveMx(domain: string): Promise<{ exchange: string; priority: number }[]>;
  resolve4(domain: string): Promise<string[]>;
  resolve6(domain: string): Promise<string[]>;
}

/** Test and documentation names never resolve; they are accepted without a lookup. */
const RESERVED = /(^|\.)(test|example|localhost|local)$|^example\.(com|net|org)$/i;
const ABSENT = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);

export type DomainVerdict = "ok" | "undeliverable" | "unknown";

const absent = (error: unknown) =>
  ABSENT.has(String((error as { code?: unknown } | null)?.code ?? ""));

/**
 * Whether the email's domain can receive mail: an MX record, or an address to fall back to.
 * Only a definite "no such domain / no records" answer says undeliverable; timeouts and server
 * failures say unknown, and registration goes ahead.
 */
export async function checkEmailDomain(
  email: string,
  resolver: DomainResolver = dns,
  timeoutMs = 2500,
): Promise<DomainVerdict> {
  const domain = email.split("@")[1]?.trim().toLowerCase().replace(/\.$/, "");
  if (!domain) return "undeliverable";
  if (RESERVED.test(domain)) return "ok";
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<DomainVerdict>((resolve) => {
    timer = setTimeout(() => resolve("unknown"), timeoutMs);
  });
  const lookup = (async (): Promise<DomainVerdict> => {
    try {
      const records = await resolver.resolveMx(domain);
      // RFC 7505 "null MX": the domain says it accepts no mail.
      if (records.length === 1 && [".", ""].includes(records[0].exchange)) return "undeliverable";
      if (records.length > 0) return "ok";
    } catch (error) {
      if (!absent(error)) return "unknown";
    }
    const addresses = await Promise.allSettled([
      resolver.resolve4(domain),
      resolver.resolve6(domain),
    ]);
    if (addresses.some((result) => result.status === "fulfilled" && result.value.length > 0))
      return "ok";
    return addresses.every((result) => result.status === "rejected" && absent(result.reason))
      ? "undeliverable"
      : "unknown";
  })().catch(() => "unknown" as const);
  try {
    return await Promise.race([lookup, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
