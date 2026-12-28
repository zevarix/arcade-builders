import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectUpstream } from './check-upstream.mts';

function snapshot() {
  const rows = new Map<string, unknown>();
  function add(
    name: string,
    version: string,
    dependencies: Record<string, string> = {},
    peerDependencies: Record<string, string> = {},
  ) {
    rows.set(name, { name, version, dependencies, peerDependencies });
  }
  add('typescript', '7.1.2');
  for (const name of [
    'typescript-eslint',
    '@typescript-eslint/parser',
    '@typescript-eslint/typescript-estree',
  ])
    add(name, '8.77.0', {}, { typescript: '>=4.8.4 <6.1.0' });
  add('svgo', '4.1.0', { 'css-select': '^6.0.0', 'css-what': '^7.0.0' });
  add('css-select', '7.0.0', { 'css-what': '^8.0.0', domutils: '^4.0.2' });
  add('css-what', '8.1.0');
  add('domutils', '4.1.2', { 'dom-serializer': '^3.2.0' });
  add('dom-serializer', '3.2.0');
  return { add, rows, flags: () => inspectUpstream(rows).map((x) => x.candidate) };
}
void test('Upstream readiness requires every parser and selector edge and a reviewed version floor', () => {
  const { add, flags } = snapshot();
  assert.deepEqual(flags(), [false, false]);
  for (const name of ['typescript-eslint', '@typescript-eslint/parser'])
    add(name, '9.0.0', {}, { typescript: '^7' });
  add('svgo', '4.2.0', { 'css-select': '^7', 'css-what': '^7' });
  assert.deepEqual(flags(), [false, false]);
  add('@typescript-eslint/typescript-estree', '9.0.0', {}, { typescript: '^7.1' });
  add('svgo', '4.2.0', { 'css-select': '^7', 'css-what': '^8' });
  assert.deepEqual(flags(), [true, true]);
  add('css-what', '8.0.0');
  assert.deepEqual(flags(), [true, false]);
  add('typescript', '8.0.0');
  assert.deepEqual(flags(), [false, false]);
});
void test('Upstream lookup rejects partial, invalid and prerelease responses', () => {
  const { rows, add, flags } = snapshot();
  add('svgo', '4.1.0', { 'css-select': '', 'css-what': '^7' });
  assert.throws(flags, /range/);
  add('svgo', '5.0.0-beta.1');
  assert.throws(flags, /stable/);
  rows.delete('typescript');
  assert.throws(flags, /metadata/);
});
