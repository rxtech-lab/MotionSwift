import {defaultLocale, locales} from './routing.mjs';

// Each row contains English, Simplified Chinese, Traditional Chinese, and Japanese.
export function selectMessages(locale, dictionary) {
  const column = locales.indexOf(locale ?? defaultLocale);
  return Object.fromEntries(Object.entries(dictionary).map(([key, translations]) => [key, translations[column] ?? translations[0]]));
}
