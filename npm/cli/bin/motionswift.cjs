#!/usr/bin/env node
const {spawn, execFileSync} = require('node:child_process');
const path = require('node:path');
const {version} = require('../package.json');

function run(args) {
  if (args.length === 1 && ['--version', '-v'].includes(args[0])) {
    console.log(version);
    return;
  }
  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    throw new Error(`MotionSwift requires an Apple Silicon Mac running arm64 Node.js. Detected ${process.platform}/${process.arch}.`);
  }

  const platformPackage = '@motionswift/cli-darwin-arm64';
  let manifest;
  try {
    manifest = require.resolve(platformPackage + '/package.json');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error(`Install ${platformPackage}@${version} or reinstall @motionswift/cli with npm --include=optional.`);
  }
  const platform = require(manifest);
  if (platform.version !== version) {
    throw new Error(`Expected ${platformPackage}@${version}, found ${platform.version}. Reinstall @motionswift/cli.`);
  }
  const minimum = platform.motionswift.minimumMacOS;
  const current = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();
  const versionParts = (value) => value.split('.').concat(['0', '0']).slice(0, 3).join('.');
  if (versionParts(current).localeCompare(versionParts(minimum), 'en', {numeric: true}) < 0) {
    throw new Error(`MotionSwift ${version} requires macOS ${minimum} or later. Detected macOS ${current}.`);
  }

  const payload = path.join(path.dirname(manifest), 'payload');
  const child = spawn(path.join(payload, 'motionswift'), args, {
    stdio: 'inherit',
    env: {...process.env, PATH: [path.join(payload, 'helpers'), process.env.PATH].filter(Boolean).join(path.delimiter)},
  });
  const forward = (signal) => child.kill(signal);
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const signal of signals) process.on(signal, forward);
  child.once('error', (error) => {
    console.error(`motionswift: ${error.message}`);
    process.exitCode = 1;
  });
  child.once('close', (code, signal) => {
    for (const name of signals) process.removeListener(name, forward);
    if (signal) process.kill(process.pid, signal);
    else if (!process.exitCode) process.exitCode = code ?? 1;
  });
}

try {
  run(process.argv.slice(2));
} catch (error) {
  console.error(`motionswift: ${error.message}`);
  process.exitCode = 1;
}
