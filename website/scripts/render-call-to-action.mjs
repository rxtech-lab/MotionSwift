import {execFileSync} from 'node:child_process';
import {copyFile, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {marketingMessages} from '../lib/i18n/marketing.mjs';
import {locales} from '../lib/i18n/routing.mjs';

// Run on macOS after building the native CLI. The website serves the resulting PNGs directly.
const cli = fileURLToPath(new URL('../../.build/release/motionswift', import.meta.url));
const composition = new URL('../compositions/call-to-action.tsx', import.meta.url);
const fonts = new URL('../../Examples/BrowserTitles/public/', import.meta.url);
const output = new URL('../public/call-to-action/', import.meta.url);
const project = await mkdtemp(join(tmpdir(), 'motionswift-call-to-action-'));

try {
  await mkdir(join(project, 'public'));
  await Promise.all([
    copyFile(composition, join(project, 'index.tsx')),
    copyFile(new URL('fonts.json', fonts), join(project, 'public', 'fonts.json')),
    copyFile(new URL('PressStart2P-Regular.ttf', fonts), join(project, 'public', 'PressStart2P-Regular.ttf')),
  ]);
  const frames = [];
  for (const theme of ['light', 'dark']) {
    frames.push({id: 'CallToActionBackdrop', file: `backdrop-${theme}.png`, props: {theme}});
    for (const locale of locales) {
      const {finalTitle, native} = marketingMessages(locale);
      const [before, after] = finalTitle.split('{native}');
      frames.push({
        id: `CallToAction-${locale}`,
        file: `title-${locale}-${theme}.png`,
        props: {theme, locale, before, native, after},
      });
    }
  }
  for (const {id, file, props} of frames) {
    execFileSync(cli, ['still', '--project', project, '--entry', 'index.tsx', id,
      join(project, file), '--backend=cpu', '--scale=2', '--props', JSON.stringify(props)], {stdio: 'inherit'});
  }
  await mkdir(output, {recursive: true});
  await Promise.all(frames.map(({file}) => copyFile(join(project, file), new URL(file, output))));
} finally {
  await rm(project, {recursive: true, force: true});
}
