import semver from 'semver';

// A registry snapshot can identify a candidate for qualification. It cannot
// replace an actual clean install and the repository's validation matrix.
const tsConsumers = [
  'typescript-eslint',
  '@typescript-eslint/parser',
  '@typescript-eslint/typescript-estree',
];
const selectorEdges = [
  ['svgo', 'css-select'],
  ['svgo', 'css-what'],
  ['css-select', 'css-what'],
  ['css-select', 'domutils'],
  ['domutils', 'dom-serializer'],
] as const;
const names = [...new Set(['typescript', ...tsConsumers, ...selectorEdges.flat()])];

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Missing package metadata.');
  return Object.fromEntries(Object.entries(value));
}
export function inspectUpstream(snapshot: Map<string, unknown>) {
  const packages = new Map(
    names.map((name) => {
      const row = record(snapshot.get(name));
      const version = row['version'];
      if (
        row['name'] !== name ||
        typeof version !== 'string' ||
        !semver.valid(version) ||
        semver.prerelease(version)
      )
        throw Error('No stable release for ' + name);
      return [name, { row, version }];
    }),
  );
  function latest(name: string) {
    const entry = packages.get(name);
    if (!entry) throw Error('Missing release for ' + name);
    return entry;
  }
  function edge(from: string, to: string, field: 'dependencies' | 'peerDependencies') {
    const source = latest(from),
      target = latest(to);
    const range = record(source.row[field])[to];
    if (typeof range !== 'string' || !range.trim() || !semver.validRange(range))
      throw Error('Invalid or missing dependency range for ' + from + ' → ' + to);
    return {
      from,
      version: source.version,
      to,
      range,
      candidate: target.version,
      accepted: semver.satisfies(target.version, range),
    };
  }
  const compiler = tsConsumers.map((name) => edge(name, 'typescript', 'peerDependencies'));
  const selectors = selectorEdges.map(([from, to]) => edge(from, to, 'dependencies'));
  const baseline = {
    'css-select': '7.0.0',
    'css-what': '8.1.0',
    domutils: '4.1.2',
    'dom-serializer': '3.2.0',
  };
  const reviewed = Object.entries(baseline).every(([name, minimum]) =>
    semver.gte(latest(name).version, minimum),
  );
  return [
    {
      issue: 116,
      edges: compiler,
      candidate:
        semver.major(latest('typescript').version) === 7 && compiler.every((e) => e.accepted),
    },
    { issue: 117, edges: selectors, candidate: reviewed && selectors.every((e) => e.accepted) },
  ];
}
if (import.meta.main) {
  const snapshot = new Map(
    await Promise.all(
      names.map(async (name) => {
        const res = await fetch(
          'https://registry.npmjs.org/' + encodeURIComponent(name) + '/latest',
          { signal: AbortSignal.timeout(15000), redirect: 'error' },
        );
        if (!res.ok) throw Error('Registry lookup failed for ' + name + ' (' + res.status + ')');
        const body: unknown = await res.json();
        return [name, body] as const;
      }),
    ),
  );
  for (const result of inspectUpstream(snapshot)) {
    console.log(
      '#' +
        result.issue +
        (result.candidate
          ? ' · Candidate for isolated qualification'
          : ' · Retain current pins pending review'),
    );
    for (const e of result.edges)
      console.log(
        [
          e.from + '@' + e.version,
          'requires',
          e.to,
          e.range,
          '·',
          e.candidate,
          e.accepted ? 'in range' : 'outside range',
        ].join(' '),
      );
  }
  console.log(
    'Metadata only. Verify clean installation, actual resolution, audits and all project checks before changing the lockfiles.',
  );
}
