import {cache} from 'react';
import {notFound} from 'next/navigation';
import {getRun} from './store.mjs';
import {branch, headlineText, comparisonURL} from './compare.mjs';
import {repository, siteOrigin} from './db.mjs';

export const readRun = cache(async id => {
  if (typeof id !== 'string' || !/^[1-9]\d*-[1-9]\d*$/.test(id)) notFound();
  const run = await getRun(id);
  if (!run) notFound();
  return run;
});
export const readPull = cache(async number => {
  const root = process.env.BENCHMARK_GITHUB_API || 'https://api.github.com';
  const res = await fetch(`${root}/repos/${repository}/pulls/${number}`, {
    cache:'no-store', headers:{Accept:'application/vnd.github+json', 'User-Agent':'MotionSwift-Benchmarks',
      ...(process.env.GITHUB_READ_TOKEN && {Authorization:'Bearer ' + process.env.GITHUB_READ_TOKEN})},
  });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error('GitHub could not resolve the current PR head (' + res.status + ')');
  const pull = await res.json();
  return {number:pull.number, title:pull.title, headSha:pull.head.sha};
});
export const timingURL = (id, suite, key, baseline) => '/runs/' + id + '/timing?' +
  new URLSearchParams({suite, workload:key, ...(baseline && {baseline})});
export function previewMeta(title, description, path, image) {
  const origin = siteOrigin();
  return {title, description, openGraph:{type:'website', title, description, url:origin + path,
    images:[{url:origin + image, width:1200, height:630, alt:title + ' · ' + description}]},
    twitter:{card:'summary_large_image',title,description,images:[origin + image]}};
}
export function runMeta(run, path = '/runs/' + run.id) {
  return previewMeta(branch(run) + ' · ' + run.title, headlineText(run.headline) + ' · ' + run.workflowOutcome,
    path, '/runs/' + run.id + '/preview.png');
}
export function comparisonMeta(left, right, headline) {
  const path = comparisonURL(left.id,right.id);
  return previewMeta('Compare ' + branch(left) + ' and ' + branch(right), headline,
    path, path.replace('/compare?', '/compare/preview.png?'));
}
