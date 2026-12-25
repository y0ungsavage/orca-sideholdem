import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../lib/storage';
import { en } from './en';
import { zh, type TranslationKey } from './zh';

export type Locale = 'zh-CN' | 'en';
export type { TranslationKey };

export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_STORAGE_KEY = 'side_holdem_locale_v1';

export const SUPPORTED_LOCALES: ReadonlyArray<{ id: Locale; nativeLabel: string }> = [
  { id: 'en', nativeLabel: 'English' },
  { id: 'zh-CN', nativeLabel: '简体中文' },
] as const;

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  'zh-CN': zh,
  en,
};

function syncDocumentLang(locale: Locale): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale;
  }
}

let currentLocale: Locale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

syncDocumentLang(currentLocale);

export function normalizeLocale(value: unknown): Locale {
  return value === 'zh-CN' ? 'zh-CN' : 'en';
}

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getLocale(): Locale {
  return currentLocale;
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLocale(next: Locale, options?: { persist?: boolean }): void {
  const normalized = normalizeLocale(next);
  const changed = normalized !== currentLocale;
  currentLocale = normalized;
  syncDocumentLang(normalized);
  if (changed) {
    notifyListeners();
  }
  if (options?.persist !== false) {
    void writeStored(LOCALE_STORAGE_KEY, normalized);
  }
}

export async function hydrateLocale(): Promise<Locale> {
  const stored = await readStored<unknown>(LOCALE_STORAGE_KEY);
  const normalized = normalizeLocale(stored);
  const changed = normalized !== currentLocale;
  currentLocale = normalized;
  syncDocumentLang(normalized);
  if (changed) {
    notifyListeners();
  }
  return normalized;
}

export function t(
  key: TranslationKey,
  params?: Record<string, string | number>,
  locale: Locale = currentLocale
): string {
  const dict = DICTIONARIES[locale] ?? DICTIONARIES[DEFAULT_LOCALE];
  const template = dict[key] ?? DICTIONARIES[DEFAULT_LOCALE][key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    if (Object.prototype.hasOwnProperty.call(params, token)) {
      return String(params[token]);
    }
    return match;
  });
}

export function useLocale(): {
  locale: Locale;
  setLocale: typeof setLocale;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
} {
  const locale = useSyncExternalStore(subscribeLocale, getLocale, getLocale);
  return {
    locale,
    setLocale,
    t: (key, params) => t(key, params, locale),
  };
}
