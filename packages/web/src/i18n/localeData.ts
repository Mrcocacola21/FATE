/**
 * Every locale's strings, read at once. Tests and other Node tools use this module; the browser
 * build swaps it for localeData.browser.ts (see vite.config.ts), which ships Ukrainian and English
 * and fetches the other languages when they are chosen.
 */
import { en } from "./locales/en";
import { uk } from "./locales/uk";
import pl from "./locales/pl.json";
import de from "./locales/de.json";
import fr from "./locales/fr.json";
import es from "./locales/es.json";
import ptBR from "./locales/pt-BR.json";
import tr from "./locales/tr.json";
import ja from "./locales/ja.json";
import ko from "./locales/ko.json";
import zhCN from "./locales/zh-CN.json";
import he from "./locales/he.json";

export interface LocaleResource {
  [key: string]: string | LocaleResource;
}
export type LocaleCode =
  | "uk"
  | "en"
  | "pl"
  | "de"
  | "fr"
  | "es"
  | "pt-BR"
  | "tr"
  | "ja"
  | "ko"
  | "zh-CN"
  | "he";

/** The locales available without waiting. */
export const initialLocales: Partial<Record<LocaleCode, LocaleResource>> = {
  uk,
  en,
  pl,
  de,
  fr,
  es,
  "pt-BR": ptBR,
  tr,
  ja,
  ko,
  "zh-CN": zhCN,
  he,
};

/** Fetches a locale that is not among the initial ones. */
export const localeLoaders: Partial<Record<LocaleCode, () => Promise<LocaleResource>>> = {};
