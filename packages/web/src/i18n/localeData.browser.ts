/**
 * The browser's locales: Ukrainian and English ship with the app (English is every language's
 * fallback), the others are fetched when chosen. Swapped in for localeData.ts by vite.config.ts.
 */
import { en } from "./locales/en";
import { uk } from "./locales/uk";
import type { LocaleCode, LocaleResource } from "./localeData";

export type { LocaleCode, LocaleResource } from "./localeData";

export const initialLocales: Partial<Record<LocaleCode, LocaleResource>> = { uk, en };

const json = (load: () => Promise<{ default: unknown }>) => () =>
  load().then((module) => module.default as LocaleResource);

export const localeLoaders: Partial<Record<LocaleCode, () => Promise<LocaleResource>>> = {
  pl: json(() => import("./locales/pl.json")),
  de: json(() => import("./locales/de.json")),
  fr: json(() => import("./locales/fr.json")),
  es: json(() => import("./locales/es.json")),
  "pt-BR": json(() => import("./locales/pt-BR.json")),
  tr: json(() => import("./locales/tr.json")),
  ja: json(() => import("./locales/ja.json")),
  ko: json(() => import("./locales/ko.json")),
  "zh-CN": json(() => import("./locales/zh-CN.json")),
  he: json(() => import("./locales/he.json")),
};
