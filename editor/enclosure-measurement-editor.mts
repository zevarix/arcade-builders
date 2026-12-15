import type { EnclosureDocument } from './enclosure-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { previewMeasurementChange, validateMeasuredEnclosure } from './enclosure-measurements.mjs';
import { analyzeLayerStack } from './enclosure-layers.mjs';
import type { LayerPlan, MeasuredLayer } from './enclosure-layers.mjs';

export { measuredDraftStore } from './enclosure-measurement-storage.mjs';
export {
  previewEnclosureUpgrade,
  serializeMeasuredEnclosure,
  validateMeasuredEnclosure,
} from './enclosure-measurements.mjs';

export async function reviewChange(current: MeasuredEnclosure, proposed: EnclosureDocument) {
  const { after, reset } = await previewMeasurementChange(current, proposed);
  if (
    reset.length &&
    !confirm(
      'Changing the panel, case, placement, support or access changes the measurement reference. Reset ' +
        reset.join(', ') +
        ' to unknown in this preview? You can undo before closing.',
    )
  )
    return null;
  return after;
}

const roles = [
  ['clear-cover', 'Clear cover'],
  ['artwork', 'Artwork'],
  ['finish-adhesive', 'Finish or adhesive'],
  ['metal', 'Metal'],
  ['structural-wood', 'Wood'],
  ['other', 'Other'],
] as const;
type Side = 'above' | 'below';

export function createLayerEditor(unit: 'mm' | 'in', changed: () => void) {
  const scale = unit === 'mm' ? 25.4 : 1;
  function format(value: number | null) {
    return value === null ? 'Unknown' : String(Number((value * scale).toFixed(8))) + ' ' + unit;
  }
  const root = document.createElement('fieldset');
  root.className = 'enclosure-fields enclosure-stack';
  const title = document.createElement('legend');
  title.textContent = 'Panel layers';
  const total = document.createElement('strong');
  total.id = 'enclosure-stack-total';
  const note = document.createElement('p');
  note.className = 'group-hint';
  const list = document.createElement('div');
  const actions = document.createElement('div');
  actions.className = 'actions';
  const explanation = document.createElement('p');
  explanation.className = 'group-hint';
  const evidence = document.createElement('p');
  evidence.className = 'group-hint';
  root.append(title, total, note, list, explanation, actions, evidence);
  let entries: { side: Side; row: HTMLElement; read: () => MeasuredLayer }[] = [];
  let editable = false;
  let rowNumber = 0;
  function action(parent: HTMLElement, id: string, label: string, click: () => void) {
    const button = document.createElement('button');
    button.id = 'enclosure-' + id;
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', click);
    parent.append(button);
    return button;
  }
  function updateButtons() {
    addAbove.disabled = addBelow.disabled = entries.length >= 16;
  }
  function markEdited() {
    total.textContent = 'Preview changes to update the total';
    note.textContent = '';
    changed();
  }
  function append(side: Side, original?: MeasuredLayer) {
    const row = document.createElement('div');
    row.className = 'enclosure-layer fields';
    const id = original?.id ?? crypto.randomUUID();
    const index = ++rowNumber;
    const material = document.createElement('label');
    material.className = 'wide';
    const role = document.createElement('select');
    role.id = 'enclosure-layer-role-' + index;
    role.add(new Option('Choose material', ''));
    for (const [value, label] of roles) role.add(new Option(label, value));
    role.value = original?.role ?? '';
    material.append(side === 'above' ? 'Above slab' : 'Below slab', role);
    const size = document.createElement('label');
    const input = document.createElement('input');
    input.id = 'enclosure-layer-thickness-' + index;
    input.type = 'number';
    input.inputMode = 'decimal';
    input.step = 'any';
    input.placeholder = 'Unknown';
    const initial =
      original?.thickness == null ? '' : String(Number((original.thickness * scale).toFixed(8)));
    input.value = initial;
    size.append('Thickness (' + unit + ')', input);
    row.append(material, size);
    if (original && original.label !== roles.find(([value]) => value === original.role)?.[1]) {
      const name = document.createElement('span');
      name.className = 'wide';
      name.textContent = original.label;
      row.prepend(name);
      role.addEventListener('change', () => {
        name.hidden = original.role !== role.value;
      });
    }
    const remove = action(row, 'remove-layer-' + index, 'Remove', () => {
      entries = entries.filter((entry) => entry.row !== row);
      row.remove();
      updateButtons();
      markEdited();
      (side === 'above' ? addAbove : addBelow).focus();
    });
    remove.setAttribute('aria-label', 'Remove layer ' + index + ' ' + side + ' slab');
    list.append(row);
    entries.push({
      side,
      row,
      read() {
        const selected = roles.find(([value]) => value === role.value);
        if (!selected) throw Error('Choose a material for each added layer.');
        if (input.validity.badInput)
          throw Error('Enter a thickness or leave it blank for unknown.');
        const thickness =
          original && input.value === initial
            ? original.thickness
            : input.value === ''
              ? null
              : input.valueAsNumber / scale;
        if (
          thickness !== null &&
          (!Number.isFinite(thickness) || thickness < 0.0001 || thickness > 4)
        )
          throw Error(
            'Layer thickness must be between ' + format(0.0001) + ' and ' + format(4) + '.',
          );
        return {
          id,
          role: selected[0],
          label: original?.role === selected[0] ? original.label : selected[1],
          thickness,
          coverage: { kind: 'full' },
        };
      },
    });
    updateButtons();
    if (!original) {
      markEdited();
      role.focus();
    }
  }
  const addAbove = action(actions, 'add-above', 'Add above', () => append('above'));
  const addBelow = action(actions, 'add-below', 'Add below', () => append('below'));
  list.addEventListener('input', markEdited);
  list.addEventListener('change', markEdited);
  return {
    root,
    render(doc: MeasuredEnclosure, base: EnclosureDocument) {
      const { layers, installation, service } = doc.measurements;
      entries = [];
      rowNumber = 0;
      list.replaceChildren();
      const stack = layers ? analyzeLayerStack(base, layers).fullStack : null;
      total.textContent = 'Total thickness · ' + format(stack?.thickness ?? null);
      note.textContent =
        'Panel reference · ' +
        format(doc.source.design.panel.thickness) +
        (layers && layers.slabMaterial !== 'unknown' ? ' · ' + layers.slabMaterial : '') +
        '. ' +
        (stack?.message ?? 'No stack recorded.');
      editable =
        !installation &&
        !service &&
        (!layers ||
          (layers.slabInterpretation === 'structural-slab' &&
            layers.construction === 'parallel-contiguous' &&
            layers.clamps.length === 0 &&
            [...layers.above, ...layers.below].every((layer) => layer.coverage.kind === 'full')));
      actions.hidden = !editable;
      explanation.textContent = editable
        ? 'Add layers only if the panel thickness is the bare slab. Enter full, parallel layers from the slab outward on each side, with no gaps. A blank thickness keeps the total unknown.'
        : 'Read-only stack. This plan includes other measurements or unsupported coverage. Its records are preserved.';
      evidence.textContent =
        'Installation · ' +
        (installation ? 'Recorded' : 'Unknown') +
        '  /  Service · ' +
        (service ? 'Recorded' : 'Unknown') +
        '. The outlines show the original slab only.';
      for (const side of ['above', 'below'] as const) {
        for (const layer of layers?.[side] ?? []) {
          if (editable) append(side, layer);
          else {
            const p = document.createElement('p');
            p.className = 'group-hint';
            p.textContent =
              layer.label +
              ' · ' +
              side +
              ' · ' +
              format(layer.thickness) +
              ' · ' +
              layer.coverage.kind +
              ' coverage';
            list.append(p);
          }
        }
      }
      updateButtons();
    },
    preview(doc: MeasuredEnclosure) {
      if (!editable) throw Error('This layer plan is read-only.');
      const plan: LayerPlan = {
        sourceSha256: doc.source.sha256,
        slabInterpretation: 'structural-slab',
        construction: 'parallel-contiguous',
        slabMaterial: doc.measurements.layers?.slabMaterial ?? 'unknown',
        above: [],
        below: [],
        clamps: [],
      };
      for (const { side, read } of entries) plan[side].push(read());
      return validateMeasuredEnclosure({
        ...doc,
        measurements: {
          ...doc.measurements,
          layers: entries.length || plan.slabMaterial !== 'unknown' ? plan : null,
        },
      });
    },
  };
}
