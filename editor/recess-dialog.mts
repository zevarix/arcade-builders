import { pocketRecords, spacerFields, compareLayers } from './pocket-record.mjs';
import { setRecessPocket, machiningProjection, mountingThickness } from '../model.mjs';
import type { Component, Design } from '../model.mjs';
import {
  checkContact,
  rectangularContact,
  hexContact,
  readOutline,
  ringSupport,
} from './retainer-model.mjs';
import { benchMeasure, compareCutter, cutterFields } from './pocket-tool.mjs';
import { assessPanelThickness } from '../hardware/button-catalog.mjs';
import {
  getButtonProfile,
  matchesButtonDimensions,
  pocketRetainerConflict,
  pocketSeatDiameter,
  thicknessNote,
} from '../hardware/button-profiles.mjs';
import { recessAdvisories } from '../hardware/recess-advice.mjs';
import { showDialog, $, shown, units, factor, errorMessage, el, round } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  getPart: () => Component | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}

export function openRecessDialog({ getDesign, getPart, commit, safe }: Actions): void {
  const source = getDesign(),
    selected = getPart(),
    dialog = $('recess-dialog');
  if (!selected || dialog.open) return;
  const part = selected;
  const conversion = factor();
  const original = part.recess;
  const measure = benchMeasure(shown, units());
  $('recess-context').textContent =
    part.label +
    ' · full panel ' +
    measure(source.panel.thickness) +
    ' · opening ' +
    (part.hole === null ? 'unknown' : measure(part.hole));
  $('recess-diameter').value = original ? shown(original.diameter) : '';
  $('recess-depth').value = original ? shown(original.depth) : '';
  $('recess-x').value = shown(original?.offset?.x ?? 0);
  $('recess-y').value = shown(original?.offset?.y ?? 0);
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const bench = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Check a retainer and cutter (optional)';
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  const measurement = (title: string, unit: string = units()) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    input.inputMode = 'decimal';
    input.addEventListener('input', preview, options);
    label.append(title + ' (' + unit + ')', input);
    fields.append(label);
    return input;
  };
  const kindLabel = document.createElement('label'),
    kind = document.createElement('select');
  kind.id = 'retainer-kind';
  kindLabel.append('Retainer outline', kind);
  for (const [label, value] of [
    ['Round', 'round'],
    ['Flat contact ring', 'ring'],
    ['Rectangle', 'rectangle'],
    ['Regular hexagon', 'hex'],
    ['Measured corners', 'custom'],
  ] as const)
    kind.add(new Option(label, value));
  fields.append(kindLabel);
  const retainer = measurement('Retainer diameter'),
    inner = measurement('Ring inner diameter'),
    outer = measurement('Ring outer diameter');
  const circular = () => kind.value === 'round' || kind.value === 'ring';
  const width = measurement('Contact width'),
    height = measurement('Contact depth'),
    flats = measurement('Across flats'),
    relief = measurement('Flat face inner diameter'),
    rotation = measurement('Clockwise angle', '°');
  width.id = 'retainer-width';
  height.id = 'retainer-height';
  flats.id = 'retainer-flats';
  rotation.id = 'retainer-angle';
  rotation.value = '0';
  const corners = document.createElement('textarea'),
    manual = document.createElement('label'),
    plan = document.createElement('div');
  corners.id = 'retainer-corners';
  corners.rows = 5;
  corners.maxLength = 1536;
  corners.spellcheck = false;
  corners.style.cssText = 'box-sizing:border-box;width:100%;font:inherit';
  manual.append(
    'Outer corners (' +
      units() +
      ') · one X Y pair per line, in order from the control center. Right and toward the player are positive. Omit the closing point.',
    corners,
  );
  manual.style.gridColumn = '1 / -1';
  fields.append(manual);
  plan.className = 'layout-preview';
  plan.id = 'retainer-plan';
  function visibility() {
    for (const [field, show] of [
      [inner, 'ring'],
      [outer, 'ring'],
      [width, 'rectangle'],
      [height, 'rectangle'],
      [flats, 'hex'],
      [corners, 'custom'],
    ] as const) {
      const wrap = field.parentElement;
      if (wrap) wrap.hidden = show !== kind.value;
    }
    if (retainer.parentElement) retainer.parentElement.hidden = !circular();
    if (relief.parentElement) relief.parentElement.hidden = circular();
    if (rotation.parentElement) rotation.parentElement.hidden = circular();
  }
  kind.addEventListener(
    'change',
    () => {
      visibility();
      preview();
    },
    options,
  );
  corners.addEventListener('input', preview, options);
  visibility();
  const cutter = cutterFields(units(), preview, controller.signal);
  const layers = measurement('Extra top layers combined');
  layers.id = 'retainer-layers';
  const spacerKit = spacerFields(measurement);
  const confirm = document.createElement('input'),
    confirmed = document.createElement('label');
  confirm.id = 'retainer-span';
  confirm.type = 'checkbox';
  confirm.addEventListener('change', preview, options);
  confirmed.append(
    confirm,
    ' The panel is bare stock. All added layers cover the contact area and the clamp spans the full local stack.',
  );
  bench.append(summary, fields, spacerKit.box, confirmed, plan, cutter.fields);
  $('recess-feedback').before(bench);
  let candidate: Design | null = null,
    geometry: Design | null = null;
  pocketRecords(
    bench,
    controller.signal,
    preview,
    () => ({ geometry, id: part.id }),
    cutter.inputs,
    {
      kind,
      retainer,
      inner,
      outer,
      width,
      height,
      flats,
      relief,
      rotation,
      corners,
      layers,
      support: spacerKit,
      span: confirm,
      visibility,
    },
  );
  function preview(): void {
    candidate = geometry = null;
    $('recess-apply').disabled = true;
    const feedback = $('recess-feedback'),
      drawing = $('recess-preview');
    drawing.replaceChildren();
    plan.replaceChildren();
    plan.hidden = true;
    feedback.classList.remove('problem');
    try {
      const read = (
        field: 'recess-diameter' | 'recess-depth' | 'recess-x' | 'recess-y',
        old: number | undefined,
      ): number => {
        const input = $(field);
        if (old !== undefined && input.value === shown(old)) return old;
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter measured pocket diameter and depth.');
        return input.valueAsNumber / conversion;
      };
      const diameter = read('recess-diameter', original?.diameter),
        depth = read('recess-depth', original?.depth);
      const x = read('recess-x', original?.offset?.x ?? 0),
        y = read('recess-y', original?.offset?.y ?? 0);
      const next = setRecessPocket(source, part.id, {
        diameter,
        depth,
        ...(x || y ? { offset: { x, y } } : {}),
      });
      geometry = next;
      const result = machiningProjection(next);
      const chosen = next.parts.find((p) => p.id === part.id);
      if (!chosen) throw Error('Selected control unavailable.');
      const local = mountingThickness(next, chosen, result);
      const advice = recessAdvisories(next).find((a) => a.partId === part.id);
      const remaining = source.panel.thickness - depth;
      const knownHole = part.hole ?? 0,
        half = diameter / 2,
        shift = Math.hypot(x, y),
        left = shift - half,
        right = shift + half,
        pad = diameter * 0.2,
        min = left - pad,
        max = right + pad,
        span = max - min;
      drawing.setAttribute(
        'viewBox',
        [min, -source.panel.thickness * 0.12, span, source.panel.thickness * 1.24].join(' '),
      );
      // Cross-section through the control: the center opening is separate
      // from the material removed from below. No toolpath is produced.
      for (const side of [-1, 1]) {
        const x = side === -1 ? min : knownHole / 2;
        drawing.append(
          el('rect', {
            x,
            y: 0,
            width: side === -1 ? -knownHole / 2 - min : max - knownHole / 2,
            height: remaining,
            fill: '#b98b5c',
          }),
        );
        drawing.append(
          el('rect', {
            x: side === -1 ? min : right,
            y: remaining,
            width: side === -1 ? left - min : max - right,
            height: depth,
            fill: '#b98b5c',
          }),
        );
      }
      drawing.append(
        el('path', {
          d:
            'M' +
            left +
            ' ' +
            source.panel.thickness +
            'V' +
            remaining +
            'H' +
            -knownHole / 2 +
            ' M' +
            knownHole / 2 +
            ' ' +
            remaining +
            'H' +
            right +
            'V' +
            source.panel.thickness,
          fill: 'none',
          stroke: '#92400e',
          'stroke-width': source.panel.thickness * 0.025,
          'stroke-dasharray': '.04 .02',
        }),
      );
      const seat = pocketSeatDiameter(chosen, result);
      const readBench = (input: HTMLInputElement) => {
        if (!input.value && !input.validity.badInput) return null;
        const value = input.valueAsNumber / conversion;
        if (!Number.isFinite(value) || value <= 0)
          throw Error('Enter positive bench measurements or leave them blank.');
        return value;
      };
      const nut = circular() ? readBench(retainer) : null;
      const checks: string[] = [];
      let contact: { bore: number | null; outside: number | null } = { bore: null, outside: null };
      if (seat !== null && part.hole !== null) {
        checks.push('Centered diameter to nearest wall ' + measure(seat) + '.');
        if (nut !== null) {
          if (nut <= part.hole + 1e-7) checks.push('Retainer does not span the opening.');
          else if (nut >= seat - 1e-7) checks.push('Retainer touches or crosses the pocket wall.');
          else checks.push('Nearest radial gap ' + measure((seat - nut) / 2) + '.');
        }
      } else checks.push('Retainer comparison withheld.');
      let shapeConflict = false;
      const report = (support: NonNullable<ReturnType<typeof ringSupport>>, ring: boolean) => {
        const area = round(support.area * conversion ** 2);
        checks.push(
          (ring ? 'Radial' : 'Minimum') +
            ' bearing width ' +
            measure(support.width) +
            (spacerKit.spacer.thickness.value
              ? '. Projected retainer area '
              : '. Projected area on the floor ') +
            (area === 0 ? '<0.0001' : String(area)) +
            ' ' +
            units() +
            '².',
        );
        if (support.overhang > 0)
          checks.push(
            (ring ? 'Ring' : 'Face') +
              ' overhangs the opening by ' +
              measure(support.overhang) +
              '.',
          );
      };
      const blocked = local === null || pocketRetainerConflict(chosen, result) !== null;
      if (kind.value === 'ring') {
        contact = { bore: readBench(inner), outside: readBench(outer) };
        const support = ringSupport(
          nut,
          contact.bore,
          contact.outside,
          part.hole,
          blocked ? null : seat,
        );
        shapeConflict = !support || support.overhang > 0 || support.width <= 1e-7;
        if (!support)
          checks.push(
            'Ring area withheld. Measure all three diameters and resolve any pocket or retainer conflict.',
          );
        else if (support.width <= 1e-7)
          checks.push('The ring has no measurable overlap with the pocket floor.');
        else report(support, true);
        checks.push(
          'Only for a continuous flat ring centered on the opening. Actual contact is unverified.',
        );
      } else if (!circular()) {
        const outline =
          kind.value === 'custom'
            ? readOutline(corners.value, conversion)
            : kind.value === 'hex'
              ? hexContact(flats.valueAsNumber / conversion)
              : rectangularContact(
                  width.valueAsNumber / conversion,
                  height.valueAsNumber / conversion,
                );
        const innerDiameter = readBench(relief);
        const r = checkContact(
          outline,
          rotation.valueAsNumber,
          { diameter, x, y },
          part.hole,
          innerDiameter,
        );
        shapeConflict = r.conflict || seat === null || blocked;
        const support = shapeConflict ? null : r.support;
        if (innerDiameter !== null) {
          shapeConflict = !support || support.overhang > 0;
          if (support) report(support, false);
          else
            checks.push(
              'Face area withheld. Check pocket conflicts and that both circles fit inside the outline.',
            );
        }
        const radius = Math.max(...r.points.map(([a, b]) => Math.hypot(a, b)));
        contact = { bore: innerDiameter, outside: radius * 2 };
        const size = Math.max(shift + half, knownHole / 2, radius) * 1.1;
        const top = el('svg', {
          viewBox: [-size, -size, 2 * size, 2 * size].join(' '),
          role: 'img',
          'aria-label':
            'Top view. Dashed pocket wall, solid retainer outline and opening when known.' +
            (support ? ' Dotted inner edge of the face.' : ''),
        });
        const stroke = size * 0.018;
        top.append(
          el('circle', {
            cx: x,
            cy: y,
            r: half,
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': stroke,
            'stroke-dasharray': size * 0.08,
          }),
        );
        top.append(
          el('polygon', {
            points: r.points.map((v) => v.join(',')).join(' '),
            fill: shapeConflict ? '#de6736' : '#258c78',
            'fill-opacity': 0.22,
            stroke: 'currentColor',
            'stroke-width': stroke,
          }),
        );
        if (support && innerDiameter !== null) {
          top.append(
            el('circle', { r: Math.max(knownHole, innerDiameter) / 2, fill: 'var(--panel)' }),
            el('circle', {
              r: innerDiameter / 2,
              fill: 'none',
              stroke: 'currentColor',
              'stroke-width': stroke,
              'stroke-dasharray': stroke,
            }),
          );
        }
        if (part.hole !== null)
          top.append(
            el('circle', {
              cx: 0,
              cy: 0,
              r: knownHole / 2,
              fill: 'none',
              stroke: 'currentColor',
              'stroke-width': stroke,
            }),
          );
        plan.append(top);
        plan.hidden = false;
        if (seat === null || local === null)
          checks.push('Outline comparison withheld until the opening and pocket are clear.');
        else {
          checks.push(
            r.wall <= 1e-7
              ? 'Retainer touches or crosses the pocket wall.'
              : 'Minimum wall gap ' + measure(r.wall) + '.',
          );
          checks.push(
            r.overlap === null || r.overlap <= 1e-7
              ? 'Outline does not surround the opening with positive overlap.'
              : 'Minimum overlap beyond opening ' + measure(r.overlap) + '.',
          );
        }
        checks.push(
          'The dashed circle marks the pocket wall.' +
            (support
              ? ' The dotted edge marks the inner diameter unless it coincides with the solid opening.'
              : ''),
          innerDiameter === null
            ? 'Outline only. For a continuous flat face, enter its centered inner diameter.'
            : 'Only for a continuous flat face centered on the opening. Actual contact is unverified.',
        );
      }
      const tool = compareCutter(
        source.panel,
        { x: part.x + x, y: part.y + y, width: diameter, height: diameter, radius: half, depth },
        cutter.read(),
        local === null,
        measure,
      );
      checks.push(tool.text);
      const incomplete =
        kind.value === 'round'
          ? nut === null || nut <= knownHole + 1e-7 || seat === null || nut >= seat - 1e-7
          : shapeConflict;
      const total = compareLayers(
        spacerKit,
        readBench,
        contact,
        part.hole,
        seat,
        depth,
        local,
        readBench(layers),
        confirm.checked,
        incomplete || blocked,
        measure,
        checks,
      );
      let stackWarning = total === null;
      if (total !== undefined) {
        if (total !== null) {
          const profile = getButtonProfile(part.hardwareProfileId);
          if (profile) {
            checks.push(thicknessNote(profile, total, true));
            if (!matchesButtonDimensions(part, profile))
              checks.push('Dimensions differ from reference.');
            stackWarning =
              assessPanelThickness(profile, total * 25.4) === 'outside-documented-range';
          } else checks.push('Allowable stack unverified.');
        }
        if (advice) checks.push('Separate check for bare stock follows.');
      }
      feedback.textContent =
        'Remaining material by arithmetic: ' +
        measure(remaining) +
        '. Section follows the center-offset direction (distance ' +
        measure(shift) +
        '). ' +
        (local === null ? 'Local thickness assessment withheld due to conflicts. ' : '') +
        result.warnings.slice(0, 5).join(' ') +
        (result.warnings.length > 5
          ? ' Additional conflicts: ' + (result.warnings.length - 5) + '. '
          : ' ') +
        checks.join(' ') +
        ' ' +
        (advice?.message ?? '') +
        ' Verify actual retainer seating, layers and material strength.';
      feedback.classList.toggle(
        'problem',
        stackWarning ||
          shapeConflict ||
          result.affected.has(part.id) ||
          advice !== undefined ||
          (nut !== null && (seat === null || nut <= knownHole + 1e-7 || nut >= seat - 1e-7)) ||
          tool.warning,
      );
      candidate = next;
      $('recess-apply').disabled = false;
    } catch (e) {
      feedback.textContent = errorMessage(e);
      feedback.classList.add('problem');
    }
  }
  $('recess-diameter').addEventListener('input', preview, options);
  $('recess-depth').addEventListener('input', preview, options);
  $('recess-x').addEventListener('input', preview, options);
  $('recess-y').addEventListener('input', preview, options);
  $('recess-apply').addEventListener(
    'click',
    () =>
      safe(() => {
        if (!candidate) return;
        if (getDesign() !== source || getPart()?.id !== part.id)
          throw Error('Design or selection changed. Close and reopen.');
        const next = candidate;
        dialog.close('apply');
        commit(next, 'Measured recess saved. Undo is available.');
      }),
    options,
  );
  dialog.addEventListener(
    'close',
    () => {
      controller.abort();
      bench.remove();
    },
    { once: true },
  );
  preview();
  showDialog(dialog);
}
