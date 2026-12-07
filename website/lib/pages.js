import {cache} from 'react';
import {notFound} from 'next/navigation';
import {getRun} from './store.mjs';
import {branch, headlineText} from './compare.mjs';
import {repository, siteOrigin} from './db.mjs';
import {localizedMetadata} from './i18n/seo.mjs';

export const readRun = cache(async id => {
  if (typeof id !== 'string' || !/^[1-9]\d*-[1-9]\d*$/.test(id)) notFound();
  const run = await getRun(id);
  if (!run) notFound();
  return run;
});
function fetchPulls(path, options) {
  const root = process.env.BENCHMARK_GITHUB_API || 'https://api.github.com';
  return fetch(`${root}/repos/${repository}/pulls${path}`, {
    ...options, headers:{Accept:'application/vnd.github+json', 'User-Agent':'MotionSwift-Benchmarks',
      ...(process.env.GITHUB_READ_TOKEN && {Authorization:'Bearer ' + process.env.GITHUB_READ_TOKEN})},
  });
}
export const readPull = cache(async number => {
  const res = await fetchPulls('/' + number, {cache:'no-store'});
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error('GitHub could not resolve the current PR head (' + res.status + ')');
  const pull = await res.json();
  return {number:pull.number, title:pull.title, headSha:pull.head.sha};
});
export async function readPullBranches(numbers) {
  const remaining = new Set(numbers.filter(number => number !== null));
  const branches = new Map();
  const signal = AbortSignal.timeout(2500);
  try {
    for (let page = 1; remaining.size; page++) {
      const res = await fetchPulls(`?state=all&per_page=100&page=${page}`, {
        signal, next:{revalidate:300, tags:['benchmarks']},
      });
      if (!res.ok) break;
      for (const {number, head} of await res.json()) {
        if (!remaining.delete(number) || !head?.ref) continue;
        branches.set(number, head.repo?.full_name === repository ? head.ref : (head.label ?? head.ref));
      }
      if (!res.headers.get('link')?.includes('rel="next"')) break;
    }
  } catch {
    // Branch names are optional when GitHub is unavailable.
  }
  return branches;
}
export const timingURL = (id, suite, key, baseline) => '/runs/' + id + '/timing?' +
  new URLSearchParams({suite, workload:key, ...(baseline && {baseline})});
export function previewMeta(title, description, path, image) {
  const origin = siteOrigin();
  return {title, description, openGraph:{type:'website', title, description, url:origin + path,
    images:[{url:origin + image, width:1200, height:630, alt:title + ' · ' + description}]},
    twitter:{card:'summary_large_image',title,description,images:[origin + image]}};
}
export function runMeta(run, view, path = '/runs/' + run.id) {
  const description = headlineText({...run.headline,text:view.text(run.headline.text)}) + ' · ' + view.status(run.workflowOutcome);
  return localizedMetadata(view.locale, path, previewMeta(branch(run) + ' · ' + run.title, description,
    view.href(path), '/runs/' + run.id + '/preview.png'));
}
