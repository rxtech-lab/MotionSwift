import {cacheTag, cacheLife, revalidateTag} from 'next/cache';
import {getSummary, getPull, history} from './store.mjs';

export async function catalog() {
  'use cache: remote';
  cacheTag('benchmarks');
  cacheLife({stale: 0, revalidate: 300, expire: 3600});
  return getSummary();
}
export async function branchHistory(number) {
  'use cache: remote';
  cacheTag(number ? 'pr-' + number : 'main');
  cacheLife({stale: 0, revalidate: 300, expire: 3600});
  const [pull, attempts] = await Promise.all([number ? getPull(number) : null, history(number)]);
  return {pull, attempts};
}
export function invalidate(number) {
  for (const tag of ['benchmarks', number ? 'pr-' + number : 'main']) revalidateTag(tag, {expire: 0});
}
