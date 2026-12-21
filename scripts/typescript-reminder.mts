import { readFile, appendFile } from 'node:fs/promises';
import semver from 'semver';

export function reminder(lock: unknown): string | null {
  const key = 'node_modules/@typescript-eslint/parser';
  if (
    !lock ||
    typeof lock !== 'object' ||
    !('packages' in lock) ||
    !lock.packages ||
    typeof lock.packages !== 'object' ||
    !(key in lock.packages)
  )
    throw Error('Missing locked TypeScript ESLint parser');
  const parser: unknown = lock.packages[key];
  if (!parser || typeof parser !== 'object' || !('peerDependencies' in parser))
    throw Error('Missing parser peers');
  const peers = parser.peerDependencies;
  if (
    !peers ||
    typeof peers !== 'object' ||
    !('typescript' in peers) ||
    typeof peers.typescript !== 'string' ||
    !peers.typescript.trim() ||
    !semver.validRange(peers.typescript)
  )
    throw Error('Missing or invalid TypeScript peer range');
  return semver.intersects(peers.typescript, '7.x')
    ? 'The locked parser admits TypeScript 7. Revisit https://github.com/zevarix/arcade-builders/issues/116 and qualify the full stack before removing the Dependabot major-version hold.'
    : null;
}
if (import.meta.main) {
  const note = reminder(
    JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8')),
  );
  if (note) {
    console.log('::warning title=TypeScript 7 compatibility::' + note);
    const summary = process.env['GITHUB_STEP_SUMMARY'];
    if (summary) await appendFile(summary, '### TypeScript compatibility\n\n' + note + '\n');
  } else console.log('The locked parser still excludes TypeScript 7. See #116.');
}
