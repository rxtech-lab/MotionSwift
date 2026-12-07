export const defaultLocale = 'en';

export const localeNames = {
  en: 'English',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  ja: '日本語',
};

export const locales = Object.keys(localeNames);
export const localizedLocales = locales.filter(locale => locale !== defaultLocale);
export const isLocalized = locale => localizedLocales.includes(locale);

export function localizedPath(locale, path) {
  if (locale === defaultLocale) return path;
  const suffix = path.replace(/^\/(?=[?#]|$)/, '');
  return `/${locale}${suffix}`;
}

export function unlocalizedPath(pathname) {
  const segment = pathname.split('/')[1];
  return isLocalized(segment) ? pathname.slice(segment.length + 1) || '/' : pathname;
}
