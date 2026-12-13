import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.md': 'text/plain; charset=utf-8',
};
export function serve(port = 0) {
  return new Promise((done, reject) => {
    const server = createServer(async (req, res) => {
      try {
        const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const modulePath = ['/model.mjs', '/exports.mjs'].includes(path)
          ? '/.build/editor' + path
          : path;
        const file = resolve(root, '.' + (path === '/' ? '/index.html' : modulePath));
        if (
          !file.startsWith(root + sep) ||
          file.split(sep).slice(-1)[0].startsWith('.') ||
          !Object.hasOwn(mime, extname(file))
        ) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const bytes = await readFile(file);
        res.writeHead(200, {
          'Content-Type': mime[extname(file)],
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(bytes);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => done(server));
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await serve(Number(process.env.PORT || 8080));
  console.log('Arcade Builders: http://127.0.0.1:' + server.address().port);
}
