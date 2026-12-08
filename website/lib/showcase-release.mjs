import {repositoryURL} from '../components/landing/data.js';

const appcastURL = 'https://update.motion.rxfilm.app/appcast.xml';
const downloadPrefix = repositoryURL + '/releases/download/';

export async function showcaseRelease() {
  try {
    const response = await fetch(appcastURL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;

    // The release workflow validates and publishes one Sparkle item.
    const appcast = await response.text();
    const item = appcast.match(/<item\b[^<>]*>([\s\S]*?)<\/item>/)?.[1];
    const version = item?.match(/<sparkle:shortVersionString>\s*(\d+\.\d+\.\d+)\s*<\/sparkle:shortVersionString>/)?.[1];
    const dmg = item?.match(/<enclosure\b[^<>]*\surl\s*=\s*(["'])([^"']+)\1/)?.[2];
    if (!version || !dmg?.startsWith(downloadPrefix) || !dmg.endsWith('.dmg')) return null;
    return {version, dmg};
  } catch {
    return null;
  }
}
