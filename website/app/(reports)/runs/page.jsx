import {redirect,notFound} from 'next/navigation';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';

export const instant = false;

export default async function OpenRun({params, searchParams}) {
  const locale = await routeLocale(params);
  const {run} = await searchParams;
  if (typeof run !== 'string' || !/^[1-9]\d*-[1-9]\d*$/.test(run)) notFound();
  redirect(localizedPath(locale,'/runs/' + run));
}
