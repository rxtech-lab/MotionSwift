import {connection} from 'next/server';
import {publicExamples} from '@/lib/apps/store.mjs';
import {githubRecapExample, videoExamples} from '@/lib/examples.mjs';
import {languageAlternates, siteURL} from '@/lib/i18n/seo.mjs';
import {locales} from '@/lib/i18n/routing.mjs';

const indexablePaths = ['/', '/examples', githubRecapExample.href, ...videoExamples.map(item => item.detailPath), '/benchmarks', '/main'];

export default async function sitemap() {
  await connection();
  const apps = await publicExamples().catch(error => {
    console.error('Could not load published examples for the sitemap', error);
    return [];
  });
  const localizedPages = indexablePaths.flatMap(path => {
    const languages = languageAlternates(path);
    return locales.map(locale => ({url:languages[locale], alternates:{languages}}));
  });
  return [...localizedPages, ...apps.map(({href}) => ({url:new URL(href, siteURL).href}))];
}
