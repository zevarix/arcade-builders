import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Server } from 'node:http';
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stylesRoot = resolve(root, 'styles');
const stylesRootLower = stylesRoot.toLowerCase();
const stylesRootPrefixLower = (stylesRoot + sep).toLowerCase();
const authoredStylePath = /^\/[a-z0-9-]+\.css$/;
const mime: Readonly<Record<string, string>> = {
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
function isMainEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const self = fileURLToPath(import.meta.url);
  try {
    return realpathSync(resolve(entry)) === realpathSync(self);
  } catch {
    return resolve(entry) === self;
  }
}
export function serve(port = 0): Promise<Server> {
  return new Promise<Server>((done, reject) => {
    async function respond(req: IncomingMessage, res: ServerResponse): Promise<void> {
      try {
        const rawUrl = req.url ?? '/';
        const rawPath = rawUrl.split(/[?#]/, 1)[0] ?? '';
        if (!rawPath.startsWith('/') || rawPath.startsWith('//') || rawPath.includes('\\')) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const parsed = new URL(rawUrl, 'http://localhost');
        if (parsed.origin !== 'http://localhost') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const path = decodeURIComponent(parsed.pathname);
        if (path.includes('\\') || path.includes('\0')) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const isAuthoredStyle = authoredStylePath.test(path);
        const mappedPath =
          [
            '/app.mjs',
            '/dev/studio.mjs',
            '/model.mjs',
            '/exports.mjs',
            '/layout-model.mjs',
            '/group-copy-model.mjs',
            '/edit-model.mjs',
            '/decal-model.mjs',
            '/svg-model.mjs',
          ].includes(path) || /^\/(?:editor|hardware)\/[a-z-]+\.mjs$/.test(path)
            ? '/.build/editor' + path
            : isAuthoredStyle
              ? '/styles' + path
              : path;
        const file = resolve(root, '.' + (path === '/' ? '/index.html' : mappedPath));
        const fileLower = file.toLowerCase();
        if (
          !file.startsWith(root + sep) ||
          (!isAuthoredStyle &&
            (fileLower === stylesRootLower || fileLower.startsWith(stylesRootPrefixLower))) ||
          (file.split(sep).at(-1) ?? '').startsWith('.') ||
          !Object.hasOwn(mime, extname(file))
        ) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const bytes = await readFile(file);
        res.writeHead(200, {
          'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(bytes);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    }
    const server = createServer((req, res) => {
      void respond(req, res);
    });
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => done(server));
  });
}
if (isMainEntry()) {
  const server = await serve(Number(process.env['PORT'] ?? 8080));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing TCP server address');
  console.log('Arcade Builders: http://127.0.0.1:' + address.port);
}
