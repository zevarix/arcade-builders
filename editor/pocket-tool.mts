import { outlineCore, outlineDistance } from '../model.mjs';
import type { MeasurementUnits, Panel, PanelPocket } from '../model.mjs';

type Pocket = Pick<PanelPocket, 'width' | 'height' | 'x' | 'y' | 'depth' | 'radius'>;
interface Cutter {
  diameter: number | null;
  reach: number | null;
  tip: number | null;
}

// A rounded zero must not hide a positive gap, overhang or shortfall.
export function benchMeasure(shown: (inches: number) => string, unit: MeasurementUnits) {
  return (inches: number) => {
    const value = shown(inches);
    return (inches > 0 && value === '0' ? '<0.0001' : value) + ' ' + unit;
  };
}

// A rounded pocket is the convex hull of equal discs at the four core corners.
// The least inset of those discs also covers the straight sides between them.
export function compareCutter(
  panel: Panel,
  pocket: Pocket,
  tool: Cutter,
  conflict: boolean,
  measure: (inches: number) => string,
): { text: string; warning: boolean } {
  const { diameter, reach, tip } = tool;
  for (const length of [diameter, reach, tip])
    if (
      length !== null &&
      (!Number.isFinite(length) || length < 0 || length > Number.MAX_SAFE_INTEGER)
    )
      throw Error('Check each cutter measurement.');
  if (diameter === 0 || reach === 0)
    throw Error('Enter positive cutter diameter and usable reach or leave them blank.');
  const edge = {
    x: panel.width / 2,
    y: panel.depth / 2,
    width: panel.width,
    height: panel.depth,
    radius: panel.radius,
  };
  const gap = Math.min(
    ...outlineCore(pocket).map((p) => -outlineDistance(edge, p) - pocket.radius),
  );
  const epsilon = 1e-7;
  const edgeNote =
    gap <= epsilon ? 'No clear panel edge gap.' : 'Panel edge gap ' + measure(gap) + '.';
  if (diameter === null && reach === null && tip === null)
    return { text: edgeNote, warning: gap <= epsilon };
  const notes = [edgeNote];
  if (gap <= epsilon || conflict) {
    notes.push('Cutter comparison withheld. Resolve the pocket conflict first.');
    return { text: notes.join(' '), warning: true };
  }
  const short = Math.min(pocket.width, pocket.height);
  const round = pocket.width === pocket.height && pocket.radius === short / 2;
  let warning = false;
  if (diameter === null) notes.push('Cutter diameter unknown.');
  else if (diameter > short + epsilon) {
    notes.push(round ? 'Cutter exceeds the pocket diameter.' : 'Cutter exceeds the short side.');
    warning = true;
  } else if (pocket.radius === 0) {
    notes.push('A round cutter cannot form a square corner.');
    warning = true;
  } else {
    const delta = pocket.radius - diameter / 2;
    if (delta < -epsilon) {
      notes.push('Cutter radius exceeds the inside corner radius by ' + measure(-delta) + '.');
      warning = true;
    } else if (delta <= epsilon)
      notes.push(
        round
          ? 'Cutter matches the pocket diameter.'
          : 'Cutter radius matches the inside corner radius.',
      );
    else notes.push((round ? 'Pocket' : 'Corner') + ' radius difference ' + measure(delta) + '.');
  }
  if (reach === null) notes.push('Usable reach unknown.');
  else {
    const spare = reach - pocket.depth;
    if (spare < -epsilon) notes.push('Usable reach is short by ' + measure(-spare) + '.');
    else if (spare <= epsilon) notes.push('At the depth limit with no spare reach.');
    else notes.push('Spare reach ' + measure(spare) + '.');
    if (spare <= epsilon) warning = true;
  }
  if (tip === null) notes.push('Tip projection unknown.');
  else {
    const remaining = panel.thickness - pocket.depth - tip;
    if (remaining <= epsilon) {
      notes.push('At the planned depth the tip reaches or passes the opposite face.');
      warning = true;
    } else notes.push('Tip to opposite face at planned depth ' + measure(remaining) + '.');
  }
  notes.push('Geometry only. Verify the setup, pilot support and actual access.');
  return { text: notes.join(' '), warning };
}

export function cutterFields(unit: MeasurementUnits, preview: () => void, signal: AbortSignal) {
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  const field = (name: string) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    input.inputMode = 'decimal';
    input.addEventListener('input', preview, { signal });
    label.append(name + ' (' + unit + ')', input);
    fields.append(label);
    return input;
  };
  const diameter = field('Cutter diameter'),
    reach = field('Usable reach'),
    tip = field('Tip projection');
  const help = document.createElement('p');
  help.className = 'group-hint wide';
  help.textContent =
    'Compare a straight round cutter. Measure usable reach to the flat cutting face, limited by cutting length and holder clearance. Enter any projection beyond that face, 0 for flat, or leave unknowns blank.';
  fields.append(help);
  const read = (input: HTMLInputElement) =>
    input.validity.badInput || input.value
      ? input.valueAsNumber / (unit === 'mm' ? 25.4 : 1)
      : null;
  return {
    fields,
    inputs: { diameter, reach, tip },
    read: (): Cutter => ({ diameter: read(diameter), reach: read(reach), tip: read(tip) }),
    reset() {
      for (const input of [diameter, reach, tip]) input.value = '';
    },
  };
}
