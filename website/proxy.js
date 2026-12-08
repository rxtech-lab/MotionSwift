import {NextResponse} from 'next/server';
import {privateHeaders} from './lib/editor/account.mjs';
import {publicAddress} from './lib/apps/store.mjs';

export const config = {matcher:['/apps/:id','/zh-CN/apps/:id','/zh-TW/apps/:id','/ja/apps/:id']};

export async function proxy(request) {
  const url = new URL(request.url);
  const id = url.pathname.split('/').at(-1);
  const pinned = await publicAddress(id);
  // The status must be set before the React page starts streaming.
  if (!pinned) return NextResponse.rewrite(new URL('/404',url),{status:404,headers:privateHeaders});
  if (pinned !== id) {
    url.pathname = url.pathname.slice(0,-id.length)+pinned;
    return NextResponse.redirect(url,{status:307,headers:privateHeaders});
  }
  return NextResponse.next({headers:privateHeaders});
}
