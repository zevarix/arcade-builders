import { test } from 'node:test';
import assert from 'node:assert/strict';
import { required } from '../tooling-helpers.mts';
import { hardwareFixture } from '../controller-hardware.mts';
import {
  references,
  validateProject,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { buildArtArchive, openArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import { emptyBudget, estimate, updateLine } from '../../.build/editor/editor/cost-model.mjs';
import {
  disconnectCheck,
  disconnectRevision,
  hardwarePositions,
  matchBoard,
  mountEncoder,
  unlinkEncoder,
} from '../../.build/editor/editor/controller-hardware-model.mjs';
import { type Disconnect } from '../../.build/editor/editor/controller-hardware-input.mjs';
import { guideGroups, markLead, progress } from '../../.build/editor/editor/controller-project.mjs';
import { electronicsChecks } from '../../.build/editor/editor/electronics-checks.mjs';
import { validateWiring } from '../../.build/editor/editor/wire-model.mjs';

function position(p: ArtProject, i = 0) {
  return required(hardwarePositions(p)[i]);
}
function link(p: ArtProject, i = 0) {
  const row = position(p, i);
  p.wiring = mountEncoder(p, row.panel.id, required(row.boards[0]).id);
}
function boardCosts(p: ArtProject) {
  const rows = costItems(p, 'combined');
  return {
    wiring: rows.filter((r) => r.id.startsWith('wiring:board:')),
    pcbs: rows.filter((r) => r.id.startsWith('pcb:controller-')),
  };
}
function bill(p: ArtProject) {
  return estimate(p.budget ?? emptyBudget(), costItems(p, 'combined'), costRevision(p));
}

void test('One repeated enclosure has two independent board identities, even when only one controller is linked', async () => {
  const p = await hardwareFixture();
  const legacy = await validateProject(p);
  assert.deepEqual(legacy, p);
  const before = costRevision(p);
  const { pcbs, wiring } = boardCosts(p);
  assert.equal(pcbs.length, 2);
  assert.equal(wiring.length, 2);
  const player = position(p);
  const first = 'wiring:board:' + required(player.encoder).id;
  const quote = required(bill(p).lines.find((row) => row.id === first));
  p.budget = updateLine(emptyBudget(), quote, { price: 19, notes: 'Receipt' });
  const loose = costItems(p, 'controller');
  const cabinet = costItems(p, 'cabinet');
  link(p);
  assert.notEqual(before, costRevision(p));
  assert.deepEqual(costItems(p, 'controller'), loose);
  assert.deepEqual(costItems(p, 'cabinet'), cabinet);
  assert.deepEqual(
    boardCosts(p).wiring.map((r) => r.id),
    wiring.filter((r) => r.id !== first).map((r) => r.id),
  );
  assert.match(required(boardCosts(p).pcbs[0]).hint ?? '', /inactive Wiring quote/);
  assert.ok(bill(p).lines.find((r) => r.id === first)?.orphan);
  link(p, 1);
  assert.equal(boardCosts(p).wiring.length, 0);
  assert.deepEqual(
    boardCosts(p).pcbs.map((r) => r.id),
    pcbs.map((r) => r.id),
  );
  const archive = await buildArtArchive(p, references(p), new ArtSources());
  const opened = await openArtArchive(archive, validateProject, references, new ArtSources());
  assert.equal(boardCosts(opened).wiring.length, 0);
  const current = required(p.wiring);
  p.wiring = unlinkEncoder(current, required(player.encoder).id);
  const restored = required(bill(p).lines.find((r) => r.id === first));
  assert.equal(restored.orphan, false);
  assert.equal(restored.price, 19);
  assert.equal(restored.notes, 'Receipt');
});

void test('Controller and USB replacements invalidate only affected links. Manual test progress and wire connector edits preserve identity', async () => {
  const p = await hardwareFixture('pico-h');
  link(p);
  link(p, 1);
  const board = required(position(p).encoder);
  const first = required(p.wiring?.links.find((l) => l.board === board.id));
  first.installed = 'e8a901be';
  first.disconnect = {
    blade: '2.8 mm',
    socket: '2.8 mm',
    adapter: 'Direct',
    revision: disconnectRevision(first),
  };
  assert.deepEqual(boardCosts(p).wiring, []);
  const alter = [
    (q: ArtProject) => {
      required(position(q).encoder).revision += ' changed';
    },
    (q: ArtProject) => {
      required(q.wiring?.links.find((l) => l.board === board.id)).plug = 'new harness';
    },
    (q: ArtProject) => {
      const from = required(position(q).path.at(-1)).from;
      required(q.cabinet?.electronics?.devices.find((d) => d.id === from)).label += ' changed';
    },
    (q: ArtProject) => {
      required(position(q).device).label += ' replacement';
    },
    (q: ArtProject) => {
      required(position(q).path.at(-1)).toPort = 'other';
    },
    (q: ArtProject) => {
      required(position(q).encoder?.terminals[5]).gpio = 'custom';
    },
    (q: ArtProject) => {
      const source = required(q.cabinet?.mount).source;
      if (source.kind === 'arcade-builders-dock') required(source.slots[0]).at.x += 1;
    },
  ];
  for (const change of alter) {
    const changed = structuredClone(p);
    change(changed);
    assert.deepEqual(
      boardCosts(changed).wiring.map((row) => row.id),
      ['wiring:board:' + board.id],
    );
  }
  const stale = structuredClone(p);
  required(stale.cabinet?.mount).at.y += 1;
  assert.equal(boardCosts(stale).wiring.length, 2);
  required(p.cabinet).id = 'new-cabinet';
  assert.equal(boardCosts(p).wiring.length, 2);
});

void test('Power-only, unknown and mismatched cable ends, missing hubs and conflicting ownership cannot hide board rows', async () => {
  const fixture = await hardwareFixture();
  for (const change of [
    (p: ArtProject) => {
      const source = required(p.cabinet?.mount).source;
      if (source.kind === 'arcade-builders-dock') required(source.slots[0]).cable = 'absent';
    },
    (p: ArtProject) => {
      required(position(p).path.at(-1)?.usb).data = 'power';
    },
    (p: ArtProject) => {
      required(position(p).path.at(-1)?.usb).data = 'unknown';
    },
    (p: ArtProject) => {
      required(position(p).path.at(-1)?.usb).toEnd = 'cPlug';
    },
    (p: ArtProject) => {
      required(position(p).path.at(-1)?.usb).toEnd = 'microSocket';
    },
    (p: ArtProject) => {
      required(position(p).path.at(-1)?.usb).path = 'direct';
    },
    (p: ArtProject) => {
      required(position(p).path[0]).from = '';
    },
    (p: ArtProject) => {
      const both = hardwarePositions(p);
      required(both[1]?.path[1]).fromPort = required(both[0]?.path[1]).fromPort;
    },
    (p: ArtProject) => {
      const row = position(p);
      const other = position(p, 1);
      required(row.path.at(-1)).from = required(other.path.at(-1)).from;
    },
    (p: ArtProject) => {
      const row = position(p);
      required(p.wiring?.links.find((l) => l.board === row.encoder?.id)).board = required(
        position(p, 1).encoder,
      ).id;
    },
    (p: ArtProject) => {
      const row = position(p);
      required(p.cabinet?.electronics).devices.push({ ...required(row.device), id: 'duplicate' });
    },
  ]) {
    const p = structuredClone(fixture);
    link(p);
    change(p);
    assert.equal(boardCosts(p).wiring.length, 2);
    assert.throws(() => link(p));
  }
  const mismatch = await hardwareFixture('advanced-53-c');
  required(position(mismatch).path.at(-1)?.usb).toEnd = 'cPlug';
  const row = position(mismatch);
  assert.match(
    matchBoard(row, required(row.boards[0]), required(mismatch.wiring)).stops.join(' '),
    /Pico map/,
  );
  assert.throws(() => link(mismatch));
});

void test('Disconnect widths and adapters retain explicit unknowns. Invalid and extra fields are rejected', async () => {
  const p = await hardwareFixture();
  link(p);
  const wiring = required(p.wiring);
  const l = required(wiring.links[0]);
  const d: Disconnect = {
    blade: '2.8 mm',
    socket: '4.8 mm',
    adapter: 'Direct',
    revision: disconnectRevision(l),
  };
  l.disconnect = d;
  assert.match(disconnectCheck(l, d), /Mismatch/);
  assert.match(disconnectCheck(l, { ...d, blade: 'unknown' }), /Verify both/);
  assert.match(disconnectCheck(l, { ...d, adapter: 'Fitted' }), /adapter ends/);
  assert.match(disconnectCheck({ ...l, plug: 'other' }, d), /changed/);
  assert.deepEqual(validateWiring(wiring), wiring);
  for (const bad of [
    null,
    { ...d, blade: '9 mm' },
    { ...d, revision: 'bad' },
    { ...d, extra: true },
    { ...d, adapter: 'required' },
  ])
    assert.throws(() => validateWiring({ ...wiring, links: [{ ...l, disconnect: bad }] }));
  const encoder = required(position(p).encoder);
  const record = required(encoder.mount);
  for (const bad of [
    undefined,
    { ...record, user: true },
    { ...record, panel: 'controller' },
    { ...record, device: '' },
    { ...record, placement: 'other:board' },
    { ...record, revision: 'anything' },
  ])
    assert.throws(() => validateWiring({ ...wiring, boards: [{ ...encoder, mount: bad }] }));
});

void test('Equivalent USB ports block both owners in either lead order until unique branches return', async () => {
  const base = await hardwareFixture();
  required(position(base).path[1]).fromPort = '1';
  required(position(base, 1).path[1]).fromPort = '2';
  link(base);
  link(base, 1);
  for (const reverse of [false, true])
    for (const edited of [0, 1]) {
      const p = structuredClone(base);
      if (reverse) required(p.cabinet?.electronics).leads.reverse();
      assert.equal(boardCosts(p).wiring.length, 0);
      const branch = required(position(p, edited).path[1]);
      branch.fromPort = edited ? '01' : '002';
      const reopened = await validateProject(p);
      assert.ok(
        electronicsChecks(required(reopened.cabinet?.electronics)).some(
          (f) => f.level === 'conflict' && f.message.includes('Duplicate USB output'),
        ),
      );
      assert.equal(boardCosts(reopened).wiring.length, 2);
      for (const row of hardwarePositions(reopened)) {
        assert.match(row.stops.join(' '), /own output port/);
        assert.equal(
          matchBoard(row, required(row.boards[0]), required(reopened.wiring)).confirmed,
          false,
        );
        assert.throws(() => mountEncoder(reopened, row.panel.id, 'main'));
      }
      branch.fromPort = '3';
      assert.equal(boardCosts(p).wiring.length, 1);
      link(p, edited);
      assert.equal(boardCosts(p).wiring.length, 0);
      branch.fromPort = '003';
      branch.toPort = 'input';
      assert.equal(boardCosts(await validateProject(p)).wiring.length, 0);
    }
});

void test('Detachable Wiring plugs are required and cannot be shared across players', async () => {
  const p = await hardwareFixture();
  const first = required(position(p).encoder),
    second = required(position(p, 1).encoder);
  link(p);
  const leftPlug = required(p.wiring?.links.find((l) => l.board === first.id)).plug;
  const rightLinks = required(p.wiring).links.filter((l) => l.board === second.id);
  for (const row of rightLinks) row.plug = ' ' + leftPlug.toLowerCase() + ' ';
  const both = await validateProject(p);
  assert.equal(boardCosts(both).wiring.length, 2);
  for (const row of hardwarePositions(both)) {
    assert.match(row.stops.join(' '), /independent board and plug/);
    assert.throws(() => mountEncoder(both, row.panel.id, 'main'));
  }
  for (const row of rightLinks) row.plug = 'P2';
  required(rightLinks[0]).plug = ' ';
  const missing = await validateProject(p);
  assert.match(position(missing, 1).stops.join(' '), /Plug label unknown/);
  assert.throws(() => link(p, 1));
  assert.equal(boardCosts(missing).wiring.length, 1);
  required(rightLinks[0]).plug = 'P2';
  link(p, 1);
  assert.equal(boardCosts(p).wiring.length, 0);
});

void test('A power-only USB replacement on P2 sends only the 21 P2 installed leads back for review', async () => {
  const p = await hardwareFixture();
  link(p);
  link(p, 1);
  function groups(q: ArtProject) {
    return guideGroups(q).filter((g) => g.panel.id.startsWith('dock:'));
  }
  for (const group of groups(p))
    for (const lead of group.leads) p.wiring = markLead(required(p.wiring), group, lead, true);
  const counts = (q: ArtProject, state: string) =>
    groups(q).map((g) => g.leads.filter((l) => progress(g, l) === state).length);
  assert.deepEqual(counts(await validateProject(p), 'Recorded'), [21, 21]);
  required(position(p, 1).path.at(-1)?.usb).data = 'power';
  const reopened = await validateProject(p);
  assert.deepEqual(counts(reopened, 'Recorded'), [21, 0]);
  assert.deepEqual(counts(reopened, 'Recheck'), [0, 21]);
  assert.deepEqual(
    boardCosts(reopened).wiring.map((row) => row.id),
    ['wiring:board:' + required(position(p, 1).encoder).id],
  );
});
