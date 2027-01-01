import { inspectPanel } from './construction-geometry.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { stockSchedule, type Blank } from './construction-stock.mjs';
import { finishCuts, newCorners, readCorners, type Corner } from './ready-cuts.mjs';
import { directions, types } from './construction-model.mjs';
import { list, record } from './enclosure-input.mjs';
import { names, side } from './surface-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { cabinetSpans } from './shell-spans.mjs';
import {
  fastenerReview,
  fastenerSources,
  featuresByOperation,
  newFastener,
  type Fastener,
} from './ready-fasteners.mjs';

interface Pair {
  operation: number;
  target: number | null;
  gap: number | null;
}

export interface JointData {
  pairs: Pair[];
  screws: Fastener[];
  ends?: Corner[];
}

export function newJoints(c: Cabinet): JointData {
  return {
    pairs: (c.construction?.operations ?? []).flatMap((op, operation) =>
      side(op.panel) && ['dado', 'groove', 'rabbet'].includes(op.kind)
        ? [{ operation, target: null, gap: null }]
        : [],
    ),
    screws: fastenerSources(c).map(newFastener),
  };
}
function bad(): never {
  throw Error('Open matching joint and fastener records with bounded measurements.');
}
// The first front span has a measured stock field. Additional spans of
// the same face have no independent thickness in the cabinet schedule.
function frontReturn(c: Cabinet, index: number) {
  return index >= 4 && index < 4 + (c.shell.returns?.length ?? 0);
}
function dimension(value: unknown, zero = false) {
  if (value === null) return null;
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= (zero ? 0 : 0.00001) &&
    value <= 1000
    ? value
    : bad();
}
export function readJoints(raw: unknown, c: Cabinet, effective?: Blank[]): JointData {
  const hasEnds = !!raw && typeof raw === 'object' && Object.hasOwn(raw, 'ends');
  const input = record(raw, hasEnds ? ['pairs', 'screws', 'ends'] : ['pairs', 'screws']);
  const expected = newJoints(c);
  const pairs = list(input['pairs'], expected.pairs.length);
  const screws = list(input['screws'], expected.screws.length);
  const rows = effective ?? stockSchedule(c);
  const count = rows.filter((r) => !r.separate).length;
  if (hasEnds) expected.ends = readCorners(input['ends'], rows);
  if (pairs.length !== expected.pairs.length || screws.length !== expected.screws.length) bad();
  for (const [i, pair] of expected.pairs.entries()) {
    const data = record(pairs[i], Object.keys(pair));
    if (data['operation'] !== pair.operation) bad();
    const target = data['target'];
    if (
      target !== null &&
      !(
        typeof target === 'number' &&
        Number.isInteger(target) &&
        (target === -1 ||
          (target >= 2 &&
            target < count &&
            (!!effective || !frontReturn(c, target) || rows[target]?.thickness !== null)))
      )
    )
      bad();
    pair.target = target;
    pair.gap = dimension(data['gap'], true);
    if ((target === null || target === -1) && pair.gap !== null) bad();
  }
  for (const [i, screw] of expected.screws.entries()) {
    const rawScrew = screws[i];
    const proof = !!rawScrew && typeof rawScrew === 'object' && Object.hasOwn(rawScrew, 'proof');
    const data = record(rawScrew, proof ? [...Object.keys(screw), 'proof'] : Object.keys(screw));
    if (proof) {
      const value = data['proof'];
      if (
        screw.code.startsWith('Pilot ') ||
        typeof value !== 'string' ||
        !value.trim() ||
        value.length > 200 ||
        /[\p{Cc}\ud800-\udfff]/u.test(value)
      )
        bad();
      screw.proof = value;
    }
    if (data['code'] !== screw.code) bad();
    for (const key of ['length', 'entry', 'stock', 'pilot', 'diameter'] as const)
      screw[key] = dimension(data[key], key === 'entry');
  }
  return expected;
}

const epsilon = 1e-7;
function joinery(c: Cabinet, data: JointData, unit: Unit, effective?: Blank[]) {
  const m = measurements(unit).length;
  const rows = (effective ?? stockSchedule(c)).map((r) => ({ ...r }));
  const { profile } = inspectShell(c.shell);
  const spans = cabinetSpans(c);
  const holds: string[] = [],
    notes: string[] = [];
  const blocked = new Set<number>();
  const marks = data.pairs.length ? featuresByOperation(c) : [];
  const ops = c.construction?.operations ?? [];
  const captions = data.pairs.map(({ operation, target, gap }) => {
    const op = ops[operation];
    if (!op) bad();
    const name =
      'J' + (operation + 1) + ' · ' + names[op.panel] + ' · ' + types[op.kind] + ' · ' + op.label;
    const cut = marks[operation]?.feature?.marks[0];
    const origin = cut ? ' · X/Y ' + m(cut.x) + ' / ' + m(cut.y) : '';
    const dimension =
      directions[op.direction] +
      origin +
      ' · Width ' +
      m(op.width) +
      ' · length ' +
      m(op.length) +
      ' · depth ' +
      m(op.depth);
    const row = target === null ? undefined : rows[target];
    const achieved = gap === null ? null : op.depth - gap;
    const detail =
      dimension +
      (row
        ? ' · ' + row.label + ' · end clearance ' + m(gap) + ' · engagement ' + m(achieved)
        : target === -1
          ? ' · Separate part, no width change'
          : ' · Unassigned');
    notes.push(name + ' · ' + detail);
    return { name, detail };
  });
  for (const [i, { operation, target }] of data.pairs.entries()) {
    const caption = captions[i];
    if (!caption) bad();
    if (target === null)
      holds.push(caption.name + ' · Choose the mating blank or mark a separate part.');
    if (target === null || target === -1) {
      const entry = marks[operation];
      for (const problem of [...(entry?.check.issues ?? []), ...(entry?.feature?.issues ?? [])])
        holds.push(caption.name + ' · ' + problem);
    }
  }
  for (const [index, row] of rows.entries()) {
    const at = data.pairs.filter((p) => p.target === index);
    if (!at.length) continue;
    const problems = new Set<string>();
    if (row.disposition && row.disposition !== 'make')
      problems.add('Confirm this piece is made from sheet stock before adding engagement.');
    if (row.outline)
      problems.add('Custom outline. Check the actual mating edges before adding joint engagement.');
    const seen = new Set<string>();
    let added = 0;
    let start: { x: number; y: number; vertical: boolean; length: number } | undefined;
    if (row.width === null || row.span === null) problems.add('Complete the shell measurements.');
    if (row.thickness === null)
      problems.add(
        frontReturn(c, index)
          ? 'Front returns need independent stock measurements. Check them separately.'
          : 'Enter measured mating stock in Joinery & cuts.',
      );
    for (const { operation, gap } of at) {
      const op = ops[operation],
        entry = marks[operation],
        mark = entry?.feature?.marks[0];
      if (!op || !entry?.feature || !mark) bad();
      const name = 'J' + (operation + 1) + ' · ' + names[op.panel] + ' · ';
      if (seen.has(op.panel)) problems.add(name + 'Only one recess can extend this end.');
      seen.add(op.panel);
      for (const problem of entry.check.issues) problems.add(name + problem);
      for (const [i, problem] of entry.feature.issues.entries()) {
        if (entry.feature.memberEdges?.includes(i))
          holds.push(
            row.label + ' · ' + name + problem + ' Verify contact at the member edge on a dry fit.',
          );
        else problems.add(name + problem);
      }
      if (row.thickness !== null && row.thickness > op.width + epsilon)
        problems.add(name + 'Mating stock is thicker than the recess width.');
      else if (row.thickness !== null)
        notes.push(
          name +
            'Width clearance ' +
            m(Math.max(0, op.width - row.thickness)) +
            '. Check fit on scrap.',
        );
      if (gap === null)
        problems.add(name + 'Measure end clearance. Enter zero only for full engagement.');
      else if (gap >= op.depth - epsilon) problems.add(name + 'Clearance leaves no engagement.');
      else added += op.depth - gap;
      const vertical = ['along', 'left', 'right'].includes(op.direction);
      // Side coordinates increase from the rear toward the player and from the floor up.
      // A sloped face does not have a matching axis-aligned side operation.
      const seg = spans?.[index - 2];
      const a = seg?.start ?? profile[index - 2],
        b = seg?.end ?? profile[(index - 1) % profile.length];
      if (a && b) {
        const along = vertical ? b.z - a.z : b.y - a.y;
        if (Math.abs(vertical ? b.y - a.y : b.z - a.z) > epsilon)
          problems.add(name + 'Recess direction does not follow the panel edge.');
        else if (row.thickness !== null) {
          const lo = Math.min(vertical ? a.z : a.y, vertical ? b.z : b.y);
          const begin = vertical ? mark.y : mark.x;
          const offset = vertical ? mark.x : mark.y;
          const outer = vertical ? a.y : a.z;
          const inward = (vertical ? -1 : 1) * Math.sign(along);
          const inner = outer + inward * row.thickness;
          if (
            Math.min(outer, inner) < offset - epsilon ||
            Math.max(outer, inner) > offset + op.width + epsilon
          )
            holds.push(
              row.label +
                ' · ' +
                name +
                'Check inset. The nominal panel edge is offset from the recess.',
            );
          if (begin > lo + Math.abs(along) - epsilon || begin + op.length < lo + epsilon)
            problems.add(name + 'Recess misses the panel span.');
        }
      }
      if (
        start &&
        (start.vertical !== vertical ||
          Math.abs(start.x - mark.x) > epsilon ||
          Math.abs(start.y - mark.y) > epsilon ||
          Math.abs(start.length - op.length) > epsilon)
      )
        problems.add('Opposite recesses have different starts, directions or lengths.');
      start = { x: mark.x, y: mark.y, vertical, length: op.length };
      if (row.span !== null && op.length + epsilon < row.span)
        holds.push(
          row.label +
            ' · ' +
            name +
            'Stopped recess shorter than panel. Mark the shoulder and check the end shape separately.',
        );
    }
    if (problems.size || row.width === null) {
      blocked.add(index);
      for (const problem of problems) holds.push(row.label + ' · ' + problem);
    } else {
      const inside = row.width;
      row.width = inside + added;
      notes.push(
        row.label +
          ' · Inside ' +
          m(inside) +
          ' + engagement ' +
          m(added) +
          ' = blank width ' +
          m(row.width) +
          '.',
      );
    }
  }
  const cuts = finishCuts(c, rows, data.ends, unit);
  if (effective || data.ends) {
    holds.push(...cuts.holds);
    notes.push(...cuts.notes);
    for (const index of cuts.blocked) blocked.add(index);
  }
  return { rows: cuts.rows, holds, notes, blocked: [...blocked], captions, cuts };
}
export function jointReview(c: Cabinet, data: JointData, unit: Unit = 'in', effective?: Blank[]) {
  const { rows, holds, notes, blocked, cuts } = joinery(c, data, unit, effective);
  const fasteners = fastenerReview(c, data.screws, unit);
  for (const f of fasteners) {
    notes.push(f.label + ' · ' + f.details);
    if (f.issues.length) holds.push(f.label + ' · ' + f.issues.join(' '));
  }
  return { rows, holds, notes, blocked, cuts, fasteners };
}

export function jointEditor(
  c: Cabinet,
  unit: Unit,
  data: JointData,
  change: () => void,
  renderFastener: (element: HTMLElement, result: ReturnType<typeof fastenerReview>[number]) => void,
  showMeasures: (element: HTMLElement, value: string) => void,
  effective?: Blank[],
): HTMLElement {
  const root = document.createElement('div');
  const scale = unit === 'mm' ? 25.4 : 1;
  const m = measurements(unit).length;
  function line(parent: HTMLElement, value: string, title = false) {
    const el = document.createElement(title ? 'h2' : 'p');
    showMeasures(el, value);
    parent.append(el);
    return el;
  }
  function label(parent: HTMLElement, title: string, field: HTMLSelectElement | HTMLInputElement) {
    const box = document.createElement('label');
    box.className = 'wr-field';
    box.textContent = title;
    field.style.cssText = 'width:100%;min-width:0';
    box.style.minWidth = '0';
    box.append(field);
    parent.append(box);
  }
  function picker(parent: HTMLElement, id: string, title: string) {
    const select = document.createElement('select');
    select.id = 'ready-' + id;
    label(parent, title, select);
    return select;
  }
  function amount(
    parent: HTMLElement,
    id: string,
    title: string,
    zero: boolean,
    write: (n: number | null) => void,
  ) {
    const input = document.createElement('input');
    input.type = 'number';
    input.inputMode = 'decimal';
    input.step = 'any';
    input.min = String(zero ? 0 : 0.00001 * scale);
    input.max = String(1000 * scale);
    input.id = 'ready-' + id;
    input.placeholder = 'Unknown';
    label(parent, title + ' (' + unit + ')', input);
    input.oninput = () => {
      const valid = input.validity.valid;
      input.setAttribute('aria-invalid', String(!valid));
      write(valid && input.value !== '' ? input.valueAsNumber / scale : null);
      change();
    };
    return input;
  }
  function show(input: HTMLInputElement, n: number | null) {
    input.value = n === null ? '' : String(Number((n * scale).toPrecision(12)));
    input.removeAttribute('aria-invalid');
  }
  const grid = () => {
    const group = document.createElement('div');
    group.className = 'wr-fields';
    root.append(group);
    return group;
  };
  root.style.overflowWrap = 'anywhere';
  line(root, 'Pair side recesses', true);
  if (!data.pairs.length)
    line(
      root,
      'No side recesses. Add a dado, groove or rabbet to the left or right side in Joinery & cuts. Measure the mating panel stock there.',
    );
  else {
    line(
      root,
      'Choose the panel that actually enters each recess. Enter the gap at the bottom of that recess. Zero uses the full depth. Check placement, orientation and shoulders against the parts.',
    );
    const result = document.createElement('div');
    result.className = 'wr-callout';
    result.id = 'ready-joint-result';
    result.setAttribute('aria-live', 'polite');
    const rows = effective ?? stockSchedule(c);
    if (!effective && c.shell.returns?.length)
      line(
        root,
        'Front returns lack independent stock measurements. Check their joints separately and hold those blanks in Stock.',
      );
    const refresh = () => {
      const report = joinery(c, data, unit, effective);
      result.replaceChildren();
      for (const hold of report.holds.filter((x) => !report.cuts.holds.includes(x)))
        line(result, 'Review · ' + hold);
      for (const note of report.notes.filter((x) => !report.cuts.notes.includes(x)))
        line(result, note);
    };
    for (const [i, pair] of data.pairs.entries()) {
      const op = c.construction?.operations[pair.operation];
      if (!op) continue;
      const key = 'joint-' + (i + 1);
      line(
        root,
        'J' +
          (pair.operation + 1) +
          ' · ' +
          names[op.panel] +
          ' · ' +
          op.label +
          ' · ' +
          types[op.kind] +
          ' · Depth ' +
          m(op.depth),
      );
      const fields = grid();
      fields.setAttribute('role', 'group');
      fields.setAttribute(
        'aria-label',
        'J' + (pair.operation + 1) + ' · ' + names[op.panel] + ' · ' + op.label,
      );
      const choose = picker(fields, key, 'Mating panel');
      choose.add(new Option('Choose a panel', ''));
      choose.add(new Option('Separate part, no width change', '-1'));
      for (const [j, r] of rows.entries())
        if (j >= 2 && !r.separate) {
          const unavailable = !effective && frontReturn(c, j) && r.thickness === null;
          const option = new Option(
            r.label + ' · ' + (unavailable ? 'Check separately' : m(r.thickness) + ' stock'),
            String(j),
          );
          option.disabled = unavailable;
          choose.add(option);
        }
      choose.value = pair.target === null ? '' : String(pair.target);
      const gap = amount(fields, key + '-gap', 'End clearance', true, (n) => {
        pair.gap = n;
        refresh();
      });
      show(gap, pair.gap);
      gap.disabled = pair.target === null || pair.target === -1;
      choose.onchange = () => {
        if (!gap.validity.valid) {
          choose.value = pair.target === null ? '' : String(pair.target);
          gap.focus();
          return;
        }
        pair.target = choose.value === '' ? null : Number(choose.value);
        pair.gap = null;
        show(gap, null);
        gap.disabled = pair.target === null || pair.target === -1;
        refresh();
        change();
      };
    }
    root.append(result);
    refresh();
  }
  line(root, 'Corner cuts', true);
  line(
    root,
    'Follow the side perimeter from base to back. Choose the through panel at each corner. A square butt needs no recess. For a rebate, measure the depth in the owning face and the gap at the shoulder.',
  );
  const rows = effective ?? stockSchedule(c);
  const corners = data.ends ?? newCorners(rows);
  const corner = picker(root, 'corner', 'Corner · previous panel → next panel');
  const indexName = (i: number) =>
    'P' + String(i + 1).padStart(2, '0') + ' ' + (rows[i]?.label ?? '');
  for (const { index } of corners)
    corner.add(
      new Option(
        indexName(index === 2 ? corners.length + 1 : index - 1) + ' → ' + indexName(index),
        String(index),
      ),
    );
  const fit = picker(root, 'owner', 'Corner joint');
  const options = [
    ['review', 'Review both ends'],
    ['previous', 'Previous panel through'],
    ['next', 'Next panel through'],
    ['miter', 'Miter both edges'],
    ['open', 'Separate or open edge'],
  ] as const;
  for (const [key, title] of options) fit.add(new Option(title, key));
  const rebates = grid();
  const caption = line(root, '');
  const allowances = grid();
  const output = document.createElement('div');
  output.id = 'ready-end-result';
  output.className = 'wr-callout';
  output.setAttribute('aria-live', 'polite');
  root.append(output);
  const refreshCuts = () => {
    const report = finishCuts(c, rows, corners, unit);
    const i = corner.selectedIndex;
    const id = corners[i]?.index;
    output.replaceChildren();
    const result = report.connections[i];
    if (result) line(output, result);
    for (const p of [report.panels.at(i - 1), report.panels[i]]) if (p) line(output, p.text);
    if (id !== undefined)
      for (const hold of report.holds)
        if (hold.startsWith(indexName(id) + ' · ')) line(output, hold);
  };
  const controlsAtCorner = [
    ['depth', 'Recess depth'],
    ['gap', 'End gap'],
    ['trim', 'Total trim deduction'],
    ['allowance', 'Extra blank length'],
  ] as const;
  const inputsAtCorner = controlsAtCorner.map(([key, title]) => ({
    key,
    field: amount(
      key === 'depth' || key === 'gap' ? rebates : allowances,
      'corner-' + key,
      title,
      true,
      (n) => {
        const current = corners[corner.selectedIndex];
        if (current) {
          current[key] = n;
          data.ends = corners;
        }
        refreshCuts();
      },
    ),
  }));
  let last = corner.selectedIndex;
  const checkFields = () => {
    const invalid = inputsAtCorner.find((x) => !x.field.validity.valid);
    invalid?.field.focus();
    return !invalid;
  };
  const showCorner = () => {
    if (!checkFields()) {
      corner.selectedIndex = last;
      return;
    }
    last = corner.selectedIndex;
    const current = corners[last];
    if (!current) return;
    fit.value = current.fit;
    caption.textContent =
      indexName(current.index) +
      ' · Enter the total trim thickness to deduct along this panel, then any extra length for fitting. Empty fields leave the size unchanged.';
    for (const { key, field } of inputsAtCorner) {
      show(field, current[key]);
      if (key === 'depth' || key === 'gap')
        field.disabled = !(current.fit === 'previous' || current.fit === 'next');
    }
    refreshCuts();
  };
  corner.onchange = showCorner;
  fit.onchange = () => {
    const current = corners[corner.selectedIndex];
    const next = options.find(([value]) => value === fit.value)?.[0];
    if (!current || !next) return;
    if (!checkFields()) {
      fit.value = current.fit;
      return;
    }
    current.fit = next;
    current.depth = null;
    current.gap = null;
    data.ends = corners;
    showCorner();
    change();
  };
  showCorner();
  line(
    root,
    'Check both faces before cutting. Positive bevel shortens the inside face. A provisional length still has an unconfirmed end.',
  );
  line(root, 'Check fasteners', true);
  if (!data.screws.length) {
    line(
      root,
      'No screw rows, bracket pilots or counted member attachments. Add measured operations in Joinery & cuts.',
    );
    return root;
  }
  line(
    root,
    'Test one fastener size per group. Measure from the seated head to the tip and from the same head to the receiving face. Measure pilot depth into the target. Leave unknowns blank.',
  );
  const select = picker(root, 'fastener', 'Fastener group');
  const sources = fastenerSources(c);
  const detail = line(root, '');
  const fields = grid();
  const feedback = document.createElement('div');
  root.append(feedback);
  feedback.className = 'wr-callout';
  feedback.id = 'ready-fastener-result';
  feedback.setAttribute('aria-live', 'polite');
  feedback.setAttribute('aria-atomic', 'true');
  feedback.role = 'status';
  const update = () => {
    const reports = fastenerReview(c, data.screws, unit);
    for (const [i, r] of reports.entries()) {
      const option = select.options[i];
      if (option) option.text = (r.issues.length ? 'Review · ' : '') + r.label;
    }
    const report = reports[select.selectedIndex];
    if (report) renderFastener(feedback, report);
    else feedback.replaceChildren();
  };
  const controls = [
    ['length', 'Head seat to tip'],
    ['entry', 'Head seat to target'],
    ['stock', 'Receiving thickness'],
    ['pilot', 'Pilot into target'],
    ['diameter', 'Major diameter'],
  ] as const;
  const proof = document.createElement('input');
  proof.id = 'ready-fastener-proof';
  proof.maxLength = 200;
  proof.oninput = () => {
    const item = data.screws[select.selectedIndex];
    if (!item || proof.disabled) return;
    const valid = !/[\p{Cc}\ud800-\udfff]/u.test(proof.value);
    proof.setCustomValidity(valid ? '' : 'Remove control characters from the pilot record.');
    proof.setAttribute('aria-invalid', String(!valid));
    if (valid && proof.value.trim()) item.proof = proof.value;
    else delete item.proof;
    update();
    change();
  };
  const inputs = controls.map(([key, title]) => ({
    key,
    field: amount(fields, 'fastener-' + key, title, key === 'entry', (n) => {
      const item = data.screws[select.selectedIndex];
      if (item) {
        item[key] = n;
        delete item.proof;
        proof.value = '';
        proof.setCustomValidity('');
        proof.removeAttribute('aria-invalid');
      }
      update();
    }),
  }));
  label(fields, 'Manual pilot review · locations, spacing, edge distance and interference', proof);
  for (const [i, s] of sources.entries()) select.add(new Option(s.code, String(i)));
  let selected = select.selectedIndex;
  function chooseFastener() {
    const invalid =
      inputs.find(({ field }) => !field.validity.valid)?.field ??
      (!proof.validity.valid ? proof : null);
    if (invalid) {
      select.selectedIndex = selected;
      invalid.focus();
      return;
    }
    selected = select.selectedIndex;
    const source = sources[select.selectedIndex],
      item = data.screws[select.selectedIndex];
    if (!source || !item) return;
    proof.disabled = source.index !== null;
    proof.removeAttribute('aria-invalid');
    if (proof.parentElement) proof.parentElement.hidden = proof.disabled;
    proof.value = item.proof ?? '';
    for (const { key, field } of inputs) show(field, item[key]);
    const op = source.index === null ? null : c.construction?.operations[source.index];
    showMeasures(
      detail,
      source.code +
        ' · ' +
        source.title +
        ' × ' +
        source.count +
        ' · ' +
        (op
          ? inspectPanel(c, op.panel).origin + ' Drawing pilot depth ' + m(op.depth) + '.'
          : 'Confirm the stack and pilot layout at every attachment.'),
    );
    update();
  }
  select.onchange = chooseFastener;
  chooseFastener();
  line(
    root,
    'These comparisons leave the panel drawings and hardware counts unchanged. Verify head and tool access, spacing, retention, material strength and any intentional through-bolts separately.',
  );
  return root;
}
