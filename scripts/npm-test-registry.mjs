// Serve only the two packed artifacts so npx exercises registry resolution before a release exists.
import {execFileSync} from 'node:child_process';
import {createReadStream, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';

const [addressFile, ...tarballs] = process.argv.slice(2);
const packages = tarballs.map((file) => {
  const manifest = JSON.parse(execFileSync('tar', ['-xOzf', file, 'package/package.json']));
  return {file, manifest, tarPath: '/' + manifest.name + '/-/package.tgz'};
});
const server = createServer((request, response) => {
  const path = decodeURIComponent(request.url);
  for (const {file, manifest, tarPath} of packages) {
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
        versions: {[manifest.version]: {...manifest, dist: {tarball: origin + tarPath}}},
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
