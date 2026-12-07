// Standalone acceptance harness. The consumer container gets this script, the fixtures and the archives.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {once} from 'node:events';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const [mode, command, fixturePath, ffmpeg = 'ffmpeg', ffprobe = 'ffprobe'] = process.argv.slice(2);
assert.ok(['native', 'install'].includes(mode));
const fixtures = resolve(fixturePath);
const temp = mkdtempSync(join(tmpdir(), 'motionswift-check-'));
const cli = mode === 'install' ? ['--offline', '@motionswift/cli'] : [];
const project = mode === 'install' ? process.cwd() : temp;
const call = (...args) => execFileSync(command, [...cli, ...args], {cwd: project, encoding: 'utf8', timeout: 120000});
const raw = (file, format, args = []) => execFileSync(ffmpeg, ['-v', 'error', '-i', file, ...args,
  '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', format, 'pipe:1']);
const streams = file => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file])).streams;
function pixel(bytes, width, x, y, channels = 3) {
  const start = channels * (y * width + x);
  return [...bytes.subarray(start, start + 3)];
}

async function bindAndReleasePort(port) {
  const listener = createServer().listen(port, '127.0.0.1');
  await once(listener, 'listening');
  const bound = listener.address().port;
  const closed = once(listener, 'close');
  listener.close();
  await closed;
  return bound;
}

async function checkGraphShutdown(root) {
  const port = await bindAndReleasePort(0);
  for (const signal of ['SIGHUP', 'SIGTERM', 'SIGINT']) {
    const child = spawn(command, ['serve-graph', '--project', root, '--entry', 'src/index.tsx', '--port', String(port)],
      {stdio: ['ignore', 'ignore', 'inherit']});
    const exited = once(child, 'exit');
    let watchdog;
    try {
      let healthy = false;
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline && child.exitCode === null && child.signalCode === null) {
        const response = await fetch(`http://127.0.0.1:${port}/health`,
          {headers: {Connection: 'close'}, signal: AbortSignal.timeout(500)}).catch(() => undefined);
        if (response?.status === 200 && await response.text() === 'ok') { healthy = true; break; }
        await delay(50);
      }
      assert.ok(healthy, `serve-graph did not become healthy before testing ${signal}`);
      watchdog = setTimeout(() => child.kill('SIGKILL'), 3000);
      assert.ok(child.kill(signal));
      const [code, received] = await exited;
      assert.ok(received === signal || code === 0, `serve-graph shutdown after ${signal}: ${received ?? code}`);
      await bindAndReleasePort(port);
      console.log(`serve-graph exited on ${signal} and released its port`);
    } finally {
      clearTimeout(watchdog);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await exited;
    }
  }
}

async function failures(output, root) {
  const original = readFileSync(output);
  assert.throws(() => call('check', '--project', root, 'src/missing.tsx'), /does not exist/);
  if (process.platform === 'linux') {
    for (const [option, diagnostic] of [['--backend=gpu', /--backend=cpu/], ['--encoder=videotoolbox', /--encoder=software/]]) {
      assert.throws(() => call('render', '--project', root, 'MovingSquare', output, option), diagnostic);
    }
  }

  // Interpose only on the build CLI's encoder. Let its real preflight succeed.
  const bin = join(temp, 'fake-bin');
  mkdirSync(bin);
  const fake = join(bin, 'ffmpeg');
  writeFileSync(fake, `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (!args.at(-1).includes('/segment-')) {
  process.exit(require('node:child_process').spawnSync(process.env.REAL_FFMPEG, args, {stdio: 'inherit'}).status ?? 1);
}
fs.writeFileSync(process.env.ENCODER_PID, String(process.pid));
let received = 0;
process.stdin.on('data', chunk => received += chunk.length);
process.stdin.on('end', () => {
  if (process.env.HOLD === 'yes') setInterval(() => {}, 500);
  else { console.error('encoder closed after ' + received + ' bytes'); process.exit(42); }
});\n`, {mode: 0o755});
  const real = execFileSync('which', [ffmpeg], {encoding: 'utf8'}).trim();
  for (const hold of [false, true]) {
    const pidFile = join(temp, 'encoder-' + hold);
    const child = spawn(command, ['render', '--project', root, 'MovingSquare', output], {
      cwd: project, env: {...process.env, PATH: bin + ':' + process.env.PATH, HOLD: hold ? 'yes' : 'no',
        REAL_FFMPEG: real, ENCODER_PID: pidFile}, stdio: ['ignore', 'ignore', 'pipe']});
    let diagnostic = '';
    child.stderr.on('data', chunk => diagnostic += chunk);
    const exit = new Promise((res, rej) => { child.once('close', res); child.once('error', rej); });
    const watchdog = setTimeout(() => child.kill('SIGKILL'), 60000);
    try {
      if (hold) {
        for (let i = 0; !existsSync(pidFile) && child.exitCode === null && i < 300; i++) await delay(100);
        assert.ok(existsSync(pidFile), diagnostic || 'encoder did not start');
        child.kill('SIGTERM');
      }
      const code = await exit;
      assert.ok(Number.isInteger(code) && code !== 0, diagnostic);
      assert.match(diagnostic, hold ? /cancelled/i : /encoder closed after 36864 bytes[\s\S]*ffmpeg exited with status 42/);
      assert.deepEqual(readFileSync(output), original, 'Existing MP4 changed');
      assert.ok(!readdirSync(dirname(output)).some(name => name.startsWith('.motionswift-')), 'Scratch survived');
      assert.throws(() => process.kill(Number(readFileSync(pidFile, 'utf8')), 0), {code: 'ESRCH'});
    } finally {
      clearTimeout(watchdog);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
  }
}

try {
  const root = mode === 'install' ? project : join(fixtures, 'frames');
  if (mode === 'install') cpSync(join(fixtures, 'frames/src'), join(project, 'src'), {recursive: true});
  const selection = mode === 'install' ? [] : ['--project', root];
  const timing = join(temp, 'compile.json');
  const catalog = JSON.parse(call('list', ...selection, 'src/index.tsx', '--compile-timing-json', timing));
  assert.deepEqual(catalog.map(x => x.id), ['MovingSquare']);
  const sample = readFileSync(timing, 'utf8');
  assert.ok(JSON.parse(sample).compileMs > 0);
  const firstFrame = join(temp, 'frame-zero.png');
  call('still', ...selection, 'src/index.tsx', 'MovingSquare', firstFrame, '--frame=0');
  assert.equal(raw(firstFrame, 'rgb24').length, 96 * 32 * 3);
  assert.equal(readFileSync(timing, 'utf8'), sample);
  assert.deepEqual(JSON.parse(call('check', ...selection, 'src/index.tsx')), []);
  const movie = join(temp, 'ordered.mp4');
  call('render', ...selection, 'src/index.tsx', 'MovingSquare', movie);
  const [stream, ...others] = streams(movie);
  assert.equal(others.length, 0);
  assert.deepEqual([stream.codec_name, stream.width, stream.height, stream.nb_read_frames, stream.avg_frame_rate],
    ['h264', 96, 32, '3', '12/1']);
  const frames = raw(movie, 'rgb24');
  assert.equal(frames.length, 3 * 96 * 32 * 3, `${process.arch} decoded ${frames.length} bytes`);
  for (let frame = 0; frame < 3; frame++) {
    const picture = frames.subarray(frame * 96 * 32 * 3);
    const samples = [16, 48, 80].map(x => pixel(picture, 96, x, 16));
    assert.ok(samples.every((rgb, i) => rgb.every(v => i === frame ? v >= 235 : v <= 20)),
      `${process.arch} frame ${frame}: ${JSON.stringify(samples)}`);
  }
  if (mode === 'native') {
    if (process.platform === 'darwin') await checkGraphShutdown(root);
    await failures(movie, root);
    const media = join(temp, 'media');
    cpSync(join(fixtures, 'media'), media, {recursive: true});
    call('render', '--project', media, 'Media', movie);
    const tracks = streams(movie);
    const video = tracks.find(t => t.codec_type === 'video');
    assert.deepEqual([video.codec_name, video.pix_fmt, video.width, video.height, video.nb_read_frames, Number(video.duration)],
      ['h264', 'yuv420p', 192, 96, '4', 0.5]);
    const audio = tracks.find(t => t.codec_type === 'audio');
    assert.equal(audio.codec_name, 'aac');
    assert.ok(Math.abs(Number(audio.duration) - 0.5) < 0.022);
    const pcm = execFileSync(ffmpeg, ['-v', 'error', '-i', movie, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1']);
    for (let f = 0; f < 4; f++) {
      let sum = 0;
      for (let i = f * 6000 + 512; i < (f + 1) * 6000 - 512; i++) sum += pcm.readFloatLE(i * 4) ** 2;
      const rms = Math.sqrt(sum / (6000 - 1024));
      assert.ok(f === 2 ? rms > 0.04 : rms < 0.003, `${process.arch} audio frame ${f}: RMS ${rms}`);
    }
    const pictures = raw(movie, 'rgb24', ['-map', '0:v:0']);
    const frameBytes = 192 * 96 * 3;
    assert.equal(pictures.length, 4 * frameBytes, `${process.arch}: incomplete decoded Media video`);
    for (const f of [0, 2]) {
      const picture = pictures.subarray(f * frameBytes, (f + 1) * frameBytes);
      const png = join(temp, 'still.png');
      call('still', '--project', media, 'Media', png, '--frame=' + f);
      const actual = raw(png, 'rgba');
      const expected = raw(join(media, 'reference', f + '.png'), 'rgba');
      assert.equal(actual.length, expected.length);
      for (const [label, x, y, color] of [
        ['Trimmed source frame', 32, 48, f === 0 ? [0, 254, 0] : [0, 0, 252]],
        ['Transparent red over black', 96, 48, [127, 0, 0]],
        ['Supplied Ahem glyph', 154, 46, [255, 255, 255]],
        ['Right glyph boundary', 162, 46, [0, 0, 0]],
      ]) {
        const sample = pixel(picture, 192, x, y);
        // H.264 quantization and YUV-to-RGB conversion can shift the channels of these interior pixels.
        assert.ok(sample.every((channel, i) => Math.abs(channel - color[i]) <= 12),
          `${process.arch} MP4 frame ${f} ${label} (${x}, ${y}): expected ${color} ±12, got ${sample}`);
        assert.deepEqual(pixel(actual, 192, x, y, 4), color, label);
      }
      let changed = 0;
      for (let i = 0; i < actual.length; i += 4) if (actual.readUInt32LE(i) !== expected.readUInt32LE(i)) changed++;
      assert.ok(changed / (192 * 96) <= 0.003, `${process.arch} media frame ${f}: ${changed}/18432 pixels differ from macOS`);
      console.log(`${process.platform}/${process.arch} Media frame ${f} passed MP4 pixel checks with ${changed}/18432 differing PNG pixels`);
    }
    rmSync(join(media, 'public/Ahem.ttf'));
    assert.throws(() => call('check', '--project', media), /Cannot load font 'Fixture Sans'.*Ahem.ttf/);
  }
  console.log(`${process.platform}/${process.arch}: ${mode} acceptance passed`);
} finally { rmSync(temp, {recursive: true, force: true}); }
