import { factor, shown, units } from './dom.mjs';
import { labeledField, fieldGrid, decimalInput, readDecimal, choiceField } from './desktop-dom.mjs';
import { edges, measureTrim } from './trim-geometry.mjs';
import { blankTrim, finishes, validateTrim, trimFields, isSize } from './trim-model.mjs';
import type { Cabinet } from './cabinet-model.mjs';

const length = (v: number | null) => (v === null ? 'unknown' : shown(v) + ' ' + units());
export function trimEditor(
  host: HTMLElement,
  commit: (c: Cabinet) => void,
  say: (m: string, p?: boolean) => void,
  report: () => void,
) {
  let latest: Cabinet | undefined;
  let id = 'left:1',
    run = blankTrim(id);
  function save(remove = false) {
    if (!latest) return;
    try {
      const next = [...(latest.trim ?? [])],
        i = next.findIndex((v) => v.edge === id);
      if (i >= 0) next.splice(i, 1);
      if (!remove) next.splice(i < 0 ? next.length : i, 0, run);
      commit({
        ...latest,
        schemaVersion: latest.schemaVersion >= 7 ? latest.schemaVersion : 6,
        trim: validateTrim(next),
      });
    } catch (err) {
      say(err instanceof Error ? err.message : 'Check the edge measurements.', true);
      render(latest);
    }
  }
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const path = node('select');
  path.id = 'trim-edge';
  path.onchange = () => {
    id = path.value;
    if (latest) render(latest);
  };
  const finish = choiceField(
    'trim-finish',
    'Finish',
    [
      ['bare', finishes.bare],
      ['band', finishes.band],
      ['molding', finishes.molding],
    ] as const,
    'bare',
    (key) => {
      run.finish = key;
      run.groove = false;
      save();
    },
  );
  const color = node('input');
  color.type = 'color';
  color.id = 'trim-color';
  color.onchange = () => {
    run.color = color.value;
    save();
  };
  const fields = fieldGrid();
  const inputs = new Map<keyof typeof trimFields, HTMLInputElement>();
  for (const k of Object.keys(trimFields)) {
    if (!isSize(k)) continue;
    const input = decimalInput();
    input.id = 'trim-' + k;
    input.min = '0';
    input.placeholder =
      k === 'piece' ? 'Continuous' : k === 'gapLength' || k === 'gapStart' ? 'None' : 'Unknown';
    inputs.set(k, input);
    input.onchange = () => {
      const v = run[k],
        raw = k === 'waste';
      const n = readDecimal(
        input,
        v,
        v === null ? '' : raw ? String(v) : shown(v),
        raw ? 1 : factor(),
      );
      if (n === undefined) return say('Check ' + trimFields[k] + '.', true);
      if (n !== v) {
        run[k] = n;
        save();
      }
    };
    fields.append(labeledField(trimFields[k], input));
  }
  const summary = node('p');
  summary.id = 'trim-summary';
  summary.role = 'status';
  const details = node('p');
  details.id = 'trim-checks';
  const groove = node('input');
  groove.type = 'checkbox';
  groove.id = 'trim-groove';
  groove.onchange = () => {
    run.groove = groove.checked;
    save();
  };
  const slot = labeledField('Request measured slot', groove);
  const note = node('p');
  const remove = node('button', 'Clear edge');
  remove.id = 'trim-remove';
  remove.type = 'button';
  remove.onclick = () => save(true);
  const plan = node('button', 'Parts plan');
  plan.type = 'button';
  plan.onclick = report;
  host.append(
    node('h2', 'Edge paths'),
    labeledField('Panel and edge', path),
    fieldGrid(finish, labeledField('Color', color)),
    summary,
    note,
    fields,
    slot,
    details,
    fieldGrid(remove, plan),
  );
  function render(c: Cabinet) {
    latest = c;
    const paths = edges(c);
    const options = new Map(paths.map((e) => [e.id, e.name]));
    for (const r of c.trim ?? [])
      if (!options.has(r.edge)) options.set(r.edge, r.edge + ' · detached');
    if (!options.has(id)) id = 'left:1';
    const active = c.trim?.find((r) => r.edge === id);
    remove.disabled = !active;
    run = { ...(active ?? blankTrim(id)) };
    path.replaceChildren(
      ...Array.from(
        options,
        ([key, name]) =>
          new Option(
            name + (c.trim?.some((r) => r.edge === key) ? ' •' : ''),
            key,
            false,
            key === id,
          ),
      ),
    );
    const select = finish.querySelector('select');
    if (select) select.value = run.finish;
    color.value = run.color;
    groove.checked = run.groove;
    slot.hidden = run.finish !== 'molding';
    fields.hidden = run.finish === 'bare';
    for (const [key, input] of inputs) {
      const v = run[key];
      input.value = v === null ? '' : key === 'waste' ? String(v) : shown(v);
      if (input.parentElement)
        input.parentElement.hidden =
          ['slotWidth', 'slotDepth', 'offset'].includes(key) && slot.hidden;
    }
    const row = measureTrim(
      run,
      paths.find((p) => p.id === id),
    );
    summary.textContent =
      'Path ' +
      length(row.path) +
      (fields.hidden
        ? ' · Bare edge'
        : ' · Straight ' +
          length(row.straight) +
          ' · Arc ' +
          length(row.arc) +
          ' · ' +
          (row.joins ?? 'Unknown') +
          ' joins · Buy ' +
          length(row.purchase) +
          (row.count === null ? '' : ' (' + row.count + ' pieces)'));
    note.textContent =
      'Lengths in ' +
      units() +
      '. Side paths follow the arrow. Panel edges run clockwise from rear left, including the next corner. Use both gap fields for an interruption. Link a controller to edit its edges.';
    details.textContent =
      (row.groove ? 'Measured groove requested. ' : '') +
      row.issues.join(' ') +
      ' Verify on scrap. Editing a finish alone creates no slot. Explicit edges replace the full perimeter estimate for that panel or pair of sides.';
  }
  return { render };
}
