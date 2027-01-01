import {
  disconnectRevision,
  disconnectCheck,
} from '../../.build/editor/editor/controller-hardware-model.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { controllerAudit } from '../../scripts/controller-audit.mts';
import { required } from '../tooling-helpers.mts';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import { defaultDesign } from '../../.build/editor/model.mjs';
import {
  emptyArtwork,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import {
  assemblyTraces,
  type TraceGroup,
} from '../../.build/editor/editor/assembly-trace-model.mjs';
import { isLocked } from '../../.build/editor/editor/auto-wire-model.mjs';
import {
  guideGroups,
  guideReview,
  markLead,
  progress,
  firmwareAction,
  guideHtml,
} from '../../.build/editor/editor/controller-project.mjs';
import {
  newEncoder,
  newLink,
  wirePanels,
  validateWiring,
} from '../../.build/editor/editor/wire-model.mjs';

async function dock() {
  const cabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
  const wiring = validateWiring(assemblyTraces(cabinet).wiring);
  return { version: 1 as const, cabinet, wiring, design: defaultDesign(), artwork: emptyArtwork() };
}
const sticks = (p: ArtProject) => guideGroups(p).filter((g) => g.panel.id.startsWith('dock:'));
const first = (g: TraceGroup) => required(g.leads[0]);
void test('51 preset controller report and six independently saved stick checklists', async () => {
  assert.equal(
    (await readFile('docs/CONTROLLER-STUDIO.md', 'utf8')).replaceAll('\r\n', '\n'),
    await controllerAudit(),
  );
});
void test('A changed plug, path or function invalidates just the affected recorded lead', async () => {
  const p = await dock();
  for (const i of [0, 1]) {
    const g = required(sticks(p)[i]);
    p.wiring = markLead(p.wiring, g, first(g), true);
  }
  const q = await validateProject(JSON.parse(JSON.stringify(p)));
  for (const change of [
    { plug: 'Rebuilt' },
    { route: [{ x: 1, y: 2 }] },
    { action: 'Down' },
    { length: 100 },
    { pin: 'gone' },
  ]) {
    const w = structuredClone(required(q.wiring));
    Object.assign(
      required(w.links.find((l) => l.id === first(required(sticks(p)[0])).link?.id)),
      change,
    );
    const [a, b] = sticks({ ...q, wiring: w });
    assert.ok(a && b);
    assert.equal(progress(a, first(a)), 'Recheck');
    assert.equal(progress(b, first(b)), 'Recorded');
    assert.ok(isLocked(required(first(b).link)));
    if (change.action) assert.match(firmwareAction(first(a)), /differs from default/);
  }
  const g = required(sticks(q)[0]);
  const restored = markLead(required(q.wiring), g, first(g), false);
  assert.equal(restored.links.find((l) => l.target === first(g).target.id)?.installed, undefined);
  const bad = structuredClone(p);
  required(bad.wiring.links[0]).installed = 'yes';
  await assert.rejects(validateProject(bad), /installation record/);
});
void test('Shared returns follow the actual series chain, and ambiguous pins stop both endpoints', async () => {
  const p = await dock();
  const chain = (g: TraceGroup) => required(g.leads.find((t) => t.chain.length === 9));
  const g = required(sticks(p)[0]);
  p.wiring = markLead(p.wiring, g, chain(g), true);
  const next = required(sticks(p)[0]);
  required(chain(next).chain.at(-1)).length = 14;
  const stale = required(sticks(p)[0]);
  assert.equal(progress(stale, chain(stale)), 'Recheck');
  const signals = g.leads.filter((l) => l.target.kind === 'signal');
  required(signals[1]?.link).pin = required(signals[0]?.link).pin;
  const conflict = required(sticks(p)[0]);
  for (const l of conflict.leads.filter((t) => t.target.kind === 'signal').slice(0, 2)) {
    assert.equal(progress(conflict, l), 'On hold');
    assert.throws(() => markLead(p.wiring, conflict, l, true));
  }
});
void test('A loose panel opens without example pins and exports manual assignments as text', () => {
  const p: ArtProject = { version: 1, design: defaultDesign(), artwork: emptyArtwork() };
  const target = required(wirePanels(p)[0]?.targets.find((t) => t.kind === 'signal'));
  const before = required(guideGroups(p)[0]);
  assert.equal(firmwareAction(first(before)), 'Unresolved');
  const b = newEncoder();
  b.name = '<script>alert(1)</script>';
  const pin = required(b.terminals[0]);
  pin.status = 'available';
  p.wiring = {
    boards: [b],
    links: [{ ...newLink(target), pin: pin.id, board: b.id, action: 'Left' }],
  };
  const groups = guideGroups(p);
  const current = required(groups[0]?.leads.find((l) => l.target.id === target.id));
  assert.match(firmwareAction(current), /Manual/);
  assert.equal(current.pico, undefined);
  const html = guideHtml(groups, 'mm');
  assert.ok(html.includes('&lt;script&gt;') && !html.includes('<script>'));
  assert.doesNotMatch(html, /matches default/);
});

void test('Removed control records stay visible for repair, including on the private worksheet', async () => {
  const p = await dock();
  const g = required(sticks(p)[0]);
  p.wiring = markLead(p.wiring, g, first(g), true);
  const row = required(p.wiring.links.find((l) => l.target === first(g).target.id));
  row.target = 'controller:removed:input';
  row.tag = 'OLD-<removed>';
  const { groups, holds } = guideReview(p);
  assert.equal(holds.length, 1);
  assert.match(guideHtml(groups, 'in', holds), /OLD-&lt;removed&gt;.*Control or panel removed/);
  const current = required(groups.find((a) => a.id === g.id));
  assert.equal(progress(current, first(current)), 'On hold');
});

void test('Ambiguous tags hold both ends and dependent returns in either link order', async () => {
  const p = await dock();
  const start = required(sticks(p)[0]);
  const parent = required(
    start.leads.find((l) => l.pin?.kind === 'ground' && l.chain.length === 1),
  );
  p.wiring = markLead(p.wiring, start, first(start), true);
  required(p.wiring.links.find((l) => l.id === parent.link?.id)).tag =
    ' ' + required(first(start).link).tag.toLowerCase() + ' ';
  for (const links of [p.wiring.links, [...p.wiring.links].reverse()]) {
    const [one, two] = sticks({ ...p, wiring: { ...p.wiring, links } });
    assert.ok(one && two);
    assert.equal(progress(one, first(one)), 'Recheck');
    assert.equal(firmwareAction(first(one)), 'Review assignment');
    const returns = one.leads.filter((l) => l.pin?.kind === 'ground');
    assert.equal(returns.length, 9);
    for (const t of returns) assert.equal(progress(one, t), 'On hold');
    assert.ok(two.leads.every((l) => progress(two, l) === 'Open'));
  }
});

void test('Losing a physical pin identity or matching unequal terminals requires a fresh check', async () => {
  const p = await dock();
  const g = required(sticks(p)[0]);
  p.wiring = markLead(p.wiring, g, first(g), true);
  const changed = structuredClone(p);
  const b = required(changed.wiring.boards.find((b) => b.id === first(g).board?.id));
  b.terminals.shift();
  const q = await validateProject(changed);
  const a = required(sticks(q)[0]);
  assert.equal(first(a).pico, undefined);
  assert.equal(progress(a, first(a)), 'Recheck');
  const row = required(p.wiring.links.find((l) => l.id === first(g).link?.id));
  delete row.installed;
  row.disconnect = {
    blade: '2.8 mm',
    socket: '6.3 mm',
    adapter: 'unknown',
    revision: disconnectRevision(row),
  };
  assert.match(disconnectCheck(row, row.disconnect), /Mismatch/);
  const held = required(sticks(p)[0]);
  assert.equal(progress(held, first(held)), 'On hold');
  row.disconnect.adapter = 'Fitted';
  const fixed = required(sticks(p)[0]);
  assert.equal(progress(fixed, first(fixed)), 'Open');
});
