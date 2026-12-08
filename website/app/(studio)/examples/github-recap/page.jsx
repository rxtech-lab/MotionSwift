import GitHubRecap from '@/components/recap/github-recap';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedShareMetadata} from '@/lib/i18n/seo.mjs';

export async function generateMetadata({params}) {
  return localizedShareMetadata(await routeLocale(params),'/examples/github-recap',{title:'GitHub Recap — your year in code, as a film',
    description:'Turn a year of GitHub contributions into a personalized 30-, 60-, or 90-second video, rendered in your browser.'},
  {card:'github-recap',alt:'GitHub Recap — a contribution calendar spelling RECAP above a video timeline'});
}

export default async function Page({params}) {
  return <GitHubRecap locale={await routeLocale(params)}/>;
}
