import type { Cabinet } from './cabinet-model.mjs';
import { counter, formReview, footprint, setupEnvelope } from './form-geometry.mjs';
import { stationScene, stationSolids } from './station-geometry.mjs';
import { bounds } from './enclosure-installed.mjs';
import { installationGeometry, pedals } from './series-geometry.mjs';
import { inputChecks } from './series-inputs.mjs';
import { tableChecks } from './series-tables.mjs';
import { measurements, paragraph, section, table, type Unit } from './plan-document.mjs';
import { installationFields, type Installation } from './series-model.mjs';

export function settings(i: Installation) {
  return Object.entries(installationFields[i.kind]).map(([key, label]) => {
    const entry: unknown = Reflect.get(i, key);
    if (typeof entry !== 'number') throw Error('Missing ' + label);
    return { key, label, value: entry, count: key === 'fasteners' };
  });
}

export function familyChecks(c: Cabinet, unit: Unit = 'in') {
  const notes = [...tableChecks(c, unit), ...inputChecks(c, unit)];
  const { length: m } = measurements(unit),
    i = c.installation;
  const { width, base, height } = c.shell;
  if (!i) {
    if (
      !notes.length &&
      c.players?.stations.some((s) => s.posture === 'seated') &&
      c.accessories?.some((a) => a.face === 'front' && a.kind === 'panel')
    )
      notes.push(
        'Compare both seated approaches under Players. Check the front and rear service panels in Parts before changing the ledge.',
      );
    return notes;
  }
  const geo = installationGeometry(c);
  if (geo.incomplete)
    notes.push('Complete the shell and support dimensions before comparing installation sizes.');
  if (i.kind === 'wall') {
    const room = formReview(c, unit).requiredRear;
    notes.push(
      'Four mount centers · From left ' +
        m(width === null ? null : (width - i.spacing) / 2) +
        ' and ' +
        m(width === null ? null : (width + i.spacing) / 2) +
        ' · Above base ' +
        m(i.lower) +
        ' and ' +
        m(i.upper) +
        '.',
    );
    if (
      (width !== null && i.spacing >= width) ||
      (height !== null && i.upper >= height) ||
      !i.lower
    )
      notes.push('Mount centers must lie inside the back panel.');
    notes.push('Rear allowance for plugs, ventilation and access · ' + m(room) + '.');
    if (i.standoff < room) notes.push('Wall gap is short by ' + m(room - i.standoff) + '.');
    if (c.form?.backClearance !== i.standoff)
      notes.push('Reconcile wall gap with Support and clearance.');
    notes.push(
      'Use front access. Record support and restraint evidence in Review for the actual wall, brackets and anchors. Mount locations do not establish capacity.',
    );
  }
  if (i.kind === 'pedestal') {
    const upper = { ...c };
    delete upper.installation;
    const support = counter(c);
    const bottom = geo.parts[0];
    notes.push(
      'Assembled minimum · ' + footprint(setupEnvelope(c).playing, unit) + '.',
      'Detached upper minimum · ' +
        footprint(setupEnvelope(upper).playing, unit) +
        ' · Separate pedestal · ' +
        footprint(bottom ? bounds(bottom.points) : null, unit) +
        '.',
    );
    const [left, right, plug] = geo.marks;
    if (left && right && plug && base !== null && width !== null) {
      notes.push(
        'Match both faces · Pins ' +
          m(left.x) +
          ' and ' +
          m(right.x) +
          ' from left. Connector ' +
          m(plug.x) +
          ' from left. All centers ' +
          m(i.offset) +
          ' from shell rear.',
      );
      const b = support.length ? bounds(support) : null;
      if (
        geo.marks.some(
          (p) =>
            p.x <= 0 ||
            p.x >= width ||
            p.y <= 0 ||
            p.y >= base ||
            (b && (p.x <= b.min.x || p.x >= b.max.x || p.y <= b.min.y || p.y >= b.max.y)),
        )
      )
        notes.push('Pin or connector center lies outside the shared bearing area.');
      if ([left, right].some((p) => Math.abs(p.x - plug.x) < 1e-6))
        notes.push('Connector and pin centers coincide.');
    }
    notes.push(
      'Verify actual hardware footprints, fastener locations and cable slack. Support both units. Disconnect power, open the rear cover and unplug the signal lead. Release the ' +
        i.fasteners +
        ' fasteners before lifting the top clear of both pins with help. Realign, secure, reconnect and check stability in each setup.',
    );
  }
  if (i.kind === 'driver') {
    const seat = geo.parts[0];
    const list = pedals(c);
    if (list.length < 2) notes.push('Add and measure both pedals on the floor in Parts.');
    for (const p of list) {
      if (!seat || !p.box) {
        notes.push(p.label + ' · Complete floor measurements.');
        continue;
      }
      const b = bounds(seat.points),
        gap = b.min.y - p.box.max.y;
      notes.push(
        p.label +
          ' · From seat front to near and far edges · ' +
          m(gap) +
          ' to ' +
          m(b.min.y - p.box.min.y) +
          '.',
      );
      if (gap < 0 && b.max.y > p.box.min.y && b.max.x > p.box.min.x && b.min.x < p.box.max.x)
        notes.push(p.label + ' overlaps the seat.');
    }
    const wheel = c.players?.stations.flatMap((p) => p.controls).find((q) => q.kind === 'wheel');
    const solids = stationSolids(c);
    for (const part of geo.parts) {
      const a = bounds(part.points);
      for (const item of solids) {
        if (!item.points.length) continue;
        const b = bounds(item.points);
        if (
          (['x', 'y', 'z'] as const).every(
            (axis) => a.min[axis] < b.max[axis] && a.max[axis] > b.min[axis],
          )
        )
          notes.push(
            part.name + ' may overlap ' + item.label + '. Check the full travel and hardware.',
          );
      }
    }
    if (seat) {
      const b = bounds(seat.points);
      for (const { p, shoulder } of stationScene(c)?.people ?? []) {
        if (
          p.posture === 'seated' &&
          shoulder &&
          (shoulder.y < b.min.y ||
            shoulder.y > b.max.y ||
            shoulder.x < b.min.x ||
            shoulder.x > b.max.x)
        )
          notes.push(
            'Shoulder position falls outside the seat footprint. Update the seated approach in Players.',
          );
      }
    }
    const solid = solids.find((s) => s.id === wheel?.id);
    if (solid && !solid.unknown && seat) {
      const b = bounds(solid.points),
        s = bounds(seat.points);
      notes.push(
        'Wheel housing to seat front · ' +
          m(s.min.y - b.max.y) +
          ' horizontally · Lower edge ' +
          m(b.min.z - s.max.z) +
          ' above cushion.',
      );
    } else notes.push('Measure the wheel housing and rim in Players.');
    notes.push(
      'Set seated eye, shoulder and knee measurements in Players. Trial the full pedal stroke, steering sweep and cable path with the driver. Distances alone cannot verify reach.',
    );
  }
  if (i.kind === 'roller')
    notes.push('Open Players to compare each plate and hand path against neighboring controls.');
  return notes;
}

export function seriesPlan(c: Cabinet, unit: Unit) {
  const notes = familyChecks(c, unit);
  if (!notes.length) return '';
  const m = measurements(unit).length;
  return (
    section('Family details') +
    table(
      'Installation',
      ['Setting', 'Value'],
      c.installation
        ? settings(c.installation).map((r) => [r.label, r.count ? String(r.value) : m(r.value)])
        : [],
    ) +
    notes.map(paragraph).join('')
  );
}
