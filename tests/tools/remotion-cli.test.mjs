import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

const binary = path.resolve(process.env.MOTIONSWIFT_BIN ?? path.join(import.meta.dirname, '../../.build/release/motionswift'));

test('Remotion-style CLI invocation works in an existing project', (t) => {
  const project = mkdtempSync(path.join(tmpdir(), 'motionswift-cli-'));
  t.after(() => rmSync(project, {recursive: true, force: true}));
  mkdirSync(path.join(project, 'src'));
  writeFileSync(path.join(project, 'src/index.tsx'), `
    import React from 'react';
    import {AbsoluteFill, Composition, registerRoot} from 'remotion';
    const Clip = ({color}: {color: string}) => <AbsoluteFill style={{backgroundColor: color}} />;
    registerRoot(() => <Composition id="Demo" component={Clip} defaultProps={{color: 'red'}}
      width={32} height={32} fps={24} durationInFrames={2} />);
  `);
  writeFileSync(path.join(project, 'custom.mjs'), 'import "./src/index";\n');
  writeFileSync(path.join(project, 'props.json'), '{"color":"blue"}');

  function cli(args, error) {
    const result = spawnSync(binary, args, {cwd: project, encoding: 'utf8'});
    if (result.error) throw result.error;
    assert.equal(result.status, error ? 1 : 0, [args.join(' '), result.stdout, result.stderr].join('\n'));
    if (error) assert.match(result.stderr, error);
    return result.stdout;
  }
  assert.equal(JSON.parse(cli(['list']))[0].id, 'Demo');
  assert.equal(JSON.parse(cli(['list', 'custom.mjs']))[0].id, 'Demo');
  cli(['render', 'custom.mjs', 'Demo', '--props={"color":"blue"}']);
  const rendered = path.join(project, 'out/Demo.mp4');
  assert.equal(readFileSync(rendered).subarray(4, 8).toString(), 'ftyp');
  const decoded = spawnSync('ffmpeg', ['-v', 'error', '-i', rendered, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
  assert.equal(decoded.status, 0, decoded.stderr.toString());
  assert.equal(decoded.stdout.length, 32 * 32 * 3 * 2);
  assert.ok(decoded.stdout[2] > 240 && decoded.stdout[0] < 15, 'video uses the blue input prop');

  cli(['still', '--project', project, '--entry', 'src/index.tsx', 'Demo', 'nested/legacy.png', '--props', 'props.json']);
  cli(['still', 'Demo', '--props', '{"color":"blue"}']);
  assert.deepEqual(readFileSync(path.join(project, 'out/Demo.png')), readFileSync(path.join(project, 'nested/legacy.png')));
  cli(['render', 'src/index.tsx', 'Demo', 'nested/export.mp4', '--frames=0-0']);
  cli(['render', 'Demo', '--props={'], /Invalid JSON in --props/);
  cli(['render', 'Demo', '--props=[]'], /--props must contain a JSON object/);
  cli(['render', 'Demo', '--props', 'missing.json'], /Cannot read --props file missing.json/);
  cli(['render', 'Demo', '--props=', 'out.mp4'], /Missing value: --props/);
  cli(['render', 'src/index.tsx', 'Demo', 'out.mp4', '--entry=custom.mjs'], /both positionally and with --entry/);
  cli(['render', 'missing.ts', 'Demo', 'out.mp4'], /Entry file does not exist: .*missing.ts/);
  cli(['render', 'Missing'], /Unknown composition: Missing\. Available: Demo/);
  cli(['render'], /Specify a composition ID\. Available: Demo/);
  rmSync(path.join(project, 'src/index.tsx'));
  cli(['render', 'Demo'], /No Remotion entry found.*--entry/);
});
