import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminder } from './typescript-reminder.mts';
const check = (typescript: string) =>
  reminder({
    packages: { 'node_modules/@typescript-eslint/parser': { peerDependencies: { typescript } } },
  });
void test('TypeScript reminder tracks the locked parser, including partial major support', () => {
  assert.equal(check('>=4.8.4 <6.1.0'), null);
  assert.equal(check('^6 || ^8'), null);
  assert.match(check('>=7.1 <8') ?? '', /issues\/116/);
  assert.match(check('^6 || ^7') ?? '', /Dependabot/);
  assert.throws(() => check(''), /range/);
  assert.throws(() => check('invalid'), /range/);
  assert.throws(() => reminder({ packages: {} }), /parser/);
});
