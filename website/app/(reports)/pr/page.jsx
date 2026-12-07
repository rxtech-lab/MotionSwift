import {redirect,notFound} from 'next/navigation';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';

export const instant = false;

export default async function OpenPull({params, searchParams}) {
  const locale = await routeLocale(params);
  const {number} = await searchParams;
  if (!/^[1-9]\d*$/.test(number)) notFound();
  redirect(localizedPath(locale,'/pr/' + number));
}
