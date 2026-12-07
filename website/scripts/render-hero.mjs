import {execFileSync} from 'node:child_process';
import {copyFile, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {marketingMessages} from '../lib/i18n/marketing.mjs';
import {locales} from '../lib/i18n/routing.mjs';

const cli = fileURLToPath(new URL('../../.build/release/motionswift', import.meta.url));
const output = new URL('../public/hero/', import.meta.url);
const project = await mkdtemp(join(tmpdir(), 'motionswift-hero-'));

try {
  await Promise.all(['hero.tsx', 'hero-scene.js'].map(file =>
    copyFile(new URL(`../compositions/${file}`, import.meta.url), join(project, file))));

  const entry = ['--project', project, '--entry', 'hero.tsx', 'LandingHero'];
  const files = [];
  for (const locale of locales) {
    const {heroCaptionCompatibility, heroCaptionEditor} = marketingMessages(locale);
    const captions = [heroCaptionCompatibility, heroCaptionEditor];
    for (const theme of ['light', 'dark']) {
      const name = `${locale}-${theme}`;
      const poster = `${name}.png`;
      const video = `${name}.mp4`;
      const encoded = join(project, `${name}-encoded.mp4`);
      const renderOptions = ['--backend=cpu', '--props=' + JSON.stringify({locale, theme, captions})];

      execFileSync(cli, ['still', ...entry, join(project, poster), '--frame=0', ...renderOptions], {stdio: 'inherit'});
      execFileSync(cli, ['render', ...entry, encoded, '--codec=h264', '--quality=20', '--concurrency=4', ...renderOptions], {stdio: 'inherit'});
      execFileSync('ffmpeg', ['-v', 'error', '-i', encoded, '-c', 'copy', '-movflags', '+faststart', join(project, video)], {stdio: 'inherit'});
      files.push(poster, video);
    }
  }

  await mkdir(output, {recursive: true});
  await Promise.all(files.map(file => copyFile(join(project, file), new URL(file, output))));
} finally {
  await rm(project, {recursive: true, force: true});
}
