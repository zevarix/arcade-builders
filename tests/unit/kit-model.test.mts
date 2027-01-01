import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { fromController } from '../../.build/editor/editor/art-state.mjs';
import { references, validateProject } from '../../.build/editor/editor/art-model.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { buildArtArchive, openArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { costItems, costRevision } from '../../.build/editor/editor/cost-items.mjs';
import {
  changeCurrency,
  emptyBudget,
  estimate,
  redactBudget,
  removeLine,
  resetLine,
  updateLine,
  validateBudget,
  type Budget,
  type CostFields,
  type CostItem,
} from '../../.build/editor/editor/cost-model.mjs';
import {
  decorativeDoor,
  kitCatalog,
  workingDoor,
} from '../../.build/editor/editor/kit-catalog.mjs';
import {
  addPart,
  kitFrom,
  setKit,
  substitutePart,
  suggestedCoverage,
} from '../../.build/editor/editor/kit-model.mjs';
import { required } from '../tooling-helpers.mts';

const happ = required(kitCatalog.find((preset) => preset.id === 'happ'));
const four = required(kitCatalog.find((preset) => preset.id === 'custom-four'));
const project = fromController(defaultDesign());
const design = costItems(project, 'controller');
const buttons = required(design.find((item) => item.id === 'control:button'));
const revision = costRevision(project);
const date = '2026-12-20';
function line(b: Budget, id: string, items: CostItem[] = []) {
  return required(
    estimate(b, items, revision).lines.find((row) => row.id === id),
    id,
  );
}
function edit(b: Budget, id: string, patch: Partial<CostFields>, items: CostItem[] = []) {
  return updateLine(b, line(b, id, items), patch);
}
function pricedHapp() {
  const b = setKit(emptyBudget(), kitFrom(happ));
  return edit(edit(b, 'kit:bundle', { price: 100, date }), 'kit:cord', { price: 7 });
}

void test('one bundle quote covers its contents once, plus separate items and excess demand', () => {
  const b = edit(pricedHapp(), 'kit:button', { price: 3, date });
  const all = estimate(b, [], revision);
  assert.deepEqual([all.value, all.total, all.incomplete], [107, 107, false]);
  const part = line(b, 'kit:button');
  assert.deepEqual([part.quantity, part.covered, part.buy, part.cash], [12, 12, 0, 0]);
  const extra = edit(b, 'kit:button', { quantity: 15, owned: 1, pack: 2, price: 6 });
  assert.deepEqual(
    [
      line(extra, 'kit:button').value,
      line(extra, 'kit:button').buy,
      estimate(extra, [], revision).total,
    ],
    [9, 2, 113],
  );
  const removed = removeLine(b, line(b, 'kit:bundle'));
  const zero = edit(b, 'kit:bundle', { quantity: 0 });
  for (const unbundled of [removed, zero]) {
    const loose = line(unbundled, 'kit:button');
    assert.deepEqual([loose.covered, loose.cash, loose.coverageIssue], [undefined, 36, true]);
    assert.ok(estimate(unbundled, [], revision).incomplete);
  }
  assert.equal(estimate(edit(removed, 'kit:bundle', { removed: false }), [], revision).total, 107);
});

void test('player counts scale complete bundles, keep fixed needs and flag overrides for review', () => {
  const b = edit(pricedHapp(), 'kit:button', { quantity: 16, price: 3, date });
  const more = setKit(b, { ...required(b.kit), players: 3 });
  assert.deepEqual(
    [
      line(more, 'kit:bundle').quantity,
      line(more, 'kit:joystick').quantity,
      line(more, 'kit:board').quantity,
    ],
    [2, 3, 1],
  );
  const part = line(more, 'kit:button');
  assert.deepEqual(
    [part.quantity, part.covered, part.stale, part.price, part.date],
    [16, 16, true, 3, date],
  );
  assert.equal(estimate(more, [], revision).total, 207);
  const oneKit = edit(more, 'kit:bundle', { quantity: 1 });
  assert.equal(line(oneKit, 'kit:joystick').buy, 1);
  assert.equal(line(oneKit, 'kit:button').cash, 12);
  assert.equal(line(resetLine(more, 'kit:button'), 'kit:button').quantity, 18);
});

void test('design matches credit only requested units and preserve the original quote and geometry', () => {
  const before = structuredClone(project);
  const panel = { ...buttons, quantity: 15 };
  const b = edit(pricedHapp(), panel.id, { price: 5, date, owned: 1 }, [panel]);
  const matched = suggestedCoverage(b, [panel]);
  const residual = line(matched, panel.id, [panel]);
  assert.deepEqual(
    [residual.quantity, residual.needed, residual.covered, residual.value, residual.cash],
    [15, 15, 12, 15, 10],
  );
  assert.equal(estimate(matched, [panel], revision).total, 117);
  const without = removeLine(matched, line(matched, 'kit:button', [panel]));
  assert.equal(line(without, panel.id, [panel]).cash, 70);
  const cleared = setKit(matched, undefined);
  assert.deepEqual(line(cleared, panel.id, [panel]), line(b, panel.id, [panel]));
  assert.ok(cleared.edits.every((e) => !e.id.startsWith('kit:')));
  assert.deepEqual(project, before);
  const small = suggestedCoverage(pricedHapp(), design);
  const generics = estimate(small, design, revision).lines.filter((row) => !row.kit && row.covered);
  assert.deepEqual(generics.map((row) => row.id).sort(), ['control:button', 'control:stick']);
  assert.equal(line(small, buttons.id, design).cash, 0);
  assert.equal(line(small, 'kit:button').coverageIssue, true);
  assert.equal(line(small, buttons.id, [{ ...buttons, unit: 'set' }]).covered, undefined);
  assert.equal(line(small, 'kit:button', [{ ...buttons, unit: 'set' }]).coverageIssue, true);
});

void test('no automatic credit for a board, an alternate bore or a substituted design part', () => {
  const b = edit(pricedHapp(), buttons.id, { name: 'Custom switch' }, design);
  const matched = suggestedCoverage(b, [
    buttons,
    { ...buttons, id: 'control:stick:size:1:1' },
    { ...buttons, id: 'control:button:pcb:x' },
    { ...buttons, id: 'mounts:controller' },
  ]);
  assert.deepEqual(matched, b);
  const manual = structuredClone(required(b.kit));
  const part = required(manual.parts.find((p) => p.id === 'button'));
  part.status = 'unknown';
  part.covers = buttons.id;
  const unknown = setKit(b, manual);
  assert.equal(line(unknown, buttons.id, design).covered, undefined);
  assert.equal(line(unknown, 'kit:button', design).coverageIssue, true);
});

void test('a substitution on either side revokes its match until explicitly confirmed', () => {
  const priced = edit(pricedHapp(), buttons.id, { price: 3, date }, design);
  const matched = suggestedCoverage(priced, design);
  for (const id of [buttons.id, 'kit:button']) {
    for (const patch of [
      { name: 'Different switch' },
      { category: 'other' as const },
      { unit: 'set' },
    ]) {
      const next = edit(matched, id, patch, design);
      const demand = line(next, buttons.id, design);
      assert.deepEqual([demand.covered, demand.date, demand.cash], [undefined, date, 18]);
      assert.equal(line(next, 'kit:button', design).coverageIssue, true);
      assert.equal(line(next, 'control:stick', design).covered, 1);
      assert.equal(line(suggestedCoverage(next, design), buttons.id, design).covered, undefined);
      assert.equal(line(redactBudget(next), 'kit:button', design).coverageIssue, true);
    }
    const renamed = edit(matched, id, { name: 'Different switch' }, design);
    const kit = structuredClone(required(renamed.kit));
    const part = required(kit.parts.find((p) => p.id === 'button'));
    part.covers = buttons.id;
    const confirmed = setKit(renamed, kit);
    assert.equal(line(confirmed, buttons.id, design).covered, 6);
    assert.equal(line(confirmed, 'kit:button', design).coverageIssue, undefined);
    assert.equal(line(resetLine(confirmed, id), buttons.id, design).covered, undefined);
    part.covers = '';
    part.reviewMatch = false;
    const separate = setKit(renamed, kit);
    assert.equal(line(separate, 'kit:button', design).coverageIssue, undefined);
    assert.equal(line(separate, buttons.id, design).cash, 18);
  }
  const resized = edit(matched, 'kit:button', { quantity: 4, price: 2 }, design);
  assert.equal(line(resized, buttons.id, design).covered, 4);
  assert.equal(line(resized, buttons.id, design).cash, 6);
});

void test('oversized imported kit purchases cannot crash totals or issue design credit', () => {
  const kit = kitFrom(four, 8);
  required(kit.parts.find((p) => p.id === 'button')).quantity = 1e9;
  const capped = suggestedCoverage(setKit(emptyBudget(), kit), design);
  const edited = edit(capped, 'kit:button', { price: 1e9, pack: 0.000001, waste: 1000 }, design);
  const recovered = validateBudget(JSON.parse(JSON.stringify(edited)));
  const part = line(recovered, 'kit:button', design);
  assert.deepEqual([part.overflow, part.cash, part.value], [true, null, null]);
  assert.equal(line(recovered, buttons.id, design).covered, undefined);
  assert.ok(estimate(recovered, design, revision).incomplete);
  const fixed = edit(recovered, 'kit:button', { price: 3, quantity: 6, pack: 1, waste: 0 }, design);
  assert.equal(line(fixed, 'kit:button', design).cash, 18);
  assert.equal(line(fixed, buttons.id, design).covered, 6);
});

void test('four to two players, removal and decorative substitution preserve unrelated quotes', () => {
  const original = structuredClone(four);
  const start = setKit({ ...emptyBudget(), currency: 'CAD' }, kitFrom(four));
  const b = edit(start, 'kit:button', { price: 4, date });
  const quoted = edit(b, 'kit:door', { removed: false, price: 85, notes: 'Old variant' });
  const without = removeLine(quoted, line(quoted, 'kit:feet'));
  const reduced = setKit(without, { ...required(without.kit), players: 2 });
  const replacement = substitutePart(reduced, 'kit:door', decorativeDoor);
  assert.equal(line(quoted, 'kit:button').cash, 96);
  assert.equal(line(quoted, 'kit:door').price, 85);
  assert.equal(line(quoted, 'kit:feet').removed, false);
  const part = line(replacement, 'kit:button');
  assert.deepEqual(
    [part.quantity, part.cash, part.date, replacement.currency],
    [12, 48, date, 'CAD'],
  );
  const door = line(replacement, 'kit:door');
  assert.deepEqual(
    [door.removed, door.price, door.name, door.notes],
    [false, null, decorativeDoor.name, ''],
  );
  assert.match(door.hint, /Decorative/);
  assert.ok(line(replacement, 'kit:feet').removed);
  assert.equal(line(replacement, 'kit:encoder').quantity, 1);
  assert.equal(line(start, 'kit:door').removed, true);
  const saved = setKit(replacement, {
    ...required(replacement.kit),
    detached: true,
    name: 'My build',
  });
  const added = addPart(saved, { ...workingDoor, id: 'second-door', optional: false });
  assert.ok(added.kit?.detached);
  assert.equal(line(added, 'kit:second-door').quantity, 1);
  assert.deepEqual(four, original);
  assert.equal(line(setKit(added, kitFrom(four), true), 'kit:button').price, null);
  assert.equal(line(setKit(added, kitFrom(happ)), 'kit:button').price, null);
});

void test('owned, unknown, included and separately quoted states do not overwrite one another', () => {
  const b = edit(setKit(emptyBudget(), kitFrom(four)), 'kit:joystick', { price: 22, owned: 1 });
  const kit = structuredClone(required(b.kit));
  const stick = required(kit.parts.find((p) => p.id === 'joystick'));
  stick.status = 'owned';
  const stocked = line(setKit(b, kit), 'kit:joystick');
  assert.deepEqual([stocked.owned, stocked.value, stocked.cash], [4, 88, 0]);
  stick.status = 'unknown';
  const unsourced = line(setKit(b, kit), 'kit:joystick');
  assert.deepEqual([unsourced.value, unsourced.cash, unsourced.price], [null, null, 22]);
  stick.status = 'included';
  assert.equal(line(setKit(b, kit), 'kit:joystick').coverageIssue, true);
  stick.included = 2;
  assert.equal(line(setKit(b, kit), 'kit:joystick').cash, 22);
  stick.status = 'separate';
  const loose = line(setKit(b, kit), 'kit:joystick');
  assert.deepEqual([loose.owned, loose.cash], [1, 66]);
  const unknownBundle = edit(pricedHapp(), 'kit:bundle', { price: null });
  assert.ok(estimate(unknownBundle, [], revision).incomplete);
  assert.equal(line(unknownBundle, 'kit:bundle').cash, null);
});

void test('offline kit ZIP retains the edited inventory, with quotes only in private copies', async () => {
  const b = suggestedCoverage(pricedHapp(), design);
  const personal = edit(
    b,
    'kit:bundle',
    { notes: 'Private deal', vendor: 'Private supplier' },
    design,
  );
  const shared = redactBudget(personal);
  assert.doesNotMatch(JSON.stringify(shared), /Private|2026-12-20|"price":/);
  assert.equal(line(changeCurrency(personal, 'EUR'), 'kit:bundle').date, '');
  for (const budget of [personal, shared]) {
    const p = { ...project, budget };
    const zip = await buildArtArchive(p, references(p), new ArtSources());
    const opened = await openArtArchive(zip, validateProject, references, new ArtSources());
    assert.deepEqual(opened.budget, budget);
    assert.equal(costRevision(opened), revision);
    assert.equal(
      line(required(opened.budget), 'kit:bundle').price,
      budget === personal ? 100 : null,
    );
    assert.equal(line(required(opened.budget), buttons.id, design).covered, 6);
  }
});

void test('malformed kit snapshots, duplicate identities and unsafe matches cannot authorize credit', () => {
  const kit = kitFrom(happ);
  const part = required(kit.parts[0]);
  const b = pricedHapp();
  for (const patch of [
    { players: 1.5 },
    { perBundle: 0 },
    { players: 9 },
    { url: 'javascript:void(0)' },
    { parts: [part, part] },
    { parts: [{ ...part, id: 'bundle' }] },
    { parts: [{ ...part, status: 'free' }] },
    { parts: [{ ...part, included: -1 }] },
    { parts: [{ ...part, covers: 'kit:bundle' }] },
    { parts: [{ ...part, covers: 'custom-a' }] },
    { parts: [{ ...part, optional: 1 }] },
    { parts: [{ ...part, selected: 'yes' }] },
  ])
    assert.throws(() => validateBudget({ ...emptyBudget(), kit: { ...kit, ...patch } }));
  assert.throws(() => validateBudget({ ...b, kit: undefined }));
  assert.throws(() => edit(b, 'kit:bundle', { quantity: 0.5 }));
  assert.throws(() => addPart(b, workingDoor));
  assert.equal(validateBudget(emptyBudget()).kit, undefined);
});
