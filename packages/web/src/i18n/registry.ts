import { initialLocales, localeLoaders, type LocaleResource } from "./localeData";

export type { LocaleResource } from "./localeData";

export const localeRegistry = [
  { code: "uk", label: "Українська", direction: "ltr" },
  { code: "en", label: "English", direction: "ltr" },
  { code: "pl", label: "Polski", direction: "ltr" },
  { code: "de", label: "Deutsch", direction: "ltr" },
  { code: "fr", label: "Français", direction: "ltr" },
  { code: "es", label: "Español", direction: "ltr" },
  { code: "pt-BR", label: "Português (Brasil)", direction: "ltr" },
  { code: "tr", label: "Türkçe", direction: "ltr" },
  { code: "ja", label: "日本語", direction: "ltr" },
  { code: "ko", label: "한국어", direction: "ltr" },
  { code: "zh-CN", label: "简体中文", direction: "ltr" },
  { code: "he", label: "עברית", direction: "rtl" },
] as const satisfies ReadonlyArray<{
  code: string;
  label: string;
  direction: "ltr" | "rtl";
}>;

export type Language = (typeof localeRegistry)[number]["code"];
export function isLanguage(value: unknown): value is Language {
  return localeRegistry.some((locale) => locale.code === value);
}
/**
 * Each language's strings once loaded. A language not loaded yet reads as empty here, so its
 * texts fall back to English until `loadLocale` brings it.
 */
export const locales = Object.fromEntries(
  localeRegistry.map((locale) => [locale.code, initialLocales[locale.code] ?? {}]),
) as Record<Language, LocaleResource>;

const loading = new Map<Language, Promise<void>>();
/** Brings a language's strings; resolves at once for one already here. */
export function loadLocale(code: Language): Promise<void> {
  if (Object.keys(locales[code]).length > 0) return Promise.resolve();
  const load = localeLoaders[code];
  if (!load) return Promise.resolve();
  let pending = loading.get(code);
  if (!pending) {
    pending = load().then(
      (resource) => {
        locales[code] = resource;
      },
      () => {
        loading.delete(code);
      },
    );
    loading.set(code, pending);
  }
  return pending;
}

export function languageName(code: Language): string {
  return localeRegistry.find((locale) => locale.code === code)?.label ?? "English";
}

export function normalizeLanguage(value?: string | null): Language | undefined {
  if (!value) return undefined;
  const normalized = value.trim().replace(/_/g, "-").toLowerCase();
  const exact = localeRegistry.find((locale) => locale.code.toLowerCase() === normalized);
  if (exact) return exact.code;
  const base = normalized.split("-")[0];
  if (base === "iw") return "he";
  // Portuguese defaults to the product's Brazilian locale. Traditional Chinese
  // is deliberately unsupported; never silently select Simplified Chinese for it.
  if (base === "pt") return "pt-BR";
  if (base === "zh") {
    if (/(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/.test(normalized)) return undefined;
    if (normalized === "zh" || /(?:^|-)(?:hans|cn|sg)(?:-|$)/.test(normalized)) return "zh-CN";
    return undefined;
  }
  return localeRegistry.find((locale) => locale.code === base)?.code;
}
