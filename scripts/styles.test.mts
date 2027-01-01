import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { cp, mkdtemp, readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  authoredStylesheets,
  emitStylesheets,
  minifiedStylesheets,
  minifyStylesheet,
  validateAuthoredStylesheets,
} from './assemble-site.mts';
import { serve } from './serve.mts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stylesDir = join(repoRoot, 'styles');

function rawGetStatus(port: number, rawPath: string): Promise<number> {
  return new Promise<number>((done, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: 'GET', path: rawPath }, (res) => {
      res.resume();
      res.once('end', () => done(res.statusCode ?? 0));
    });
    req.once('error', reject);
    req.end();
  });
}

void test('repository root has zero CSS files and all 44 authored stylesheets live under styles/', async () => {
  const rootEntries = await readdir(repoRoot, { withFileTypes: true });
  const rootCss = rootEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
    .map((entry) => entry.name);
  assert.deepEqual(rootCss, [], 'No authored *.css files should remain at repository root');

  const styleEntries = await readdir(stylesDir, { withFileTypes: true });
  const styleFiles = styleEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
    .map((entry) => entry.name)
    .sort();
  assert.equal(styleFiles.length, 44, 'Expected all 44 authored stylesheets under styles/');
  assert.equal(authoredStylesheets.length, 44);
  assert.equal(minifiedStylesheets.length, 28);
  assert.equal(authoredStylesheets.length - minifiedStylesheets.length, 16);
  assert.deepEqual([...authoredStylesheets].sort(), styleFiles);

  // Vendored and development-only stylesheets stay in their dedicated directories.
  for (const preserved of ['vendor/themes.css', 'vendor/mode-control.css', 'dev/studio.css']) {
    assert.ok((await stat(join(repoRoot, preserved))).isFile(), preserved + ' must remain intact');
  }
});

void test('site assembler covers every stylesheet in styles/, emits to output root, and rejects drift', async () => {
  await validateAuthoredStylesheets(stylesDir);

  const tempDir = await mkdtemp(join(tmpdir(), 'arcade-styles-test-'));
  try {
    const outDir = join(tempDir, 'out');
    const copyStylesDir = join(tempDir, 'styles-copy');
    await cp(stylesDir, copyStylesDir, { recursive: true });

    // Emit authored stylesheets into a clean output directory (must not create output/styles/).
    await cp(join(repoRoot, '.nojekyll'), join(outDir, '.nojekyll'));
    await emitStylesheets(outDir, stylesDir);
    const outEntries = await readdir(outDir, { withFileTypes: true });
    assert.equal(
      outEntries.some((entry) => entry.name === 'styles'),
      false,
      'Emitted output must not include a styles/ directory',
    );
    const emittedCss = outEntries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
      .map((entry) => entry.name)
      .sort();
    assert.deepEqual(emittedCss, [...authoredStylesheets].sort());

    const minifiedSet = new Set(minifiedStylesheets);
    for (const name of authoredStylesheets) {
      const sourcePath = join(stylesDir, name);
      const outPath = join(outDir, name);
      if (minifiedSet.has(name)) {
        const expected = minifyStylesheet(await readFile(sourcePath, 'utf8'));
        assert.equal(await readFile(outPath, 'utf8'), expected, 'Minified CSS mismatch: ' + name);
      } else {
        assert.deepEqual(
          await readFile(outPath),
          await readFile(sourcePath),
          'Verbatim CSS mismatch: ' + name,
        );
      }
    }

    // Adding an unlisted stylesheet to styles/ fails closed.
    const extraPath = join(copyStylesDir, 'unlisted-extra.css');
    await writeFile(extraPath, 'body { color: red; }\n', 'utf8');
    await assert.rejects(validateAuthoredStylesheets(copyStylesDir), /Unlisted stylesheets/);
    await unlink(extraPath);

    // Removing an expected stylesheet from styles/ also fails closed.
    await unlink(join(copyStylesDir, 'styles.css'));
    await assert.rejects(validateAuthoredStylesheets(copyStylesDir), /Missing stylesheets/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

void test('dev server serves styles/*.css at /<name>.css, preserves vendor/dev CSS, and rejects /styles/...', async () => {
  const server = await serve(0);
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const origin = 'http://127.0.0.1:' + address.port;

    for (const name of authoredStylesheets) {
      const response = await fetch(origin + '/' + name);
      assert.equal(response.status, 200, 'Expected 200 for /' + name);
      assert.equal(
        response.headers.get('content-type'),
        'text/css; charset=utf-8',
        'Expected text/css charset utf-8 for /' + name,
      );
      const body = Buffer.from(await response.arrayBuffer());
      assert.deepEqual(
        body,
        await readFile(join(stylesDir, name)),
        'Served bytes must match styles/' + name,
      );
    }

    for (const preserved of ['/vendor/themes.css', '/vendor/mode-control.css', '/dev/studio.css']) {
      const response = await fetch(origin + preserved);
      assert.equal(response.status, 200, 'Expected 200 for ' + preserved);
      assert.equal(response.headers.get('content-type'), 'text/css; charset=utf-8');
      const body = Buffer.from(await response.arrayBuffer());
      assert.deepEqual(body, await readFile(join(repoRoot, preserved.slice(1))));
    }

    for (const blocked of [
      '/styles/styles.css',
      '/styles/cabinet.css',
      '/STYLES/styles.css',
      '/Styles/cabinet.css',
      '/%53tyles/styles.css',
      '/styles/',
      '/styles',
      '/foo/%2e%2e/styles/styles.css',
      '//styles/styles.css',
      '//styles/cabinet.css',
      '//anyhost/styles.css',
      '/\\styles/styles.css',
      '/styles%5cstyles.css',
      '/styles.css%00',
      '/nonexistent-stylesheet.css',
    ]) {
      const status = await rawGetStatus(address.port, blocked);
      assert.equal(status, 404, 'Expected 404 for raw request ' + blocked);
    }
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});
