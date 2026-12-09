import {cache,Suspense} from 'react';
import {connection} from 'next/server';
import {notFound} from 'next/navigation';
import {SiteHeader} from '@/components/landing/site-header';
import {routeLocale} from '@/lib/i18n/route-locale';
import {siteURL} from '@/lib/i18n/seo.mjs';
import {siteMessages} from '@/lib/i18n/site.mjs';
import {publicVersion,sharedVersion} from '@/lib/apps/store.mjs';
import AppStudio from './studio';
import AppGallery from './gallery';
import AppRunner from './runner';

export const restrictedMetadata = {robots:{index:false,follow:false},referrer:'no-referrer'};
const title = 'MotionSwift Apps';
const readPublicVersion = cache(publicVersion);

export async function generatePublicAppMetadata({params}) {
  await connection();
  const {id} = await params;
  const version = await readPublicVersion(id);
  if (!version) return restrictedMetadata;
  const {title,description} = version.definition;
  return {title,description,alternates:{canonical:new URL(`/apps/${id}`, siteURL).href}};
}

function Shell({locale,children}) {
  return <div className="ms-studio-layout">
    <SiteHeader section="studio" locale={locale} copy={siteMessages(locale)}/>
    {children}
  </div>;
}

export function AppStudioPage({params}) {
  return <Suspense fallback={null}><AuthorPage params={params}/></Suspense>;
}

async function AuthorPage({params}) {
  const locale = await routeLocale(params);
  const {id} = await params ?? {};
  if (!id) return <Shell locale={locale}><main className="ms-studio"><AppGallery/></main></Shell>;
  return <main className="ms-studio ms-studio-app"><AppStudio key={id} appId={id}/></main>;
}

export function PublicAppPage({params}) {
  return <Suspense fallback={null}><RunPage params={params}/></Suspense>;
}

export function SharedAppPage({params}) {
  return <Suspense fallback={null}><RunPage params={params} shared/></Suspense>;
}

async function RunPage({params,shared}) {
  await connection();
  const locale = await routeLocale(params);
  const {id,token} = await params;
  const version = shared ? await sharedVersion(token) : await readPublicVersion(id);
  if (!version) notFound();
  const definition = version.definition;
  const soundtrackUrl = definition.soundtrack ? '/api/apps/'+version.id+'/soundtrack'+(shared ? '?share='+token : '?public=1') : undefined;
  return <Shell locale={locale}><main className="ms-studio ms-app-workspace ms-app-visitor">
    <header className="ms-app-heading"><div><p className="ms-app-step">{title}</p>
      <h1>{definition.title}</h1><p>{definition.description}</p>
    </div></header>
    <AppRunner key={version.id} definition={definition} soundtrackUrl={soundtrackUrl}/>
  </main></Shell>;
}
