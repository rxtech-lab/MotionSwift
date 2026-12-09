import {crystalOrbitExample, showcaseExamples} from './editor/showcase.mjs';

export const githubRecapExample = {
  id:'github-recap', title:'GitHub Recap', href:'/examples/github-recap', poster:'/github-recap/cover.png',
};

export const videoExamples = showcaseExamples.map(example => {
  const slug = example.id.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  return {...example, slug, detailPath:`/examples/${slug}`};
});

export function showcaseVideoPath(id) {
  return id === crystalOrbitExample.id ? null : `/showcase/${encodeURIComponent(id)}.mp4`;
}

export function showcaseEditorPath(id) {
  return `/editor/new?example=${encodeURIComponent(id)}`;
}
