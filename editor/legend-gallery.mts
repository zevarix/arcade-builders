import type { Design } from '../model.mjs';
import { cabinetStructure, inspectShell, type Cabinet } from './cabinet-model.mjs';
import { errorMessage, loadStyles, showDialog, shown, units } from './dom.mjs';
import { glyph } from './desktop-dom.mjs';
import { legends, type Legend } from './legend-catalog.mjs';
import { buildLegend } from './legend-builder.mjs';
import { legendPreview } from './legend-preview.mjs';

import { node, button } from './legend-elements.mjs';
import { legendPassage } from './legend-passage.mjs';
import { readout, factor } from './dom.mjs';
import { shortlist } from './legend-shortlist.mjs';

function link(text: string, href: string) {
  const a = node('a', '', text);
  a.href = './docs/' + href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
const playerCount = (l: Legend) => l.players + (l.players === 1 ? ' player' : ' players');
const screenSize = (l: Legend) => l.screen + '″';
const initialAngle = 32;
function turntable() {
  const view = node('div', 'lg-stage');
  const object = node('div', 'lg-object');
  const controls = node('div', 'lg-turn');
  const angle = node('input');
  angle.type = 'range';
  angle.min = '-180';
  angle.max = '180';
  angle.setAttribute('aria-label', 'View angle');
  let current: Cabinet | undefined;
  function draw(yaw: number) {
    if (!current) return;
    const degrees = ((((Math.round(yaw) + 180) % 360) + 360) % 360) - 180;
    const value = yaw === 180 ? 180 : degrees;
    angle.value = String(value);
    angle.setAttribute('aria-valuetext', value + ' degrees');
    object.replaceChildren(legendPreview(current, value));
  }
  angle.oninput = () => draw(angle.valueAsNumber);
  function turn(label: string, amount: number, path: string) {
    const b = button('', () => draw(amount ? angle.valueAsNumber + amount : initialAngle));
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(glyph(path));
    return b;
  }
  controls.append(
    turn('Rotate left', -30, 'M15 5l-7 7 7 7'),
    angle,
    turn('Rotate right', 30, 'M9 5l7 7-7 7'),
    turn('Reset view', 0, 'M4 4v6h6M4 10a8 8 0 1 1 1 7'),
  );
  let drag: { id: number; x: number; yaw: number } | undefined;
  object.onpointerdown = (e) => {
    if (e.button !== 0 || drag) return;
    drag = { id: e.pointerId, x: e.clientX, yaw: angle.valueAsNumber };
    object.setPointerCapture(e.pointerId);
  };
  object.onpointermove = (e) => {
    if (drag?.id === e.pointerId)
      draw(drag.yaw + ((e.clientX - drag.x) * 240) / object.clientWidth);
  };
  object.onlostpointercapture = () => {
    drag = undefined;
  };
  object.onpointercancel = () => {
    if (drag) draw(drag.yaw);
    drag = undefined;
  };
  view.append(object, controls);
  return {
    view,
    render(c: Cabinet) {
      current = c;
      drag = undefined;
      draw(initialAngle);
    },
  };
}

function filters(refresh: () => void) {
  const header = node('div', 'lg-search');
  const search = node('input');
  search.type = 'search';
  search.placeholder = 'Search';
  search.setAttribute('aria-label', 'Search cabinets');
  search.oninput = refresh;
  const choices = node('div', 'lg-options');
  choices.id = 'legend-filters';
  choices.hidden = true;
  const toggle = button('Filters', () => {
    choices.hidden = !choices.hidden;
    toggle.setAttribute('aria-expanded', String(!choices.hidden));
  });
  const filterIcon = glyph('M3 6h9m4 0h5M3 17h4m4 0h10M12 4h4v4h-4zM7 15h4v4H7z');
  toggle.setAttribute('aria-controls', choices.id);
  toggle.setAttribute('aria-expanded', 'false');
  function filter(title: string, value: (l: Legend) => string) {
    const label = node('label', '', title);
    const select = node('select');
    select.add(new Option('All', ''));
    const values = [...new Set(legends.map(value))].sort((a, b) =>
      a.localeCompare(b, 'en', { numeric: true }),
    );
    for (const v of values) select.add(new Option(v, v));
    select.onchange = refresh;
    label.append(select);
    choices.append(label);
    return { select, matches: (l: Legend) => !select.value || select.value === value(l) };
  }
  const options = [
    filter('Collection', (l) => l.collection),
    filter('Manufacturer', (l) => l.maker),
    filter('Era', (l) => l.era),
    filter('Players', playerCount),
    filter('Screen', screenSize),
  ];
  const reset = button(
    'Clear all',
    () => {
      search.value = '';
      for (const option of options) option.select.value = '';
      refresh();
      search.focus();
    },
    'lg-clear',
  );
  const count = node('span');
  count.setAttribute('role', 'status');
  const tally = node('div', 'lg-tally');
  tally.append(count, reset);
  header.append(search, toggle);
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return {
    header,
    choices,
    tally,
    match() {
      const query = normalize(search.value);
      const selected = options.filter((o) => o.select.value);
      reset.hidden = !search.value && !selected.length;
      toggle.replaceChildren(
        filterIcon,
        selected.length ? 'Filters (' + selected.length + ')' : 'Filters',
      );
      const matches = legends.filter(
        (l) =>
          selected.every((o) => o.matches(l)) &&
          normalize(
            [
              l.id,
              l.title,
              l.inspiration,
              l.maker,
              l.collection,
              l.description,
              l.controls === 'twin'
                ? 'twin sticks dual joystick'
                : ['wheel', 'brake', 'nitro'].includes(l.controls)
                  ? 'steering wheels'
                  : '',
            ].join(' '),
          ).includes(query),
      );
      count.textContent = [
        matches.length + (matches.length === 1 ? ' cabinet' : ' cabinets'),
        ...selected.map((o) => o.select.value),
      ].join(' · ');
      return matches;
    },
    search,
    reset,
  };
}

interface Entry {
  item: Legend;
  model: Cabinet;
  tile: HTMLButtonElement;
}
let styled = false;
export async function openLegends(
  parent: HTMLDialogElement,
  panel: Design,
  include: boolean,
  controllerInfo: string,
  replacement: string,
  apply: (c: Cabinet) => void,
) {
  if (!styled) {
    await loadStyles('./legends.css');
    styled = true;
  }
  if (!parent.open) return;
  const dialog = node('dialog');
  dialog.id = 'legends';
  const title = node('h1', '', 'Cabinet Legends');
  title.id = 'legends-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const body = node('div', 'dialog-body');
  const browse = node('div', 'lg-browse');
  const grid = node('div', 'lg-grid');
  const detail = node('div', 'lg-detail');
  const reading = node('div', 'lg-reading');
  const narrow = window.matchMedia('(max-width: 760px)');
  const back = button(
    '← Back to gallery',
    () => {
      dialog.classList.remove('lg-inspect');
      active?.tile.focus();
    },
    'lg-back',
  );
  const category = node('p', 'lg-category');
  const name = node('h2');
  name.tabIndex = -1;
  const subject = node('p', 'lg-subject');
  const stage = turntable();
  const sizes = node('p', 'lg-sizes');
  const description = node('p');
  const note = node('p', 'lg-note', 'Example dimensions. Verify before cutting. ');
  note.append(link('Sources', 'reference/sources/#cabinet-legends-sources'));
  const check = node('input');
  check.type = 'checkbox';
  check.checked = include;
  const linked = node('label', 'lg-linked', 'Include current controller');
  linked.prepend(check);
  const snapshot = node('p', 'lg-note');
  snapshot.textContent =
    controllerInfo + ' · Replaces the example controls. Check fit under Surfaces.';
  const status = node('p', 'lg-status');
  status.setAttribute('role', 'status');
  const notice = node('p', 'lg-notice', replacement);
  function finish(c: Cabinet) {
    if (!parent.open || !dialog.open) return;
    cabinetStructure(c);
    dialog.close();
    parent.close();
    apply(c);
  }
  const use = button(
    'Use cabinet',
    () => {
      if (candidate) finish(candidate);
    },
    'primary',
  );
  const footer = node('div', 'lg-actions');
  footer.append(
    button('Cancel', () => dialog.close()),
    use,
  );
  const empty = node('p', 'lg-empty', 'No matching cabinets. Try fewer filters or clear all. ');
  empty.append(
    button('Show all cabinets', () => filtersUi.reset.click()),
    button('Cancel', () => dialog.close()),
  );
  const filtersUi = filters(refresh);
  let active: Entry | undefined;
  let candidate: Cabinet | undefined;
  let request = 0;
  const entries = await Promise.all(
    legends.map(async (item) => {
      const model = await buildLegend(item);
      const tile = button(
        '',
        () => {
          select(entry);
          if (narrow.matches) {
            dialog.classList.add('lg-inspect');
            reading.scrollTop = 0;
            back.focus();
          }
        },
        'lg-tile',
      );
      const entry: Entry = { item, model, tile };
      // A keyboard user can jump from a result straight to its view controls.
      tile.addEventListener('click', (e) => {
        if (!narrow.matches && e.detail === 0) name.focus();
      });
      tile.dataset['preset'] = item.id;
      tile.append(
        legendPreview(model, initialAngle, true),
        node('strong', '', item.title),
        node('span', 'lg-inspiration', item.inspiration),
        node('span', '', playerCount(item) + ' · ' + screenSize(item)),
      );
      tile.title = item.inspiration;
      return entry;
    }),
  );
  if (!parent.open) return;
  const list = shortlist(entries, replacement, finish, (open) => {
    dialog.classList.toggle('lg-comparing', open);
    if (open) body.append(list.screen);
    else {
      list.screen.remove();
      dialog.classList.remove('lg-inspect');
      if (list.compare.disabled) filtersUi.search.focus();
    }
  });
  dialog.onkeydown = (event) => {
    if (event.key === 'Escape' && !event.isComposing && list.screen.isConnected) {
      event.preventDefault();
      list.close();
    }
  };
  filtersUi.tally.append(list.compare);
  grid.append(...entries.map((e) => e.tile));
  browse.append(filtersUi.header, filtersUi.choices, filtersUi.tally, grid, empty);
  reading.append(
    back,
    category,
    name,
    subject,
    stage.view,
    sizes,
    list.tools,
    list.info,
    description,
    note,
    linked,
    snapshot,
    notice,
    status,
  );
  detail.append(reading, footer);
  body.append(browse, detail);
  dialog.append(title, body);
  parent.after(dialog);
  function select(entry: Entry | undefined) {
    if (entry !== active) reading.scrollTop = 0;
    active = entry;
    list.update(entry);
    for (const e of entries) {
      e.tile.setAttribute('aria-pressed', String(entry === e));
    }
    detail.hidden = !entry;
    const version = ++request;
    candidate = undefined;
    use.disabled = true;
    if (!entry) {
      dialog.classList.remove('lg-inspect');
      return;
    }
    const l = entry.item;
    category.textContent = l.collection + ' · ' + l.era;
    name.textContent = l.title;
    subject.textContent = l.maker + ' · ' + l.inspiration;
    description.textContent = l.description;
    const cue = legends.find((entry) => entry.id === l.id)?.workshop;
    if (cue) description.append(' Before cutting · ' + cue);
    if (l.collection === 'Cabinet Legends II')
      description.append(' ', link('Family guide', 'cabinet/legends-ii/'));
    const s = entry.model.shell;
    const shellSize = [s.width, inspectShell(s).depth, s.height]
      .map((v) => (v === null ? '?' : shown(v)))
      .join(' × ');
    sizes.textContent =
      playerCount(l) +
      ' · ' +
      screenSize(l) +
      ' ' +
      l.aspect +
      ' · Shell ' +
      shellSize +
      ' ' +
      units();
    const assembled = legendPassage(entry.model, {
      width: null,
      height: null,
      allowance: null,
      orientation: 'upright',
    });
    if (assembled.height !== null && assembled.height !== s.height)
      sizes.append(
        ' · Assembled ' + readout(assembled.height * factor()) + ' ' + units() + ' high',
      );
    else if (
      assembled.height === null &&
      assembled.minHeight !== null &&
      assembled.minHeight !== s.height
    )
      sizes.append(
        ' · Assembled ≥ ' + readout(assembled.minHeight * factor()) + ' ' + units() + ' high',
      );
    snapshot.hidden = !check.checked;
    status.textContent = check.checked ? 'Preparing controller…' : '';
    stage.view.hidden = true;
    const preview = async () => {
      const c = check.checked ? await buildLegend(l, panel) : entry.model;
      if (version !== request || !dialog.open) return;
      cabinetStructure(c);
      stage.render(c);
      stage.view.hidden = false;
      status.textContent = '';
      candidate = c;
      use.disabled = false;
    };
    void preview().catch((err: unknown) => {
      if (version === request) status.textContent = errorMessage(err);
    });
  }
  function refresh() {
    const found: readonly Legend[] = filtersUi.match();
    for (const e of entries) e.tile.hidden = !found.includes(e.item);
    empty.hidden = found.length > 0;
    grid.hidden = !found.length;
    if (!active || active.tile.hidden) select(entries.find((e) => !e.tile.hidden));
    grid.scrollTop = 0;
  }
  check.onchange = () => select(active);
  dialog.onclose = () => dialog.remove();
  showDialog(dialog);
  refresh();
  if (!narrow.matches) filtersUi.search.focus();
}
