// Serves the development build of the demo for the e2e tests: node e2e/server.mjs <root> <port>
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'dist/demo/browser');
const port = Number(process.argv[3] || 4311);
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error(`No build in ${root}: run npm run build-e2e first`);
  process.exit(1);
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let file = path.join(root, path.normalize(decodeURIComponent(url.pathname)));
    // the demo's routes are served by its index.html
    const inRoot = !path.relative(root, file).startsWith('..');
    if (!inRoot || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(root, 'index.html');
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  })
  .listen(port, '127.0.0.1', () => console.log(`e2e server on http://127.0.0.1:${port}/`));
