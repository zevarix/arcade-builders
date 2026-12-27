import { pocketRecords } from './pocket-record.mjs';
import { panelPocketProjection } from '../model.mjs';
import { setPanelPockets } from '../edit-model.mjs';
import { benchMeasure, compareCutter, cutterFields } from './pocket-tool.mjs';
import type { Design, PanelPocket } from '../model.mjs';
import { showDialog, $, shown, units, factor, errorMessage, el } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
  groupId?: string;
}
export function openPanelPocketDialog({ getDesign, commit, safe, groupId }: Actions): void {
  const source = getDesign(),
    dialog = $('panel-pocket-dialog');
  if (dialog.open) return;
  const conversion = factor(),
    measure = benchMeasure(shown, units()),
    existing = source.pockets ?? [];
  const selector = $('panel-pocket-select'),
    owner = $('panel-pocket-owner');
  const controller = new AbortController(),
    options = { signal: controller.signal };
  const bench = document.createElement('details'),
    summary = document.createElement('summary'),
    tool = cutterFields(units(), preview, controller.signal);
  summary.textContent = 'Check a cutter (optional)';
  bench.append(summary, tool.fields);
  $('panel-pocket-feedback').before(bench);
  let pocketId = '',
    original: PanelPocket | undefined,
    candidate: Design | null = null,
    geometry: Design | null = null;
  const fields = ['x', 'y', 'width', 'height', 'radius', 'depth'] as const;
  selector.replaceChildren(
    new Option('New pocket', ''),
    ...existing.map((p) => new Option(p.label, p.id)),
  );
  $('panel-pocket-units').textContent =
    'Measurements in ' +
    units() +
    ' · panel thickness ' +
    shown(source.panel.thickness) +
    ' ' +
    units();
  function draw(next: Design): void {
    const svg = $('panel-pocket-preview'),
      p = source.panel,
      report = panelPocketProjection(next);
    svg.setAttribute('viewBox', [-0.25, -0.25, p.width + 0.5, p.depth + 0.5].join(' '));
    svg.replaceChildren(
      el('rect', {
        width: p.width,
        height: p.depth,
        rx: p.radius,
        fill: '#fff',
        stroke: '#64748b',
        'stroke-width': 0.035,
      }),
    );
    for (const pocket of next.pockets ?? []) {
      const stroke = report.conflicts.has(pocket.id) ? '#b91c1c' : '#92400e';
      svg.append(
        el('rect', {
          'data-preview-pocket': pocket.id,
          x: pocket.x - pocket.width / 2,
          y: pocket.y - pocket.height / 2,
          width: pocket.width,
          height: pocket.height,
          rx: pocket.radius,
          fill: '#e8b86d',
          'fill-opacity': pocket.id === pocketId ? 0.28 : 0.12,
          stroke,
          'stroke-width': 0.04,
          'stroke-dasharray': '.14 .06',
        }),
      );
    }
    for (const b of source.parts)
      svg.append(
        el('circle', {
          cx: b.x,
          cy: b.y,
          r: (b.hole ?? b.diameter) / 2,
          fill: '#fff',
          stroke: report.affected.has(b.id)
            ? '#b91c1c'
            : report.coverage.has(b.id)
              ? '#2563eb'
              : '#64748b',
          'stroke-width': 0.035,
          'stroke-dasharray': b.hole === null ? '.08 .04' : '',
        }),
      );
  }
  function preview(): void {
    candidate = geometry = null;
    $('panel-pocket-apply').disabled = true;
    const feedback = $('panel-pocket-feedback');
    feedback.classList.remove('problem');
    draw(source);
    try {
      const values = fields.map((k) => {
        const input = $(`panel-pocket-${k}`);
        const old = original?.[k];
        if (old !== undefined && input.value === shown(old)) return old;
        if (!Number.isFinite(input.valueAsNumber))
          throw Error('Enter every pocket measurement, including corner radius and depth.');
        return input.valueAsNumber / conversion;
      });
      const [x, y, width, height, radius, depth] = values;
      if (
        x === undefined ||
        y === undefined ||
        width === undefined ||
        height === undefined ||
        radius === undefined ||
        depth === undefined
      )
        throw Error('Missing measurements.');
      const p: PanelPocket = {
        id: pocketId,
        label: $('panel-pocket-name').value,
        x,
        y,
        width,
        height,
        radius,
        depth,
        ...(owner.value ? { groupId: owner.value } : {}),
      };
      const next = setPanelPockets(source, [...existing.filter((p) => p.id !== pocketId), p]);
      geometry = next;
      const report = panelPocketProjection(next);
      const covered = [...report.coverage].filter(([, p]) => p.id === pocketId).length;
      draw(next);
      const check = compareCutter(
        source.panel,
        p,
        tool.read(),
        report.conflicts.has(pocketId),
        measure,
      );
      feedback.textContent =
        'Remaining material by arithmetic: ' +
        measure(source.panel.thickness - depth) +
        '. ' +
        covered +
        ' known openings fully contained. ' +
        check.text +
        ' ' +
        (report.conflicts.has(pocketId) ? 'Local thickness assessment withheld. ' : '') +
        report.warnings.slice(0, 5).join(' ') +
        (report.warnings.length > 5 ? ' More conflicts in the main view. ' : ' ') +
        'Verify retainer seating, tool access and material strength.';
      feedback.classList.toggle('problem', report.conflicts.size > 0 || check.warning);
      candidate = next;
      $('panel-pocket-apply').disabled = false;
    } catch (e) {
      feedback.textContent = errorMessage(e);
      feedback.classList.add('problem');
    }
  }
  function load(requestedGroup?: string): void {
    tool.reset();
    original = existing.find((p) => p.id === selector.value);
    pocketId = original?.id ?? crypto.randomUUID();
    const group = source.groups.find((g) => g.id === (original?.groupId ?? requestedGroup));
    owner.replaceChildren(
      new Option('Manual — independent', ''),
      ...source.groups
        .filter((g) => !existing.some((p) => p.id !== original?.id && p.groupId === g.id))
        .map((g) => new Option(g.label, g.id)),
    );
    owner.value = group?.id ?? '';
    $('panel-pocket-name').value =
      original?.label ?? (group ? group.label.slice(0, 53) + ' pocket' : 'Manual pocket');
    // Position suggestion only. Width, height, radius and depth require
    // explicit measurements; a button bounding box is not a toolpath.
    const members = source.parts.filter(
      (p) => group?.members.includes(p.id) && p.kind === 'button',
    );
    const x = members.length
      ? members.reduce((n, p) => n + p.x, 0) / members.length
      : source.panel.width / 2;
    const y = members.length
      ? members.reduce((n, p) => n + p.y, 0) / members.length
      : source.panel.depth / 2;
    for (const k of fields)
      $(`panel-pocket-${k}`).value = original
        ? shown(original[k])
        : k === 'x'
          ? shown(x)
          : k === 'y'
            ? shown(y)
            : '';
    $('panel-pocket-remove').hidden = !original;
    preview();
  }
  selector.value = existing.find((p) => p.groupId === groupId && groupId !== undefined)?.id ?? '';
  selector.addEventListener('change', () => load(), options);
  owner.addEventListener('change', preview, options);
  $('panel-pocket-name').addEventListener('input', preview, options);
  for (const k of fields) $(`panel-pocket-${k}`).addEventListener('input', preview, options);
  $('panel-pocket-apply').addEventListener(
    'click',
    () =>
      safe(() => {
        if (!candidate) return;
        if (getDesign() !== source) throw Error('Design changed. Close and reopen.');
        const next = candidate;
        dialog.close('apply');
        commit(next, 'Panel pocket saved. Undo is available.');
      }),
    options,
  );
  $('panel-pocket-remove').addEventListener(
    'click',
    () =>
      safe(() => {
        if (!original) return;
        if (getDesign() !== source) throw Error('Design changed. Close and reopen.');
        const next = setPanelPockets(
          source,
          existing.filter((p) => p.id !== original?.id),
        );
        dialog.close('remove');
        commit(next, 'Panel pocket removed. Undo is available.');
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
  load(groupId);
  pocketRecords(
    bench,
    controller.signal,
    preview,
    () => ({ geometry, id: pocketId, applied: !!original }),
    tool.inputs,
  );
  showDialog(dialog);
}
