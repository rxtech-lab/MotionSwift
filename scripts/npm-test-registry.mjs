// Serve only the candidate archives so npx exercises registry resolution before a release exists.
import {execFileSync} from 'node:child_process';
import {createReadStream, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {fingerprint} from './npm-archives.mjs';

const [addressFile, ...tarballs] = process.argv.slice(2);
const packages = await Promise.all(tarballs.map(async file => {
  const manifest = JSON.parse(execFileSync('tar', ['-xOzf', file, 'package/package.json']));
  return {file, manifest, integrity: await fingerprint(file), tarPath: '/' + manifest.name + '/-/package.tgz'};
}));
const server = createServer((request, response) => {
  const path = decodeURIComponent(request.url);
  for (const {file, manifest, integrity, tarPath} of packages) {
    if (path === tarPath) {
      response.setHeader('content-type', 'application/octet-stream');
      createReadStream(file).pipe(response);
      return;
    }
    if (path === '/' + manifest.name) {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({
        name: manifest.name,
        'dist-tags': {latest: manifest.version},
        versions: {[manifest.version]: {...manifest, dist: {tarball: origin + tarPath, integrity}}},
      }));
      return;
    }
  }
  response.writeHead(404).end();
});
let origin;
server.listen(0, '127.0.0.1', () => {
  origin = `http://127.0.0.1:${server.address().port}`;
  writeFileSync(addressFile, origin);
});
