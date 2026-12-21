import {
  GROUP_LAYOUTS,
  groupImpact,
  applyGroupLayout,
  layoutDefaultSpacing,
  rectangularRun,
  extraCenters,
  supportsGroupLayout,
} from '../layout-model.mjs';
import {
  groupActionButtons,
  inspectDesign,
  faceScale,
  machiningProjection,
  plateProjection,
} from '../model.mjs';
import type { Design, ComponentGroup } from '../model.mjs';
import { showDialog, $, el, shown, round, factor, errorMessage, legendElement } from './dom.mjs';
interface LayoutActions {
  getDesign: () => Design;
  currentGroup: () => ComponentGroup | undefined;
  commit: (next: Design, message?: string) => void;
  safe: (action: () => void) => void;
}
export function initializeLayoutDialog({
  getDesign,
  currentGroup,
  commit,
  safe,
}: LayoutActions): () => void {
  // Native modal keeps the draft isolated until Apply, and returns focus on close.
  const layoutDialog = $('layout-dialog'),
    layoutPreview = $('layout-preview');
  let layoutDraft: { source: Design; groupId: string } | null = null,
    layoutCandidate: Design | null = null;
  function previewLayout(candidate: Design, groupId: string, preset: string): void {
    const { width, depth, radius, color, trim } = candidate.panel;
    const members = groupActionButtons(candidate, groupId);
    const selectedIds = new Set(members.map((p) => p.id));
    const pad = Math.max(width, depth) * 0.035;
    layoutPreview.setAttribute('viewBox', [-pad, -pad, width + 2 * pad, depth + 2 * pad].join(' '));
    layoutPreview.replaceChildren(
      el('rect', {
        width,
        height: depth,
        rx: radius,
        fill: color,
        stroke: trim,
        'stroke-width': 0.06,
      }),
    );
    const roles = GROUP_LAYOUTS[preset]?.previewRoles;
    for (const b of candidate.parts) {
      const included = selectedIds.has(b.id),
        r = b.diameter / 2;
      const g = el('g', {
        transform: 'translate(' + b.x + ' ' + b.y + ')',
        opacity: included ? 1 : 0.45,
      });
      const label = roles && included ? roles[members.indexOf(b)] : '';
      g.append(el('title', {}, b.label + (label ? ' / ' + label : '')));
      g.append(
        el('circle', { r, fill: b.rim, stroke: '#111', 'stroke-width': 0.025 }),
        el('circle', {
          r: r * faceScale(b.kind),
          fill: b.color,
          stroke: b.rim,
          'stroke-width': 0.02,
        }),
      );
      const legend = legendElement(b, (r * faceScale(b.kind)) / 12);
      if (legend && !label) g.append(legend);
      if (included) {
        g.append(
          el('circle', {
            r: r + 0.06,
            fill: 'none',
            stroke: '#fff',
            'stroke-width': 1.3,
            'vector-effect': 'non-scaling-stroke',
          }),
        );
        if (label)
          g.append(
            el(
              'text',
              {
                'text-anchor': 'middle',
                y: r * 0.16,
                'font-size': r * 0.46,
                'font-weight': 650,
                fill: '#fff',
                stroke: '#111',
                'stroke-width': 0.025,
                'paint-order': 'stroke',
              },
              label,
            ),
          );
      }
      layoutPreview.append(g);
    }
  }
  function previewGroupLayout() {
    if (!layoutDraft) return;
    const preset = $('layout-preset').value,
      square = preset === 'mortal-kombat',
      extras = preset === 'six-plus-two',
      row = preset === 'four-row',
      rectangular = preset === 'rectangular-x',
      hasRun =
        rectangular && groupActionButtons(layoutDraft.source, layoutDraft.groupId).length === 6;
    $('layout-extras').hidden = !extras;
    $('layout-gap-label').hidden = !row;
    $('layout-run').hidden = !hasRun;
    const horizontal = $('layout-horizontal'),
      vertical = $('layout-vertical');
    if (preset === 'current') {
      layoutCandidate = null;
      horizontal.disabled = vertical.disabled = true;
      horizontal.value = vertical.value = '';
      $('layout-horizontal-caption').textContent = 'Horizontal spacing';
      $('layout-vertical-caption').textContent = 'Vertical spacing';
      $('layout-description').textContent =
        'Current / custom arrangement. Select a preset to preview changes.';
      $('layout-reference').hidden = true;
      $('layout-apply').disabled = true;
      $('layout-feedback').classList.remove('problem');
      $('layout-feedback').textContent = 'Showing your unchanged saved arrangement.';
      previewLayout(layoutDraft.source, layoutDraft.groupId, '');
      return;
    }
    const entry = GROUP_LAYOUTS[preset];
    if (!entry) return;
    horizontal.disabled = false;
    const ref = entry.reference;
    $('layout-description').textContent = entry.description;
    const unit = ' (' + $('units').value + ')';
    const pitch = ref && preset !== 'street-fighter' ? ' reference pitch' : ' spacing';
    vertical.min = row ? '0' : shown(0.125);
    $('layout-horizontal-caption').textContent =
      (row
        ? 'Pitch (buttons 2–4)'
        : rectangular
          ? 'Width'
          : square
            ? 'Square side'
            : 'Horizontal' + pitch) + unit;
    $('layout-vertical-caption').textContent =
      (row ? 'First drop' : rectangular ? 'Height' : 'Vertical' + pitch) + unit;
    if (extras)
      for (const label of $('layout-extras').querySelectorAll('[data-offset-unit]'))
        label.textContent = unit;
    if (row) $('layout-gap-caption').textContent = 'First gap' + unit;
    if (rectangular) {
      $('layout-run-x-caption').textContent = 'Run X' + unit;
      $('layout-run-y-caption').textContent = 'Run Y' + unit;
      if (!hasRun)
        $('layout-description').textContent = 'Block sits at the center of the four corners.';
    }
    const concept = entry.conceptSource;
    $('layout-reference').hidden = !ref && !concept;
    if (ref) {
      $('layout-reference-link').href = ref.url;
      $('layout-reference-link').textContent = 'Slagcoin dimensioned reference';
      $('layout-reference-note').textContent =
        preset === 'street-fighter'
          ? 'Defaults match the diagram dimensions.'
          : 'Defaults match the reference; changing either pitch scales that axis, including its unequal offsets.';
    } else if (concept) {
      $('layout-reference-link').href = concept.url;
      $('layout-reference-link').textContent = concept.label;
      $('layout-reference-note').textContent = concept.note;
    }
    vertical.disabled = square;
    if (square) vertical.value = horizontal.value;
    const feedback = $('layout-feedback'),
      apply = $('layout-apply');
    layoutCandidate = null;
    apply.disabled = true;
    try {
      const parse = (input: HTMLInputElement, nominal?: number) =>
        ref && nominal !== undefined && input.value === shown(nominal / 25.4)
          ? nominal / 25.4
          : round(input.valueAsNumber / factor());
      const h = parse(horizontal, ref?.pitchX),
        v = square ? h : parse(vertical, ref?.pitchY);
      const candidate = applyGroupLayout(
        layoutDraft.source,
        layoutDraft.groupId,
        preset,
        h,
        v,
        extras
          ? {
              outer: [parse($('layout-outer-x')), parse($('layout-outer-y'))],
              thumb: [parse($('layout-thumb-x')), parse($('layout-thumb-y'))],
            }
          : hasRun
            ? { run: [parse($('layout-run-x')), parse($('layout-run-y'))] }
            : row
              ? { firstGap: parse($('layout-gap')) }
              : {},
      );
      previewLayout(candidate, layoutDraft.groupId, preset);
      const geometryWarnings = (d: Design) => [
        ...inspectDesign(d),
        ...machiningProjection(d).warnings,
        ...plateProjection(d).warnings,
      ];
      const before = new Set(geometryWarnings(layoutDraft.source)),
        newWarnings = geometryWarnings(candidate).filter((w) => !before.has(w));
      const { positions } = groupImpact(layoutDraft.source, candidate, layoutDraft.groupId);
      layoutCandidate = candidate;
      apply.disabled = false;
      feedback.classList.toggle('problem', newWarnings.length > 0);
      feedback.textContent = newWarnings.length
        ? 'Preview: ' +
          newWarnings.length +
          ' new geometry warning(s), including ' +
          newWarnings[0] +
          ' Review the layout after applying.'
        : 'Preview ready. ' +
          (positions === 0
            ? 'No positions change.'
            : positions + (positions === 1 ? ' button moves.' : ' buttons move.')) +
          ' Labels, colors and hardware stay the same.';
    } catch (e) {
      previewLayout(layoutDraft.source, layoutDraft.groupId, '');
      feedback.classList.add('problem');
      feedback.textContent = errorMessage(e) + ' The preview shows your unchanged design.';
    }
  }
  function setLayoutSpacing(preset: string): void {
    if (!layoutDraft || preset === 'current') return;
    const members = groupActionButtons(layoutDraft.source, layoutDraft.groupId);
    const diameter = Math.max(...members.map((p) => p.diameter));
    const [horizontal, vertical] = layoutDefaultSpacing(preset, diameter);
    $('layout-horizontal').value = shown(horizontal);
    $('layout-vertical').value = shown(vertical);
    if (preset === 'six-plus-two') {
      const { outer, thumb } = extraCenters(horizontal, vertical);
      $('layout-outer-x').value = shown(outer[0]);
      $('layout-outer-y').value = shown(outer[1]);
      $('layout-thumb-x').value = shown(thumb[0]);
      $('layout-thumb-y').value = shown(thumb[1]);
    }
    if (preset === 'four-row') $('layout-gap').value = shown(horizontal);
    if (preset === 'rectangular-x') {
      const [x, y] = rectangularRun(horizontal, vertical);
      $('layout-run-x').value = shown(x);
      $('layout-run-y').value = shown(y);
    }
  }
  const open = () =>
    safe(() => {
      if (layoutDialog.open) return;
      const group = currentGroup();
      if (!group) return;
      const count = groupActionButtons(getDesign(), group.id).length;
      if (count < 2 || count > 12) return;
      const design = getDesign();
      layoutDraft = { source: design, groupId: group.id };
      $('layout-context').textContent = group.label + ' · ' + count + ' action buttons';
      const select = $('layout-preset');
      select.replaceChildren(new Option('Current / custom arrangement', 'current'));
      for (const [id, entry] of Object.entries(GROUP_LAYOUTS)) {
        const allowed = supportsGroupLayout(id, count);
        const requirement = entry.counts ? ' (' + entry.counts.join('/') + ' buttons)' : '';
        const option = new Option(entry.label + (!allowed ? requirement : ''), id);
        option.disabled = !allowed;
        select.append(option);
      }
      select.value = 'current';
      for (const id of ['layout-horizontal', 'layout-vertical', 'layout-gap'] as const) {
        const input = $(id);
        input.min = shown(0.125);
        input.max = shown(12);
        input.step = 'any';
      }
      setLayoutSpacing(select.value);
      layoutDialog.returnValue = '';
      previewGroupLayout();
      showDialog(layoutDialog);
    });
  $('layout-preset').addEventListener('change', () => {
    if (layoutDraft) {
      setLayoutSpacing($('layout-preset').value);
      previewGroupLayout();
    }
  });
  for (const id of [
    'layout-horizontal',
    'layout-vertical',
    'layout-gap',
    'layout-outer-x',
    'layout-outer-y',
    'layout-thumb-x',
    'layout-thumb-y',
    'layout-run-x',
    'layout-run-y',
  ] as const)
    $(id).addEventListener('input', previewGroupLayout);
  $('layout-apply').addEventListener('click', () =>
    safe(() => {
      if (!layoutDraft || !layoutCandidate) return;
      if (getDesign() !== layoutDraft.source) {
        $('layout-feedback').textContent =
          'The design changed. Close and reopen the layout preview.';
        $('layout-apply').disabled = true;
        return;
      }
      const next = layoutCandidate,
        label = GROUP_LAYOUTS[$('layout-preset').value]?.label ?? 'Layout';
      layoutDialog.close('apply');
      commit(next, label + ' applied. Undo is available.');
    }),
  );
  layoutDialog.addEventListener('close', () => {
    layoutDraft = null;
    layoutCandidate = null;
    layoutDialog.returnValue = '';
  });
  return open;
}
