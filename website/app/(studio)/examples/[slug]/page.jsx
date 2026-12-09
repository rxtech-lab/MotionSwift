import {notFound} from 'next/navigation';
import {CrystalOrbitPreview} from '@/components/landing/crystal-orbit-preview';
import {SiteHeader} from '@/components/landing/site-header';
import {Button} from '@/components/ui/button';
import {showcaseEditorPath, showcaseVideoPath, videoExamples} from '@/lib/examples.mjs';
import {marketingMessages} from '@/lib/i18n/marketing.mjs';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {localizedMetadata} from '@/lib/i18n/seo.mjs';
import {siteMessages} from '@/lib/i18n/site.mjs';
import {studioMessages} from '@/lib/i18n/studio.mjs';

export function generateStaticParams() {
  return videoExamples.map(({slug}) => ({slug}));
}

async function exampleDetails(params) {
  const {slug} = await params;
  const item = videoExamples.find(example => example.slug === slug);
  if (!item) notFound();
  const locale = await routeLocale(params);
  const video = showcaseVideoPath(item.id);
  const description = video ? formatMessage(studioMessages(locale).showcaseDescription, item) : marketingMessages(locale).crystalDescription;
  return {item, locale, video, description};
}

export async function generateMetadata({params}) {
  const {item, locale, description} = await exampleDetails(params);
  return localizedMetadata(locale, item.detailPath, {title:item.title, description});
}

export default async function Page({params}) {
  const {item, locale, video, description} = await exampleDetails(params);
  const site = siteMessages(locale);
  return <div className="ms-studio-layout">
    <SiteHeader section="studio" locale={locale} copy={site}/>
    <main className="ms-studio">
      <div className="mx-auto grid max-w-5xl gap-6 px-5 py-12">
        <a href={localizedPath(locale,'/examples')} className="w-fit text-sm text-muted-foreground">{site.examples}</a>
        <header className="grid gap-3">
          <h1>{item.title}</h1>
          <p className="max-w-prose text-muted-foreground">{description}</p>
        </header>
        <div className="overflow-hidden rounded-xl border bg-black">
          {video ? <video src={video} poster={item.poster} width={item.width} height={item.height}
            aria-label={item.title} controls playsInline preload="none" className="block h-auto w-full"/>
            : <CrystalOrbitPreview example={item} copy={marketingMessages(locale)}/>}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Button asChild variant="outline"><a href={localizedPath(locale,showcaseEditorPath(item.id))}>
            {formatMessage(site.editExample, item)}
          </a></Button>
          <a href="/examples/showcase-licenses.txt" className="text-sm underline underline-offset-4">{site.licenses}</a>
        </div>
      </div>
    </main>
  </div>;
}
