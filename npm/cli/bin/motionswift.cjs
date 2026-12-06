#!/usr/bin/env node
const {spawn, execFileSync} = require('node:child_process');
const path = require('node:path');
const {version} = require('../package.json');

function nativePackage(platform, arch, glibc) {
  if (platform === 'linux' && ['x64', 'arm64'].includes(arch)) {
    if (!glibc) throw new Error('MotionSwift requires glibc Linux. Alpine/musl is unsupported. Use Ubuntu 24.04.');
  } else if (platform !== 'darwin' || arch !== 'arm64') {
    throw new Error(`MotionSwift supports darwin/arm64 and glibc linux/x64 or linux/arm64. Detected ${platform}/${arch}.`);
  }
  return `@motionswift/cli-${platform}-${arch}`;
}

function checkMinimum(system, current, minimum) {
  const parts = value => value.split('.').map(Number);
  const actual = parts(current);
  const required = parts(minimum);
  for (let i = 0; i < required.length; i++) {
    if ((actual[i] ?? 0) > required[i]) return;
    if ((actual[i] ?? 0) < required[i]) {
      throw new Error(`MotionSwift ${version} requires ${system} ${minimum} or later. Detected ${current}.`);
    }
  }
}

function run(args) {
  const {platform, arch} = process;
  const report = platform === 'linux' ? process.report.getReport().header : {};
  const platformPackage = nativePackage(platform, arch, report.glibcVersionRuntime);
  let manifest;
  try {
    manifest = require.resolve(platformPackage + '/package.json');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error(`Install ${platformPackage}@${version} or reinstall @motionswift/cli with npm --include=optional.`);
  }
  const installed = require(manifest);
  if (installed.version !== version) {
    throw new Error(`Expected ${platformPackage}@${version}, found ${installed.version}. Reinstall @motionswift/cli.`);
  }
  const current = platform === 'linux' ? report.glibcVersionRuntime :
    execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();
  const minimum = platform === 'linux' ? installed.motionswift.minimumGlibc : installed.motionswift.minimumMacOS;
  checkMinimum(platform === 'linux' ? 'glibc' : 'macOS', current, minimum);
  if (args.length === 1 && ['--version', '-v'].includes(args[0])) {
    console.log(version);
    return;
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

if (require.main === module) {
  try { run(process.argv.slice(2)); } catch (error) {
    console.error(`motionswift: ${error.message}`);
    process.exitCode = 1;
  }
}
module.exports = {nativePackage, checkMinimum};
