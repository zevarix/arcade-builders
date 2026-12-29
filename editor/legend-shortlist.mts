import type { Cabinet } from './cabinet-model.mjs';
import { errorMessage, factor, shown, units } from './dom.mjs';
import type { Legend } from './legend-catalog.mjs';
import { legendPassage, validDoorway, withDoorway, type Doorway } from './legend-passage.mjs';
import { legendPreview } from './legend-preview.mjs';
import { button, node } from './legend-elements.mjs';

interface Entry {
  item: Legend;
  model: Cabinet;
  tile: HTMLButtonElement;
}

const key = 'arcade-builders:legend-shortlist:v1';
const limit = 3;

function restore(entries: Entry[]) {
  const list: Entry[] = [];
  try {
    const raw = localStorage.getItem(key);
    const ids: unknown = raw && raw.length < 4096 && JSON.parse(raw);
    if (Array.isArray(ids)) {
      for (const id of ids) {
        const entry = entries.find((e) => e.item.id === id);
        if (entry && !list.includes(entry)) list.push(entry);
        if (list.length === limit) break;
      }
    }
  } catch {
    // A corrupt or unavailable preference never prevents using the gallery.
  }
  return list;
}

function opening(refresh: () => void) {
  const form = node('div', 'lg-opening');
  function field(title: string, zero = false) {
    const label = node('label', '', title + ' (' + units() + ')');
    const input = node('input');
    input.type = 'number';
    input.inputMode = 'decimal';
    input.min = '0';
    input.max = shown(1000);
    input.step = 'any';
    if (zero) input.value = '0';
    input.oninput = refresh;
    label.append(input);
    form.append(label);
    return () => {
      const v = input.valueAsNumber / factor();
      const invalid =
        input.validity.badInput ||
        (input.value !== '' && (!Number.isFinite(v) || v > 1000 || (zero ? v < 0 : v <= 0)));
      input.setAttribute('aria-invalid', String(invalid));
      return invalid || input.value === '' ? null : v;
    };
  }
  const width = field('Door width');
  const height = field('Door height');
  const allowance = field('Allowance per side', true);
  const facing = node('label', '', 'Orientation');
  const orientation = node('select');
  orientation.add(new Option('Front first · width', 'upright'));
  orientation.add(new Option('Sideways · depth', 'rotated'));
  orientation.onchange = refresh;
  facing.append(orientation);
  form.append(facing);
  const read = (): Doorway => ({
    width: width(),
    height: height(),
    allowance: allowance(),
    orientation: orientation.value === 'rotated' ? 'rotated' : 'upright',
  });
  return { form, read };
}

function cabinetSummary(entry: Entry) {
  const { item, model } = entry;
  const view = node('article', 'lg-option');
  view.dataset['compare'] = item.id;
  const name = node('h3', '', item.title);
  name.id = 'compare-' + item.id;
  view.setAttribute('aria-labelledby', name.id);
  const preview = legendPreview(model, 32, true);
  function controlType() {
    if (item.id === 'light-aim') return 'Optical + auxiliary buttons';
    if (item.id === 'pinball') return 'Flippers + launch';
    if (item.id === 'opposed') return 'Opposing stations';
    switch (item.controls) {
      case 'ball':
        return 'Trackball';
      case 'spin':
        return 'Spinner';
      case 'dock':
        return 'Portable sticks';
      case 'wheel':
      case 'brake':
      case 'nitro':
        return item.players === 1 ? 'Steering wheel' : 'Steering wheels';
      case 'twin':
        return 'Twin sticks';
      default:
        return model.players?.mode === 'removable' ? 'Removable deck' : 'Fixed deck';
    }
  }
  const facts = node('dl');
  const row = (label: string, value: string) =>
    facts.append(node('dt', '', label), node('dd', '', value));
  row('Display', item.screen + '″ · ' + item.aspect);
  row('Players', String(item.players));
  row('Controls', controlType());
  const gaps = node('div', 'lg-gaps');
  const apply = button('Use cabinet', null, 'lg-pick');
  const remove = button('Remove', null);
  for (const b of [remove, apply]) b.setAttribute('aria-describedby', name.id);
  const actions = node('div', 'lg-actions');
  actions.append(remove, apply);
  view.append(preview, name, facts, gaps);
  if (item.style === 'pedestal')
    view.append(
      node(
        'p',
        'lg-note',
        'Includes the separate display in its playing position. Check the body alone in Review using measured stripped dimensions.',
      ),
    );
  view.append(actions);
  const size = (exact: number | null, minimum: number | null) => {
    if (exact !== null) return shown(exact) + ' ' + units();
    return minimum === null ? 'Unknown' : '≥ ' + shown(minimum) + ' ' + units();
  };
  const showDimensions = (d: Doorway) => {
    const s = legendPassage(model, d);
    row('Width', size(s.width, s.minWidth));
    row('Depth', size(s.depth, s.minDepth));
    row('Height', size(s.height, s.minHeight));
  };
  const refresh = (d: Doorway) => {
    const { width, depth, height, across, above, status } = legendPassage(model, d);
    const margin = (value: number | null, known: boolean) => {
      if (value === null) return 'Unknown';
      const v = Number(shown(Math.abs(value)));
      const amount = (v === 0 && value !== 0 ? '<0.0001' : String(v)) + ' ' + units();
      if (value < 0) return (known ? '' : '≥ ') + amount + ' short';
      if (value > 0) return amount + ' left';
      return 'No gap';
    };
    const conflict = status === 'conflict';
    gaps.hidden = !validDoorway(d);
    gaps.replaceChildren(
      node(
        'strong',
        '',
        conflict
          ? 'Too small'
          : status === 'possible conflict'
            ? 'Check tolerance'
            : across === null || above === null
              ? 'Incomplete dimensions'
              : 'Verify measurements',
      ),
      node(
        'span',
        '',
        (d.orientation === 'upright' ? 'Width' : 'Depth') +
          ' across · ' +
          margin(across, (d.orientation === 'upright' ? width : depth) !== null),
      ),
      node('span', '', 'Above · ' + margin(above, height !== null)),
    );
    gaps.classList.toggle('lg-short', conflict);
  };
  return { view, apply, remove, showDimensions, refresh };
}

export function shortlist(
  entries: Entry[],
  replacement: string,
  finish: (c: Cabinet) => void,
  show: (open: boolean) => void,
) {
  const picked = restore(entries);
  const compare = button('', open, 'lg-compare');
  const add = button('', toggle, 'lg-add');
  const mobile = button('', open, 'lg-compare lg-mobile');
  const tools = node('div', 'lg-tools');
  tools.append(add, mobile);
  const info = node('p', 'lg-note');
  info.setAttribute('role', 'status');
  const screen = node('section');
  screen.id = 'legend-compare';
  const toolbar = node('div', 'lg-tally');
  const back = button('← Back to gallery', close);
  const clear = button('Clear comparison', () => {
    picked.length = 0;
    save();
    close();
  });
  const title = node('h2', '', 'Compare cabinets');
  title.tabIndex = -1;
  toolbar.append(back, title, clear);
  const door = opening(refresh);
  const carry = node('input');
  carry.type = 'checkbox';
  const label = node('label', 'lg-linked', 'Carry doorway to Review');
  label.prepend(carry);
  const help = node('p', 'lg-note');
  help.setAttribute('role', 'status');
  const cards = node('div', 'lg-options-grid');
  const notice = node('p', 'lg-notice', replacement);
  const message = node('p', 'lg-status');
  message.setAttribute('role', 'status');
  const summary = node(
    'p',
    'lg-note',
    'Assembled examples with their own controls. ≥ marks a minimum. Allowance applies on all four sides.',
  );
  const guide = node('a', '', 'Doorway guide');
  guide.href = './docs/cabinet/planning/#compare-a-shortlist';
  guide.target = '_blank';
  guide.rel = 'noopener noreferrer';
  summary.append(' ', guide);
  screen.append(toolbar, summary, door.form, label, help, notice, message, cards);
  let active: Entry | undefined;
  let temporary = false;
  let views: ReturnType<typeof cabinetSummary>[] = [];
  function update(entry: Entry | undefined) {
    active = entry;
    const included = entry && picked.includes(entry);
    const full = picked.length === limit;
    add.disabled = !entry || (!included && full);
    add.textContent = included ? 'Remove from comparison' : 'Add to comparison';
    add.setAttribute('aria-pressed', String(!!included));
    info.textContent = [
      !included && full ? 'Comparison full. Remove a cabinet in Compare.' : '',
      temporary ? 'Comparison available for this visit only.' : '',
    ]
      .filter(Boolean)
      .join(' ');
    for (const b of [compare, mobile]) {
      b.textContent = 'Compare (' + picked.length + ')';
      b.disabled = !picked.length;
    }
    for (const e of entries) {
      const saved = picked.includes(e);
      e.tile.classList.toggle('lg-saved', saved);
      if (saved) e.tile.setAttribute('aria-description', 'In comparison');
      else e.tile.removeAttribute('aria-description');
    }
  }
  function save() {
    try {
      if (picked.length) localStorage.setItem(key, JSON.stringify(picked.map((e) => e.item.id)));
      else localStorage.removeItem(key);
      temporary = false;
    } catch {
      temporary = true;
    }
    update(active);
  }
  function toggle() {
    if (!active) return;
    const i = picked.indexOf(active);
    if (i !== -1) picked.splice(i, 1);
    else if (picked.length < limit) picked.push(active);
    save();
  }
  function refresh() {
    const d = door.read();
    const valid = validDoorway(d);
    carry.disabled = !valid;
    if (!valid) carry.checked = false;
    help.textContent = door.form.querySelector('[aria-invalid="true"]')
      ? 'Use positive dimensions and a nonnegative allowance up to ' +
        shown(1000) +
        ' ' +
        units() +
        '.'
      : valid
        ? 'Total gaps after allowance. Measure controls, supports and tolerance. Check turns, thresholds and stairs separately.'
        : 'Enter the opening and allowance to compare clearances.';
    for (const v of views) v.refresh(d);
  }
  function render() {
    message.textContent = '';
    views = picked.map((entry, i) => {
      const card = cabinetSummary(entry);
      card.showDimensions(door.read());
      card.remove.onclick = () => {
        picked.splice(i, 1);
        save();
        if (!picked.length) {
          close();
          return;
        }
        render();
        views[Math.min(i, picked.length - 1)]?.remove.focus();
      };
      card.apply.onclick = () => {
        try {
          finish(carry.checked ? withDoorway(entry.model, door.read()) : entry.model);
        } catch (err) {
          message.textContent = errorMessage(err);
        }
      };
      return card;
    });
    cards.replaceChildren(...views.map((v) => v.view));
    refresh();
  }
  function open() {
    render();
    show(true);
    screen.scrollTop = 0;
    title.focus();
  }
  function close() {
    show(false);
    if (!compare.disabled) compare.focus();
  }
  return { tools, info, screen, compare, update, close };
}
