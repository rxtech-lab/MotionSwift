import {notFound} from 'next/navigation';
import {defaultLocale, isLocalized} from './routing.mjs';

export async function routeLocale(params) {
  const locale = (await params)?.locale;
  if (locale === undefined) return defaultLocale;
  if (!isLocalized(locale)) notFound();
  return locale;
}
