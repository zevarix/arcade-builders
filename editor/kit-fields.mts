import { node, group } from './art-layers.mjs';
import { choiceField, fieldGrid, labeledField } from './desktop-dom.mjs';
import { errorMessage } from './dom.mjs';
import { input, amount, maybe, editor } from './cost-dialog.mjs';
import { control, knownAmount } from './cost-view.mjs';
import {
  estimate,
  updateLine,
  type Budget,
  type CostLine,
  type CostFields,
  type CostItem,
  type Estimate,
} from './cost-model.mjs';
import { kitCatalog, decorativeDoor, workingDoor, type KitStatus } from './kit-catalog.mjs';
import { kitFrom, setKit, addPart, substitutePart, suggestedCoverage } from './kit-model.mjs';

function checkbox(id: string, label: string, checked = false) {
  const box = input(id, '', 'checkbox'),
    field = node('label', '', 'cost-check');
  box.checked = checked;
  field.append(box, label);
  return { box, field };
}
const statusLabels: Record<KitStatus | 'bundle', string> = {
  included: 'Included',
  separate: 'Buy separately',
  owned: 'Owned',
  unknown: 'Unknown',
  bundle: 'Bundle',
};
function summary(e: Estimate) {
  const value = knownAmount(e, e.cash);
  return value + (e.incomplete && value !== 'Unknown' ? ' known' : '');
}

export function kitsDialog(
  b: Budget,
  items: CostItem[],
  result: Estimate,
  commit: (next: Budget, selected: string) => void,
) {
  const { form, present, apply } = editor('Arcade kits');
  const current = b.kit;
  const choices: [string, string][] = kitCatalog.map((p) => [p.id, p.name]);
  if (current) {
    choices.unshift(['keep', 'Current · ' + current.name]);
    choices.push(['remove', 'Remove kit']);
  }
  const players = amount('players', current?.players ?? kitCatalog[0]?.players ?? 2);
  players.min = '1';
  players.max = '8';
  players.step = '1';
  const source = node('p');
  const inventory = node('div', '', 'kit-list');
  const totals = node('p', '', 'kit-impact');
  totals.id = 'cost-impact';
  totals.role = 'status';
  const options = node('div', '', 'kit-options');
  const detach = checkbox('detach', 'Detach as a custom copy', current?.detached);
  const name = input('kit-name', current?.name ?? '');
  name.maxLength = 128;
  const title = labeledField('Copy name', name);
  const consent = checkbox('replace-kit', 'Replace this kit and its edits');
  const match = checkbox('match', 'Count matching controls toward the design', true);
  const preset = choiceField('cost-preset', 'Kit', choices, current ? 'keep' : 'happ', () =>
    reset(),
  );
  const select = preset.querySelector('select');
  if (!select) throw Error('Kit selector unavailable.');
  const catalog = () => kitCatalog.find((p) => p.id === select.value);
  const optional = new Map<string, HTMLInputElement>();
  function draft() {
    if (select?.value === 'remove') return setKit(b, undefined);
    const value = players.valueAsNumber;
    const p = catalog();
    const kit = p ? kitFrom(p, value) : current;
    if (!kit) throw Error('Choose a kit.');
    const parts = kit.parts.map((part) => {
      const option = optional.get(part.id);
      return p && option ? { ...part, selected: option.checked } : part;
    });
    const detached = detach.box.checked;
    let next = setKit(
      b,
      { ...kit, players: value, parts, detached, name: detached ? name.value.trim() : kit.name },
      !!p,
    );
    if (!p)
      for (const [id, option] of optional) {
        const line = result.lines.find((l) => l.id === 'kit:' + id);
        if (line?.removed === option.checked)
          next = updateLine(next, line, { removed: !option.checked });
      }
    return p && match.box.checked ? suggestedCoverage(next, items) : next;
  }
  function preview() {
    inventory.replaceChildren();
    apply.disabled = true;
    try {
      const next = draft(),
        after = estimate(next, items, result.revision);
      const lines = after.lines.filter((l) => l.kit && !l.orphan);
      const active = lines.filter((l) => !l.removed);
      const impact = lines.length ? active.length + ' of ' + lines.length + ' rows active. ' : '';
      totals.textContent =
        impact + 'Purchases before extras · ' + summary(result) + ' → ' + summary(after) + '.';
      if (current && select?.value !== 'keep') {
        const count = b.edits.filter((e) => e.id.startsWith('kit:')).length;
        totals.append(
          ' This removes ' +
            current.name +
            (count
              ? ' and ' +
                count +
                ' saved row edit' +
                (count === 1 ? '' : 's') +
                ', including quotes'
              : '') +
            '. Other budget rows stay.',
        );
      }
      for (const line of lines) {
        const row = node('div', '', 'kit-entry');
        const label = node('span', line.name);
        const key = next.kit?.parts.find((part) => 'kit:' + part.id === line.id)?.covers;
        const target = key ? after.lines.find((l) => l.id === key) : undefined;
        if (!line.removed && line.coverageIssue) label.append(node('small', 'Check match'));
        else if (!line.removed && target?.covered)
          label.append(node('small', 'Counts toward ' + target.name));
        const desc = line.removed ? 'Excluded' : line.kit ? statusLabels[line.kit] : '';
        row.append(
          label,
          node('strong', line.quantity === null ? '?' : String(line.quantity)),
          node('span', desc),
        );
        inventory.append(row);
      }
      apply.disabled = false;
    } catch (e) {
      totals.textContent = errorMessage(e);
    }
  }
  function rename() {
    name.disabled = title.hidden = !detach.box.checked;
    name.required = detach.box.checked;
    preview();
  }
  function reset() {
    const p = catalog(),
      kit = p ?? current,
      removing = select?.value === 'remove';
    players.disabled = removing;
    players.value = String(kit?.players ?? 2);
    source.textContent = removing
      ? 'The design and other budget rows stay in the project.'
      : (kit?.source ?? '') +
        ' · ' +
        (kit?.id === 'happ' ? 'Check the ten listed switches against the button count. ' : '') +
        'Check sizes and wiring before buying. Matching only affects quantities. The design stays unchanged.';
    options.replaceChildren();
    optional.clear();
    if (kit && !removing)
      for (const part of kit.parts.filter((x) => x.optional)) {
        const existing = p ? undefined : result.lines.find((l) => l.id === 'kit:' + part.id);
        const option = checkbox(
          'option-' + part.id,
          existing?.name ?? part.name,
          !existing?.removed,
        );
        optional.set(part.id, option.box);
        option.box.onchange = preview;
        options.append(option.field);
      }
    options.hidden = !optional.size;
    match.field.hidden =
      !p || !items.some((i) => i.id === 'control:button' || i.id === 'control:stick');
    match.box.checked = true;
    detach.field.hidden = removing || (!p && !!current?.detached);
    detach.box.checked = !p && !removing && !!current?.detached;
    name.value = detach.box.checked ? (current?.name ?? '') : 'Custom · ' + (kit?.name ?? '');
    consent.field.hidden = !(current && select?.value !== 'keep');
    consent.box.required = !consent.field.hidden;
    consent.box.checked = false;
    apply.textContent = removing ? 'Remove kit' : p ? 'Apply kit' : 'Apply';
    rename();
  }
  detach.box.onchange = rename;
  match.box.onchange = preview;
  players.oninput = preview;
  name.oninput = preview;
  form.append(
    fieldGrid(preset, labeledField('Players', players)),
    source,
    detach.field,
    title,
    match.field,
    options,
    totals,
    consent.field,
    inventory,
  );
  reset();
  present(select, () => {
    const next = draft();
    const line = estimate(next, items, result.revision).lines.find(
      (l) => l.kit && !l.orphan && !l.removed,
    );
    commit(next, line?.id ?? '');
  });
}

interface Prepared {
  budget: Budget;
  id: string;
}
function budgetCatalogDetails(
  host: HTMLElement,
  line: CostLine | undefined,
  inDialog = false,
): void {
  if (!line || line.orphan || line.removed) return;
  const isControl = line.id.startsWith('control:');
  const isBoard =
    line.id.startsWith('wiring:board:') ||
    line.id.startsWith('pcb:') ||
    line.id.startsWith('board:') ||
    line.id.startsWith('electronics:');
  const isKitHardware =
    line.kit !== undefined && (line.category === 'controls' || line.category === 'electronics');
  if (!isControl && !isBoard && !isKitHardware) return;
  let refId = '';
  if (isControl) {
    const sizeIdx = line.id.indexOf(':size:');
    const base = sizeIdx === -1 ? line.id : line.id.slice(0, sizeIdx);
    const parts = base.split(':');
    const kind = parts[1] ?? '';
    const rest = parts.slice(2);
    if (rest.length && rest[0] !== 'pcb') {
      refId =
        rest.length >= 2 && (kind === 'trackball' || kind === 'spinner')
          ? rest[0] + '/' + rest.slice(1).join(':')
          : rest.join(':');
    }
  }
  const box = node('div', '', 'cost-catalog');
  box.dataset['budgetCatalog'] = line.id;
  if (refId) {
    const pair = node('div', '', 'cost-pair');
    const value = node('strong', refId);
    value.id = inDialog ? 'cost-dialog-catalog-id' : 'cost-catalog-id';
    pair.append(node('span', 'Catalog ID'), value);
    box.append(pair);
    void import('./catalog-browser.mjs')
      .then(({ canonicalCatalogIdentity }) => {
        if (!value.isConnected) return;
        const id = canonicalCatalogIdentity(line.id);
        value.textContent = id.status === 'unknown' ? id.displayLabel : id.canonicalId;
      })
      .catch(() => undefined);
  }
  const compare = control(
    inDialog ? 'dialog-catalog' : 'catalog-compare',
    'Compare in catalog',
    () => {
      void import('./catalog-browser.mjs')
        .then(({ openCatalogBrowser }) => openCatalogBrowser({ itemId: line.id, trigger: compare }))
        .catch(() => undefined);
    },
  );
  box.append(group(compare));
  host.append(box);
}

export function componentFields(
  form: HTMLFormElement,
  b: Budget,
  line: CostLine | undefined,
  items: CostItem[],
  revision: string,
  owned: HTMLInputElement,
) {
  budgetCatalogDetails(form, line, true);
  const kit = b.kit;
  if (!kit) return;
  if (!line) {
    const add = checkbox('add-part', 'Add to ' + kit.name);
    form.append(add.field);
    return (fields: CostFields): Prepared | undefined => {
      if (!add.box.checked) return;
      const key = crypto.randomUUID();
      const next = addPart(b, {
        id: key,
        name: fields.name,
        category: fields.category,
        source: 'Added by builder',
        url: '',
        hint: '',
        quantity: fields.quantity,
        optional: false,
        status: 'separate',
        perPlayer: false,
      });
      const id = 'kit:' + key;
      const row = estimate(next, items, revision).lines.find((l) => l.id === id);
      if (!row) throw Error('Could not add kit component.');
      return { budget: updateLine(next, row, fields), id };
    };
  }
  const part = kit.parts.find((x) => 'kit:' + x.id === line.id);
  if (!part) return;
  let status = part.status,
    covers = part.covers;
  const optional = checkbox('optional', 'Optional part', part.optional);
  const capacity = amount('capacity', part.included);
  const field = labeledField('Included per bundle', capacity);
  const tip = node('p');
  const candidates = estimate(b, items, revision).lines.filter(
    (l) =>
      !l.kit && !l.removed && !l.orphan && !l.custom && !l.print && l.unit === 'each' && l.quantity,
  );
  const choices: [string, string][] = [
    ['', 'Extra part'],
    ...candidates.map((l): [string, string] => [l.id, l.name]),
  ];
  if (covers && !candidates.some((l) => l.id === covers))
    choices.push([covers, 'Unavailable · ' + covers]);
  let partial = String(
    part.status === 'owned'
      ? (b.edits.find((e) => e.id === line.id)?.changes.owned ?? 0)
      : line.owned,
  );
  function explain() {
    field.hidden = capacity.disabled = status !== 'included';
    if (status === 'owned') {
      owned.value = String(line?.needed ?? 0);
    } else if (owned.disabled) owned.value = partial;
    owned.disabled = status === 'owned';
    tip.textContent =
      status === 'included'
        ? 'Bundle contents count once. Price any extras here.'
        : status === 'unknown'
          ? 'This item stays unresolved until you confirm its supply.'
          : status === 'owned'
            ? 'All required units are on hand. Set a price to include replacement value.'
            : 'Enter a separate quote for this component.';
    if (line?.coverageIssue)
      tip.append(' Review the match. Choose Extra part to count this separately.');
    if (part?.perPlayer)
      tip.append(
        ' Changing quantity fixes the total across player counts. Reset restores automatic scaling.',
      );
  }
  form.append(
    fieldGrid(
      choiceField(
        'cost-supply',
        'Supply',
        (['included', 'separate', 'owned', 'unknown'] as const).map(
          (k) => [k, statusLabels[k]] as const,
        ),
        status,
        (v) => {
          if (status !== 'owned') partial = owned.value;
          status = v;
          explain();
        },
      ),
      choiceField('cost-covers', 'Counts toward', choices, covers, (v) => {
        covers = v;
      }),
    ),
    fieldGrid(optional.field, field),
    tip,
  );
  explain();
  return (): Prepared => {
    const nextPart = {
      ...part,
      status,
      covers,
      reviewMatch: false,
      optional: optional.box.checked,
      included: status === 'included' ? maybe(capacity) : part.included,
    };
    return {
      budget: setKit(b, { ...kit, parts: kit.parts.map((x) => (x === part ? nextPart : x)) }),
      id: line.id,
    };
  };
}

export function kitDetails(
  host: HTMLElement,
  b: Budget,
  line: CostLine,
  question: (title: string, detail: string, label: string, apply: () => void) => void,
  commit: (next: Budget, id: string) => void,
) {
  budgetCatalogDetails(host, line);
  if (!line.kit) return;
  const part = b.kit?.parts.find((x) => 'kit:' + x.id === line.id);
  if (!part || line.orphan) return;
  if (part.id === 'door') {
    const alt = part.url === decorativeDoor.url ? workingDoor : decorativeDoor;
    const swap = control(
      'swap-door',
      alt === decorativeDoor ? 'Use decorative door' : 'Use working door',
      () => {
        question(
          'Replace this component?',
          line.name +
            ' → ' +
            alt.name +
            '. ' +
            alt.hint +
            ' This clears only this row’s edits and quote. The new door is priced separately.',
          'Replace',
          () => commit(substitutePart(b, line.id, alt), line.id),
        );
      },
    );
    host.append(group(swap));
  }
  if (part.optional) host.append(node('p', 'Optional part'));
  if (part.url) {
    // Only link to reviewed listings. An imported project can carry its own descriptions.
    const original = [decorativeDoor, ...kitCatalog.flatMap((p) => p.parts)].find(
      (p) => p.url === part.url,
    );
    if (original) {
      const listing = node('a', 'Original listing · ' + original.source);
      listing.href = original.url;
      listing.target = '_blank';
      listing.rel = 'noopener noreferrer';
      host.append(listing, node('br'));
    } else host.append(node('p', part.url));
  }
  const guide = node('a', 'Kit inventory and compatibility');
  guide.href = './docs/reference/arcade-kits/';
  guide.target = '_blank';
  guide.rel = 'noopener noreferrer';
  host.append(guide);
}
