import {ImageResponse} from 'next/og';
import {HEIGHT, WIDTH, heroFrame} from '@/compositions/hero-scene';
import {marketingMessages} from '@/lib/i18n/marketing.mjs';
import {defaultLocale} from '@/lib/i18n/routing.mjs';
import {socialImageSize} from '@/lib/i18n/seo.mjs';
import {RecapCard} from './recap-card';

const {heroCaptionCompatibility, heroCaptionEditor} = marketingMessages(defaultLocale);
const cards = new Map([
  ['landing.png', {frame:46, captions:[heroCaptionCompatibility, heroCaptionEditor]}],
  ['examples.png', {
    frame:66, title:['EXAMPLE', 'GALLERY'], captions:['MOTIONSWIFT STUDIO'],
    orbit:{outer:['REACT', 'WASM', 'STUDIO'], inner:['SCENES', 'CLIPS']},
  }],
  ['benchmarks.png', {
    frame:25, title:['RENDER', 'TIMINGS'], captions:['MOTIONSWIFT BENCHMARKS'],
    orbit:{outer:['SKIA', 'METAL', 'CPU'], inner:['MAIN', 'PR']},
  }],
]);

export async function GET(_request, {params}) {
  const name = (await params).image;
  if (name === 'github-recap.png') {
    const {width, height} = socialImageSize;
    const image = new ImageResponse(<RecapCard width={width} height={height}/>,
      {width, height, headers:{'Cache-Control':'public, max-age=3600'}});
    return new Response(await image.arrayBuffer(), {headers:image.headers});
  }
  const card = cards.get(name);
  if (!card) return new Response(null, {status:404});

  const {frame, ...props} = card;
  const {background, shapes} = heroFrame(frame, {...props, theme:'dark', locale:defaultLocale});
  const {width, height} = socialImageSize;
  const scale = width / WIDTH;
  const top = (height - HEIGHT * scale) / 2;
  const image = new ImageResponse(
    <div style={{display:'flex', position:'relative', width, height, backgroundColor:background, overflow:'hidden'}}>
      {shapes.map((shape, index) => <div key={index} style={{
        position:'absolute', left:shape.x * scale, top:top + shape.y * scale,
        width:shape.width * scale, height:shape.height * scale,
        borderRadius:shape.radius * scale, backgroundColor:shape.color,
      }}/>)}</div>,
    {width, height, headers:{'Cache-Control':'public, max-age=3600'}},
  );
  return new Response(await image.arrayBuffer(), {headers:image.headers});
}
