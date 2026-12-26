import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { satisfies } from 'semver';
import { parse, stringify } from 'css-what';
import { selectAll } from 'css-select';
import { Element, Text } from 'domhandler';
import { optimize } from 'svgo';

const require = createRequire(import.meta.url);
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function call(module: unknown, key: string, args: unknown[]): unknown {
  if (!record(module) || typeof module[key] !== 'function')
    throw Error('Missing compatibility export: ' + key);
  const result: unknown = Reflect.apply(module[key], undefined, args);
  return result;
}

void test('both pinned SVGO consumers resolve the reviewed patched parser', () => {
  for (const parent of ['svgo', 'css-select']) {
    const consumer = createRequire(require.resolve(parent));
    const manifest: unknown = JSON.parse(
      readFileSync(consumer.resolve('css-what/package.json'), 'utf8'),
    );
    assert.ok(record(manifest));
    assert.equal(manifest['version'], '8.1.0');
  }
  const lock: unknown = JSON.parse(
    readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'),
  );
  assert.ok(record(lock) && record(lock['packages']));
  const parserEntries = Object.entries(lock['packages']).filter(([key]) =>
    key.endsWith('/css-what'),
  );
  assert.equal(parserEntries.length, 1);
  for (const [, entry] of parserEntries) {
    assert.ok(record(entry));
    assert.equal(entry['version'], '8.1.0');
  }
});

void test('SVGO resolves the qualified selector and patched DOM adapter without a second copy', () => {
  const svgo = createRequire(require.resolve('svgo'));
  const selector = createRequire(svgo.resolve('css-select'));
  const lock: unknown = JSON.parse(
    readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'),
  );
  assert.ok(record(lock) && record(lock['packages']));
  for (const [name, consumer, range] of [
    ['css-select', svgo, '^7.0.0'],
    ['domutils', selector, '^4.1.2'],
  ] as const) {
    const key = 'node_modules/' + name;
    assert.deepEqual(
      Object.keys(lock['packages']).filter((k) => k.endsWith('/' + name)),
      [key],
    );
    const entry: unknown = lock['packages'][key];
    const base = new URL('../' + key + '/', import.meta.url);
    assert.ok(consumer.resolve(name).startsWith(fileURLToPath(base)));
    const installed: unknown = JSON.parse(readFileSync(new URL('package.json', base), 'utf8'));
    assert.ok(record(installed) && record(entry) && typeof entry['version'] === 'string');
    assert.equal(installed['version'], entry['version']);
    assert.ok(satisfies(entry['version'], range));
  }
});

void test('nested roots, sibling traversal and label text use the default DOM adapter', () => {
  const text = new Text('Panel');
  const title = new Element('title', {}, [text]);
  const shape = new Element('path', { 'data-part': 'button' });
  const group = new Element('g', {}, [title, shape]);
  title.parent = shape.parent = group;
  text.parent = title;
  title.next = shape;
  shape.prev = title;
  const selector = 'g > title:contains(Panel) + path[data-part=button]';
  assert.deepEqual(selectAll(selector, [group, shape]), [shape]);
  assert.deepEqual(call(require('css-select'), 'selectAll', [selector, [group, shape]]), [shape]);
});

void test('selector ASTs and matching remain compatible in ESM and CommonJS', () => {
  const cjsParser: unknown = require('css-what');
  for (const selector of [
    '.button',
    'g > path[data-part=action]',
    'svg :not(.hidden)',
    '[lang|=en]',
    'path, circle',
    'rect:nth-child(2)',
  ]) {
    const ast = parse(selector);
    assert.deepEqual(parse(stringify(ast)), ast);
    assert.deepEqual(call(cjsParser, 'parse', [selector]), ast);
  }
  const path = new Element('path', { class: 'accent', 'data-part': 'action' });
  const group = new Element('g', {}, [path]);
  path.parent = group;
  const root = new Element('svg', {}, [group]);
  group.parent = root;
  const selector = 'g > path.accent[data-part=action]';
  assert.deepEqual(selectAll(selector, root), [path]);
  const cjsSelect: unknown = require('css-select');
  assert.deepEqual(call(cjsSelect, 'selectAll', [selector, root]), [path]);
});

void test('SVGO style application matches the reviewed output in both module modes', () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg"><style>.accent{fill:red} g > path[data-part=action]{stroke:black}</style><g><path class="accent" data-part="action" d="M1 1L5 5"/></g></svg>';
  const expected =
    '<svg xmlns="http://www.w3.org/2000/svg"><path d="m1 1 4 4" data-part="action" style="fill:red;stroke:#000"/></svg>';
  const esm = optimize(svg);
  assert.equal(esm.data, expected);
  const cjs: unknown = require('svgo');
  const result = call(cjs, 'optimize', [svg]);
  assert.ok(record(result));
  assert.equal(result['data'], expected);
});
