import { structuralMembers } from '../../.build/editor/editor/structure-geometry.mjs';
import { suggestFraming } from '../../.build/editor/editor/woodworking-presets.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cabinetCodec,
  cabinetVersion,
  newCabinet,
  validateCabinet,
  type Cabinet,
} from '../../.build/editor/editor/cabinet-model.mjs';
import { template } from '../../.build/editor/editor/construction-model.mjs';
import {
  validateWoodworking,
  woodLimit,
  validateAttachment,
  type WoodPiece,
  type Attachment,
} from '../../.build/editor/editor/woodworking-model.mjs';
import { reviewRevision } from '../../.build/editor/editor/review-model.mjs';
import { reviewKey } from '../../.build/editor/editor/equipment-model.mjs';
import { guidePage } from '../../.build/editor/editor/exploded-view.mjs';
import { guide } from '../../.build/editor/editor/exploded-model.mjs';
import { newDevice, newLead } from '../../.build/editor/editor/electronics-model.mjs';
import { routeInfo } from '../../.build/editor/editor/electronics-routes.mjs';

const attachment: Attachment = {
  method: 'glue-screws',
  quantity: 4,
  note: 'Confirm <access> & stock',
};
const brace: WoodPiece = {
  kind: 'brace',
  label: 'Diagonal',
  side: 'left',
  width: 1.5,
  depth: 0.75,
  y: 3,
  z: 5,
  endY: 9,
  endZ: 13,
  attachment,
};
const frame: WoodPiece = {
  kind: 'frame',
  label: 'Access',
  opening: 'access-1',
  gap: 0.25,
  width: 1.5,
  depth: 0.75,
};
const rail = { label: 'Foot', y: 1, z: 1, depth: 2, height: 3 };
void test('woodworking promotes only documents with new data, including rail and cleat attachments', async () => {
  const bare = await newCabinet(true);
  const plain = { ...bare, rails: [rail] };
  const cleat = template('right', 'cleat');
  const drafts: Cabinet[] = [
    { ...bare, woodworking: [brace, frame] },
    { ...bare, rails: [{ ...rail, attachment }] },
    { ...bare, construction: { stock: {}, operations: [{ ...cleat, attachment }] } },
  ];
  for (const doc of drafts) {
    assert.equal(cabinetVersion(doc), 11);
    await assert.rejects(validateCabinet({ ...doc, schemaVersion: 10 }));
    doc.schemaVersion = 11;
    assert.deepEqual(await cabinetCodec.parse(await cabinetCodec.serialize(doc)), doc);
  }
  assert.equal(cabinetVersion(plain), 10);
  assert.equal(cabinetVersion({ ...bare, construction: { stock: {}, operations: [cleat] } }), 8);
  assert.equal(cabinetVersion(bare), 1);
  await assert.rejects(validateCabinet({ ...plain, schemaVersion: 11 }));
  await assert.rejects(
    validateCabinet({
      ...bare,
      schemaVersion: 11,
      construction: { stock: {}, operations: [{ ...template('left', 'dado'), attachment }] },
    }),
  );
  for (const rails of [{}, null, [null], [{ ...rail, attachment: null }]])
    await assert.rejects(validateCabinet({ ...bare, schemaVersion: 11, rails }));
});
void test('strict, bounded stock and joint inputs reject ambiguous rows and never invoke getters', () => {
  for (const row of [
    { ...brace, kind: 'post' },
    { ...brace, z: -1 },
    { ...brace, endY: 3, endZ: 5 },
    { ...brace, side: 'both' },
    { ...brace, label: ' ' },
    { ...brace, width: NaN },
    { ...brace, depth: Infinity },
    { ...frame, gap: -1 },
    { ...frame, opening: 'x<y' },
    { ...frame, x: 0 },
    { ...frame, attachment: null },
  ]) {
    assert.throws(() => validateWoodworking([row]));
  }
  for (const rows of [[], [frame, frame], Array.from({ length: woodLimit + 1 }, () => brace)])
    assert.throws(() => validateWoodworking(rows));
  let read = false;
  const bad = {
    ...brace,
    get attachment() {
      read = true;
      return attachment;
    },
  };
  assert.throws(() => validateWoodworking([bad]));
  assert.equal(read, false);
  for (const patch of [
    { method: 'toString' },
    { quantity: 0 },
    { quantity: 1.1 },
    { quantity: 1000 },
    { method: 'glue' },
    { method: 'joinery' },
    { note: 'x'.repeat(161) },
    { note: 'x\n' },
    { extra: 1 },
  ]) {
    assert.throws(() => validateAttachment({ ...attachment, ...patch }));
  }
  for (const method of ['glue', 'screws', 'glue-screws', 'bolts', 'brackets', 'joinery']) {
    const a = { method, quantity: ['glue', 'joinery'].includes(method) ? 0 : 2, note: '' };
    assert.deepEqual(validateAttachment(a), a);
  }
});
void test('the same brace changes both reviews and supplies true stock length, six faces and escaped print output', async () => {
  const bare = await newCabinet(true);
  const c: Cabinet = { ...bare, woodworking: [brace], schemaVersion: 11 };
  const edit: Cabinet = {
    ...c,
    woodworking: [{ ...brace, attachment: { ...attachment, quantity: 2 } }],
  };
  for (const revision of [reviewKey, reviewRevision]) {
    assert.notEqual(await revision(bare), await revision(c));
    assert.notEqual(await revision(c), await revision(edit));
  }
  const g = guide(c, 'mm');
  const row = g.parts.find((p) => p.code === 'W1');
  assert.ok(row);
  assert.equal(row.faces.length, 6);
  assert.match(row.detail, /254 mm/);
  assert.match(row.detail, /4 per piece/);
  const page = guidePage(g, 'Plan', 'a'.repeat(64));
  assert.match(page, /&lt;access&gt; &amp; stock/);
  assert.doesNotMatch(page, /<access>/);
});
void test('electrical routes and air paths detect a brace, leaving the open triangle beside it available', async () => {
  const c: Cabinet = { ...(await newCabinet(true)), woodworking: [brace], schemaVersion: 11 };
  const a = { ...newDevice('host'), x: 0.8, y: 6, z: 9 };
  const b = { ...newDevice('plug'), x: 3, y: 6, z: 9 };
  for (const kind of ['air', 'usb'] as const) {
    a.z = b.z = 9;
    const lead = newLead(kind, a.id, b.id);
    const plan = { devices: [a, b], leads: [lead] };
    const hits = () => [...routeInfo(c, plan, lead).hits].map((o) => o.label);
    assert.deepEqual(hits(), ['W1 · Diagonal']);
    a.z = b.z = 6;
    assert.deepEqual(hits(), []);
  }
});

void test('cross-panel cleats follow inside stock and reject an intersecting suggested base rail', async () => {
  const c = await newCabinet(true);
  const cleat = { ...template('base', 'cleat'), x: 4, y: 1, width: 0.75, length: 8, depth: 0.75 };
  const doc: Cabinet = {
    ...c,
    construction: { stock: { base: 0.75, back: 0.75, top: 0.75 }, operations: [cleat] },
    schemaVersion: 8,
  };
  const conflict = structuralMembers({
    ...doc,
    rails: [{ ...rail, y: 0.75, z: 0.75, depth: 1.5, height: 1.5 }],
  });
  assert.equal(conflict.length, 2);
  assert.match(conflict[0]?.issues.join(' ') ?? '', /K1/);
  assert.match(conflict[1]?.issues.join(' ') ?? '', /R1/);
  const existing = structuralMembers(doc)[0];
  assert.deepEqual(existing?.points[0], { x: 4.75, y: 1, z: 0.75 });
  assert.equal(existing?.points.length, 8);
  const next = suggestFraming(doc).next;
  assert.ok(next);
  assert.ok(!next.rails?.some((r) => r.label === 'Rear base rail'));
  for (const panel of ['back', 'top'] as const) {
    cleat.panel = panel;
    const m = structuralMembers(doc)[0];
    assert.deepEqual(
      m?.points[0],
      panel === 'back' ? { x: 4.75, y: 0.75, z: 1 } : { x: 4.75, y: 1, z: 71.25 },
    );
    assert.deepEqual(m?.issues, []);
  }
  delete doc.construction?.stock.top;
  const missing = structuralMembers(doc)[0];
  assert.equal(missing?.points.length, 0);
  assert.match(missing?.issues.join(' ') ?? '', /measure Top stock/);
});
