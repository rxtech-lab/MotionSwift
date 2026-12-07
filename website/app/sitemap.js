import {indexablePaths, languageAlternates} from '@/lib/i18n/seo.mjs';
import {locales} from '@/lib/i18n/routing.mjs';

export default function sitemap() {
  return indexablePaths.flatMap(path => {
    const languages = languageAlternates(path);
    return locales.map(locale => ({url:languages[locale], alternates:{languages}}));
  });
}
