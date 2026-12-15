import { duplicateGroup, playerNumber } from '../group-copy-model.mjs';
import {
  planningDiameter,
  inspectDesign,
  undersideProjection,
  machiningProjection,
  plateProjection,
} from '../model.mjs';
import type { Design, ComponentGroup } from '../model.mjs';
import { showDialog, $, el, factor, shown, units, errorMessage } from './dom.mjs';

interface Actions {
  getDesign: () => Design;
  currentGroup: () => ComponentGroup | undefined;
  commitCopy: (next: Design, groupId: string, firstId: string) => void;
}

export function openGroupDuplicate({ getDesign, currentGroup, commitCopy }: Actions): void {
  const source = getDesign(),
    selectedGroup = currentGroup(),
    dialog = $('group-duplicate-dialog');
  if (!selectedGroup?.members.length || dialog.open) return;
  const group = selectedGroup;
  const ids = new Set(group.members);
  const members = source.parts.filter((p) => ids.has(p.id));
  const groupId = crypto.randomUUID(),
    newIds = group.members.map(() => crypto.randomUUID());
  const attached = source.pockets?.find((p) => p.groupId === group.id);
  const left = Math.min(
    ...members.map((p) => p.x - planningDiameter(p) / 2),
    attached ? attached.x - attached.width / 2 : Infinity,
  );
  const right = Math.max(
    ...members.map((p) => p.x + planningDiameter(p) / 2),
    attached ? attached.x + attached.width / 2 : -Infinity,
  );
  const player = playerNumber(group.label);
  let name = group.label.slice(0, 55) + ' copy';
  if (player !== null) {
    let n = player + 1;
    while (source.groups.some((g) => playerNumber(g.label) === n)) n++;
    if (n <= 999) name = 'Player ' + n;
  }
  $('duplicate-group-name').value = name;
  $('duplicate-group-rename').checked = true;
  $('duplicate-group-x').value = shown(right - left + 0.5);
  $('duplicate-group-y').value = '0';
  $('duplicate-group-context').textContent =
    group.label + ' · ' + members.length + ' controls · offsets in ' + units();
  let candidate: Design | null = null;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const preview = $('duplicate-group-preview');
  function draw(next: Design | null): void {
    const { width, depth, radius } = source.panel;
    preview.setAttribute('viewBox', '-.3 -.3 ' + (width + 0.6) + ' ' + (depth + 0.6));
    preview.replaceChildren(
      el('rect', {
        width,
        height: depth,
        rx: radius,
        fill: source.panel.color,
        stroke: source.panel.trim,
        'stroke-width': 0.05,
      }),
    );
    for (const p of source.pockets ?? [])
      preview.append(
        el('rect', {
          x: p.x - p.width / 2,
          y: p.y - p.height / 2,
          width: p.width,
          height: p.height,
          rx: p.radius,
          fill: 'none',
          stroke: '#92400e',
          'stroke-width': 0.05,
          'stroke-dasharray': '.14 .06',
        }),
      );
    for (const p of source.parts)
      preview.append(
        el('circle', {
          cx: p.x,
          cy: p.y,
          r: p.diameter / 2,
          fill: p.color,
          stroke: p.rim,
          'stroke-width': 0.04,
          opacity: ids.has(p.id) ? 1 : 0.45,
        }),
      );
    if (next)
      for (const p of next.pockets ?? [])
        if (p.groupId === groupId)
          preview.append(
            el('rect', {
              x: p.x - p.width / 2,
              y: p.y - p.height / 2,
              width: p.width,
              height: p.height,
              rx: p.radius,
              fill: 'none',
              stroke: '#2563eb',
              'stroke-width': 0.06,
              'stroke-dasharray': '.14 .06',
            }),
          );
    if (next)
      for (const p of next.parts.slice(source.parts.length))
        preview.append(
          el('circle', {
            cx: p.x,
            cy: p.y,
            r: p.diameter / 2,
            fill: p.color,
            stroke: '#2563eb',
            'stroke-width': 0.09,
            'stroke-dasharray': '.12 .05',
          }),
        );
  }
  function update(): void {
    candidate = null;
    $('duplicate-group-apply').disabled = true;
    const feedback = $('duplicate-group-feedback');
    feedback.classList.remove('problem');
    const rename = $('duplicate-group-rename').checked;
    const list = $('duplicate-group-labels'),
      summary = $('duplicate-group-label-summary');
    list.replaceChildren();
    list.hidden = true;
    summary.textContent = rename
      ? 'Preview available when placement is valid.'
      : 'Original component labels will be kept.';
    try {
      const dx = $('duplicate-group-x').valueAsNumber / factor(),
        dy = $('duplicate-group-y').valueAsNumber / factor();
      const next = duplicateGroup(
        source,
        group.id,
        groupId,
        $('duplicate-group-name').value,
        newIds,
        dx,
        dy,
        rename,
      );
      for (const [i, copied] of next.parts.slice(source.parts.length).entries()) {
        const old = source.parts.find((p) => p.id === group.members[i]);
        if (old && old.label !== copied.label) {
          const item = document.createElement('li');
          item.textContent = old.label + ' → ' + copied.label;
          list.append(item);
        }
      }
      list.hidden = !list.childElementCount;
      summary.textContent = list.childElementCount
        ? list.childElementCount + ' component label(s) will be renamed.'
        : rename
          ? 'No matching player prefixes to rename.'
          : 'Original component labels will be kept.';
      const warnings = inspectDesign(next);
      const underside = undersideProjection(next);
      const combined = [
        ...warnings,
        ...underside.warnings,
        ...machiningProjection(next).warnings,
        ...plateProjection(next).warnings,
      ];
      feedback.textContent = combined.length
        ? combined.slice(0, 5).join(' ') +
          (combined.length > 5 ? ' Additional conflicts: ' + (combined.length - 5) + '.' : '')
        : 'Copy fits the panel; no projected conflicts detected in known geometry.';
      feedback.textContent += ' Full installed clearance remains unverified.';
      feedback.classList.toggle('problem', combined.length > 0);
      candidate = next;
      $('duplicate-group-apply').disabled = false;
    } catch (e) {
      feedback.textContent = errorMessage(e);
      feedback.classList.add('problem');
    }
    draw(candidate);
  }
  for (const field of ['duplicate-group-name', 'duplicate-group-x', 'duplicate-group-y'] as const)
    $(field).addEventListener('input', update, options);
  $('duplicate-group-rename').addEventListener('change', update, options);
  $('duplicate-group-apply').addEventListener(
    'click',
    () => {
      if (!candidate) return;
      if (getDesign() !== source || currentGroup()?.id !== group.id) {
        $('duplicate-group-feedback').textContent =
          'Design or selection changed. Close and reopen.';
        $('duplicate-group-apply').disabled = true;
        return;
      }
      const first = newIds[0];
      if (!first) return;
      const next = candidate;
      dialog.close('apply');
      commitCopy(next, groupId, first);
    },
    options,
  );
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  update();
  showDialog(dialog);
}
