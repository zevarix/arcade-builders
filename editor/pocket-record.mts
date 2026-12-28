import type { Design } from '../model.mjs';
import { units, errorMessage } from './dom.mjs';
import { download } from './downloads.mjs';
import {
  checkedRecord,
  contactFields,
  contacts,
  pocketRecordLimit,
  pocketTarget,
  readPocketRecord,
  spacerKeys,
  compareSpacer,
  type Bearing,
  tools,
} from './pocket-record-model.mjs';

type Controls<K extends string> = Record<K, HTMLInputElement>;
export function spacerFields(measurement: (title: string) => HTMLInputElement) {
  const spacer = {
    bore: measurement('Spacer bore'),
    outside: measurement('Spacer outside diameter'),
    thickness: measurement('Spacer thickness'),
  };
  const box = document.createElement('div'),
    label = document.createElement('strong');
  label.textContent = 'Check an underside spacer';
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  const info = document.createElement('p');
  info.className = 'group-hint';
  info.textContent =
    'Use one flat, centered washer inside the recess. Measure its full bearing face and the continuous ring or flat retainer face. With a spacer, blank top layers means none. Leave all spacer fields empty to omit it.';
  for (const key of spacerKeys) {
    const input = spacer[key];
    input.id = 'retainer-spacer-' + key;
    if (input.parentElement) fields.append(input.parentElement);
  }
  box.append(label, info, fields);
  return { spacer, box };
}

export function compareLayers(
  inputs: ReturnType<typeof spacerFields>,
  read: (input: HTMLInputElement) => number | null,
  contact: Bearing,
  hole: number | null,
  seat: number | null,
  depth: number,
  local: number | null,
  top: number | null,
  confirmed: boolean,
  incomplete: boolean,
  measure: (value: number) => string,
  checks: string[],
) {
  const { bore, outside, thickness } = inputs.spacer;
  const spacer = compareSpacer(
    { bore: read(bore), outside: read(outside), thickness: read(thickness) },
    contact,
    hole,
    seat,
    depth,
  );
  if (!spacer && top === null && !confirmed) return undefined;
  if (spacer?.message) checks.push(spacer.message);
  if (
    !confirmed ||
    (!spacer && top === null) ||
    spacer?.thickness === null ||
    incomplete ||
    local === null ||
    hole === null
  ) {
    checks.push(
      'Layer comparison withheld. Enter the extra thickness, confirm coverage and check the retainer and opening.',
    );
    return null;
  }
  const total = local + (top ?? 0) + (spacer?.thickness ?? 0);
  if (!Number.isFinite(total)) throw Error('Check the measured layer thickness.');
  if (spacer && spacer.clearance !== null && spacer.area !== null) {
    const area = Number((spacer.area * (units() === 'mm' ? 25.4 ** 2 : 1)).toFixed(4));
    checks.push(
      'Spacer wall gap ' +
        measure(spacer.clearance) +
        ' · projected spacer area on the floor ' +
        (area === 0 ? '<0.0001' : String(area)) +
        ' ' +
        units() +
        '².',
    );
  }
  checks.push(
    'Local stack ' +
      measure(total) +
      (spacer
        ? top
          ? ' including top layers and spacer.'
          : ' including spacer.'
        : ' including top layers.'),
  );
  return total;
}

interface Face extends Controls<(typeof contacts)[number]> {
  support: ReturnType<typeof spacerFields>;
  kind: HTMLSelectElement;
  corners: HTMLTextAreaElement;
  span: HTMLInputElement;
  visibility: () => void;
}

function collect<K extends string>(inputs: Controls<K>, keys: readonly K[]) {
  const data: Partial<Record<K, number | null>> = {};
  for (const k of keys) {
    const input = inputs[k];
    if (input.validity.badInput) throw Error('Complete each number or leave it blank.');
    data[k] = input.value === '' ? null : input.valueAsNumber;
  }
  return data;
}

export function pocketRecords(
  bench: HTMLDetailsElement,
  signal: AbortSignal,
  preview: () => void,
  current: () => { geometry: Design | null; id: string; applied?: boolean },
  cutter: Controls<(typeof tools)[number]>,
  face?: Face,
) {
  const unit = units();
  const operation = face ? 'recess' : 'panel';
  const dialog = bench.closest('dialog');
  if (!dialog) throw Error('Pocket editor unavailable.');
  const actions = document.createElement('div'),
    file = document.createElement('input'),
    note = document.createElement('p'),
    status = document.createElement('p');
  file.type = 'file';
  file.hidden = true;
  file.accept = '.json,application/json';
  status.role = 'status';
  status.id = 'pocket-record-status';
  actions.className = 'actions';
  note.className = status.className = 'group-hint';
  note.id = 'pocket-record-note';
  bench.append(note, file, actions, status);
  const buttons: HTMLButtonElement[] = [];
  let version = 0,
    dirty = false,
    busy = false,
    loaded = false;
  function changed(event: Event) {
    if (event.target === file) return;
    version++;
    const field = event.target;
    if (field instanceof HTMLSelectElement && field.id === 'panel-pocket-select') {
      dirty = loaded = false;
      if (event.type === 'change') updateButtons();
    } else if (field instanceof Node && bench.contains(field)) {
      dirty = true;
      if (
        face?.span.checked &&
        field !== face.span &&
        !Object.values(cutter).some((c) => c === field)
      ) {
        face.span.checked = false;
        preview();
      }
    } else if (loaded || face?.span.checked) {
      if (face?.span.checked) {
        face.span.checked = false;
        preview();
      }
      status.textContent = 'Pocket edited. Recheck the measurements and any layer coverage.';
      return;
    }
    status.textContent = '';
  }
  dialog.addEventListener('input', changed, { signal });
  dialog.addEventListener('change', changed, { signal });
  function action(id: string, title: string, run: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'pocket-record-' + id;
    b.textContent = title;
    b.onclick = run;
    buttons.push(b);
    actions.append(b);
    return b;
  }
  function fill(data?: ReturnType<typeof checkedRecord>) {
    for (const key of tools) cutter[key].value = data?.cutter[key]?.toString() ?? '';
    if (face) {
      const item = data?.face;
      face.kind.value = item?.shape ?? 'round';
      for (const k of spacerKeys)
        face.support.spacer[k].value = item?.spacer?.[k]?.toString() ?? '';

      for (const key of contacts)
        face[key].value =
          item?.dimensions[key]?.toString() ??
          (key === 'rotation' && !(item && Object.hasOwn(item.dimensions, 'rotation')) ? '0' : '');
      face.corners.value = item?.corners ?? '';
      face.span.checked = item?.spansLayers ?? false;
      face.visibility();
    }
    preview();
    loaded = !!data;
    dirty = false;
  }
  function replace() {
    return (
      !dirty ||
      window.confirm('Replace the current comparison measurements? The cut stays unchanged.')
    );
  }
  async function loadFile(input: File) {
    if (input.size > pocketRecordLimit) throw Error('Pocket check exceeds 16 KiB.');
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(await input.arrayBuffer());
    } catch {
      throw Error('Choose a UTF-8 pocket check JSON file.');
    }
  }
  function execute(task: 'save' | 'restore' | 'download' | 'forget' | File) {
    const { geometry, id } = current();
    const slot = 'arcade-builders:pocket-check:v1:' + operation + ':' + unit + ':' + id;
    const rev = version;
    const unchanged = () => !signal.aborted && dialog?.open && rev === version;
    busy = true;
    updateButtons();
    status.textContent = '';
    void (async () => {
      if (task === 'forget') {
        if (localStorage.getItem(slot) === null)
          throw Error('No check saved here for this ID and unit.');
        if (
          !window.confirm(
            'Delete the device check for this ID and unit? This also removes an earlier revision in this slot.',
          )
        )
          return;
        localStorage.removeItem(slot);
        status.textContent = 'Device check deleted. Current comparison unchanged.';
        return;
      }
      if (!geometry) throw Error('Complete the pocket geometry first.');
      const target = await pocketTarget(geometry, operation, id);
      if (!unchanged()) return;
      if (task === 'save' || task === 'download') {
        const data = checkedRecord(
          target,
          unit,
          collect(cutter, tools),
          face
            ? {
                shape: face.kind.value,
                dimensions: collect(face, contactFields(face.kind.value)),
                corners: face.kind.value === 'custom' ? face.corners.value : '',
                spansLayers: face.span.checked,
                spacer: collect(face.support.spacer, spacerKeys),
              }
            : null,
        );
        const json = JSON.stringify(data, null, 2);
        if (task === 'download') {
          download(
            json,
            'application/json',
            'pocket-check-' + target.geometrySha256.slice(0, 10) + '-' + unit + '.json',
          );
          status.textContent = 'Check download requested. Save your design separately.';
          return;
        }
        if (
          localStorage.getItem(slot) !== null &&
          !window.confirm(
            'Replace the device check for this ID and unit? Other designs can use the same ID.',
          )
        )
          return;
        localStorage.setItem(slot, json);
        status.textContent = 'Saved this check on this device. Save your design separately.';
        dirty = false;
        loaded = true;
        return;
      }
      const source = task === 'restore' ? localStorage.getItem(slot) : await loadFile(task);
      if (!unchanged()) return;
      if (source === null) throw Error('No check saved here for this ID and unit.');
      const data = readPocketRecord(source, target, unit);
      if (!replace()) return;
      fill(data);
      status.textContent =
        'Loaded matching check. Review the measurements and verify actual contact.';
    })()
      .catch((err: unknown) => {
        if (unchanged())
          status.textContent =
            err instanceof DOMException
              ? 'Device storage unavailable. Use a JSON file instead.'
              : errorMessage(err);
      })
      .finally(() => {
        busy = false;
        updateButtons();
      });
  }
  const device = [
    action('save', 'Save on device', () => execute('save')),
    action('restore', 'Restore check', () => execute('restore')),
    action('forget', 'Forget check', () => execute('forget')),
  ];
  function updateButtons() {
    // A new panel pocket receives a temporary ID until Apply. Abandoning
    // that draft would leave an unreachable browser record.
    const draft = current().applied === false;
    for (const b of buttons) b.disabled = busy || (draft && device.includes(b));
    note.textContent = draft
      ? 'Apply the new pocket and reopen it before saving on this device. To keep these measurements, download the check JSON now and apply the pocket before leaving.'
      : 'Keep the check separately from your design. Reopen it with the same pocket, geometry and units. Apply the pocket and save your design to keep the cut.';
  }
  action('download', 'Download check JSON', () => execute('download'));
  action('open', 'Open check JSON', () => file.click());
  file.onchange = () => {
    const selected = file.files?.[0];
    file.value = '';
    if (selected) execute(selected);
  };
  action('clear', 'Clear inputs', () => {
    if (!replace()) return;
    fill();
    status.textContent =
      'Cleared comparison inputs. Saved checks and pocket geometry are unchanged.';
  });
  updateButtons();
}
