import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';

const size = '3840x2160';
const layers = [
  {color: '0x28365e@1', spacing: 480},
  {color: '0xa65c4f@0.65', spacing: 384},
  {color: '0x3b8b89@0.50', spacing: 320},
  {color: '0xc4a85f@0.35', spacing: 240},
];

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}

export function generateLyricAssets(publicDir) {
  mkdirSync(publicDir, {recursive: true});
  for (const [index, {color, spacing}] of layers.entries()) {
    const image = `color=c=${color}:s=${size}:r=1,format=rgba,drawgrid=w=${spacing}:h=${spacing}:t=6:c=white@0.18`;
    ffmpeg([
      '-f', 'lavfi', '-i', image, '-frames:v', '1', '-threads', '1', '-update', '1',
      join(publicDir, `layer-${index + 1}.png`),
    ]);
  }

  // A moving, long-GOP source exercises sustained decoding and seeks between keyframes.
  ffmpeg([
    '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=30:duration=4`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-threads', '4',
    '-g', '60', '-keyint_min', '60', '-sc_threshold', '0', '-pix_fmt', 'yuv420p',
    join(publicDir, 'footage.mp4'),
  ]);
}
