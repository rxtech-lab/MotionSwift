import {defaultLocale, locales, localizedPath} from './routing.mjs';

const publicSiteURL = 'https://www.motionswift.dev';
const localSiteURL = 'http://localhost:3000';
export const siteURL = new URL(process.env.BENCHMARK_SITE_URL || publicSiteURL).origin;
export const indexablePaths = ['/', '/examples', '/examples/github-recap', '/benchmarks', '/main'];
export const socialImageSize = {width:1200, height:630};

const openGraphLocales = {en:'en_US', 'zh-CN':'zh_CN', 'zh-TW':'zh_TW', ja:'ja_JP'};
const shareImageOrigin = process.env.NODE_ENV === 'development' || siteURL === localSiteURL
  ? localSiteURL
  : publicSiteURL;

export function languageAlternates(path) {
  return Object.fromEntries([...locales, 'x-default'].map(locale => [
    locale, new URL(localizedPath(locale === 'x-default' ? defaultLocale : locale, path), siteURL).href,
  ]));
}

export function localizedMetadata(locale, path, metadata) {
  const languages = languageAlternates(path);
  const canonical = languages[locale];
  return {
    ...metadata,
    alternates: {canonical, languages},
    ...(metadata.openGraph && {openGraph:{...metadata.openGraph, url:canonical}}),
  };
}

export function localizedShareMetadata(locale, path, {title, description}, {card, alt}) {
  const image = {url:new URL(`/og/${card}.png`, shareImageOrigin).href, alt};
  return localizedMetadata(locale, path, {
    title, description,
    openGraph: {
      type:'website', siteName:'MotionSwift', locale:openGraphLocales[locale], title, description,
      images:[{...image, ...socialImageSize, type:'image/png'}],
    },
    twitter: {card:'summary_large_image', title, description, images:[image]},
  });
}
