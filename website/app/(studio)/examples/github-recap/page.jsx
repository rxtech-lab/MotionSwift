import GitHubRecap from '@/components/recap/github-recap';
import {githubRecapExample} from '@/lib/examples.mjs';
import {recapMessages} from '@/lib/i18n/recap.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedShareMetadata} from '@/lib/i18n/seo.mjs';

export async function generateMetadata({params}) {
  const locale = await routeLocale(params);
  const t = recapMessages(locale);
  return localizedShareMetadata(locale,githubRecapExample.href,
    {title:t.metaTitle,description:t.metaDescription},
    {card:'github-recap',alt:t.metaImageAlt});
}

export default async function Page({params}) {
  return <GitHubRecap locale={await routeLocale(params)}/>;
}
