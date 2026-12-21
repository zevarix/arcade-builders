import {
  CONSOLES,
  CONSOLE_ARRANGEMENTS,
  createConsoleStarter,
  applyConsoleGroup,
  consoleActionRoles,
  LEVERLESS_SOURCE,
  createLeverlessStarter,
  leverlessArrangements,
} from './console-presets.mjs';
import {
  groupActionButtons,
  inspectDesign,
  machiningProjection,
  plateProjection,
} from '../model.mjs';
import type { Design } from '../model.mjs';
import { GROUP_LAYOUTS, groupImpact } from '../layout-model.mjs';
import { svgDocument } from '../svg-model.mjs';
import { showDialog, $, errorMessage, shown, units } from './dom.mjs';

type OscModule = typeof import('./osc-layouts.mjs');
const OSC_GROUP_CHOICES = [
  ['osc:flatbox-rev5', 'OSC: Flatbox Rev 5 (24 mm Vewlix)'],
  ['osc:open-core0-v2', 'OSC: Open_Core0 v2.0 (24 mm Sega P2)'],
  ['osc:open-core0-wasd-v2', 'OSC: Open_Core0 WASD v2.0 (angled 1U)'],
  ['osc:open-core0-mixup', 'OSC: Open_Core0 MIXUP (24 mm Sega P2)'],
] as const;

interface Actions {
  getDesign: () => Design;
  commit: (design: Design, replace: boolean) => void;
  safe: (action: () => void) => void;
}

export async function openConsolePresetDialog({ getDesign, commit, safe }: Actions): Promise<void> {
  if (document.getElementById('console-preset-dialog')) return;
  const source = getDesign();
  const groups = source.groups.filter((g) => groupActionButtons(source, g.id).length === 8);
  const imageData = source.panelImage
    ? await (
        await import('./image-assets.mjs')
      )
        .resolveImage(source.panelImage)
        .catch(() => undefined)
    : undefined;
  if (document.getElementById('console-preset-dialog')) return;
  if (getDesign() !== source) throw Error('Design changed. Reopen console presets.');
  const dialog = document.createElement('dialog');
  dialog.id = 'console-preset-dialog';
  dialog.setAttribute('aria-labelledby', 'console-title');
  const heading = document.createElement('div'),
    title = document.createElement('h1'),
    hint = document.createElement('p');
  heading.className = 'layout-dialog-heading';
  title.id = 'console-title';
  title.textContent = 'Console & leverless presets';
  hint.className = 'group-hint';
  hint.textContent =
    'Plan an arcade-style controller. These are digital control conventions, not certified console hardware, wiring or firmware mappings.';
  heading.append(title, hint);
  const fields = document.createElement('div');
  fields.className = 'fields layout-spacing';
  function select(label: string, id: string, choices: readonly (readonly [string, string])[]) {
    const wrap = document.createElement('label'),
      control = document.createElement('select');
    control.id = id;
    for (const [value, caption] of choices) control.add(new Option(caption, value));
    wrap.append(label, control);
    fields.append(wrap);
    return { wrap, control };
  }
  function check(label: string, id: string, value: boolean) {
    const wrap = document.createElement('label'),
      control = document.createElement('input');
    wrap.className = 'check';
    control.type = 'checkbox';
    control.id = id;
    control.checked = value;
    wrap.append(control, ' ' + label);
    fields.append(wrap);
    return { wrap, control };
  }
  const mode = select('Apply to', 'console-mode', [
    ['starter', 'New console controller'],
    ['leverless', 'New leverless controller'],
    ['osc', 'OpenStickCommunity board'],
    ['group', 'Existing eight-button group'],
  ]);
  const groupOption = Array.from(mode.control.options).find((option) => option.value === 'group');
  if (groupOption && !groups.length) groupOption.disabled = true;
  const oscBoard = select('Board layout', 'osc-board', []);
  const platform = select(
    'Console',
    'console-platform',
    CONSOLES.map((c) => [c.id, c.label]),
  );
  const player = select('Players', 'console-players', [
    ['1', 'One player'],
    ['2', 'Two players'],
  ]);
  const actionCount = select('Action buttons per player', 'leverless-count', [
    ['6', 'Six'],
    ['8', 'Eight'],
  ]);
  actionCount.control.value = '8';
  const group = select(
    'Action-button group',
    'console-group',
    groups.map((g) => [g.id, g.label]),
  );
  const arrangement = select('Physical arrangement', 'console-arrangement', []);
  const legends = check('Console legends', 'console-legends', true);
  const colors = check('Recommended face colors', 'console-colors', true);
  const artwork = check('Showcase artwork', 'console-artwork', true);
  const scope = document.createElement('p');
  scope.className = 'group-hint';
  scope.dataset['presetImpact'] = 'true';
  scope.setAttribute('role', 'status');
  const current = [
    source.title ?? 'Untitled layout',
    shown(source.panel.width) + ' × ' + shown(source.panel.depth) + ' ' + units(),
    source.parts.length + ' controls',
    source.groups.length + (source.groups.length === 1 ? ' group' : ' groups'),
    source.parts.some((p) => p.hardwareProfileId ?? p.deckReference) && 'hardware references',
    source.panelPattern && 'band pattern',
    source.panelImage && 'panel image',
    source.decals?.length && 'decals',
    source.pockets?.length && 'pockets',
    source.clearances && 'custom clearances',
  ]
    .filter(Boolean)
    .join(' · ');
  const sourceNote = document.createElement('p'),
    reference = document.createElement('a');
  sourceNote.className = 'group-hint';
  reference.target = '_blank';
  reference.rel = 'noopener noreferrer';
  reference.textContent = 'Controller convention reference';
  const preview = document.createElement('div'),
    image = document.createElement('img');
  preview.className = 'layout-preview';
  image.alt = 'Measured console preset preview';
  preview.append(image);
  const summary = document.createElement('p'),
    feedback = document.createElement('p');
  summary.dataset['consoleSummary'] = 'true';
  summary.className = 'group-hint';
  feedback.className = 'layout-feedback';
  feedback.setAttribute('role', 'status');
  const mapping = document.createElement('ol'),
    mappingDetails = document.createElement('details'),
    mappingTitle = document.createElement('summary');
  mapping.dataset['consoleMapping'] = 'true';
  const copyNote = document.createElement('p');
  copyNote.className = 'group-hint';
  copyNote.setAttribute('role', 'status');
  mappingDetails.append(mappingTitle, copyNote, mapping);
  mappingDetails.open = true;
  let candidate: Design | undefined,
    previewUrl: string | undefined,
    oscMod: OscModule | undefined,
    oscLoading: Promise<void> | undefined;
  function loadOsc(): void {
    if (oscMod || oscLoading) return;
    oscLoading = import('./osc-layouts.mjs')
      .then((m) => {
        oscMod = m;
        oscBoard.control.replaceChildren(...m.OSC_BOARDS.map((b) => new Option(b.name, b.id)));
        if (dialog.isConnected) refresh();
      })
      .catch((error: unknown) => {
        oscLoading = undefined;
        if (!dialog.isConnected) return;
        feedback.classList.add('problem');
        feedback.textContent = errorMessage(error);
      });
  }
  function release(): void {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  }
  function button(label: string, action: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', action);
    return b;
  }
  function addColor(row: HTMLLIElement, hex: string) {
    const value = document.createElement('code');
    value.textContent = hex;
    const swatch = button('', () => void copy());
    swatch.className = 'copy-color';
    swatch.style.setProperty('--swatch', hex);
    swatch.title = 'Copy ' + hex;
    swatch.setAttribute('aria-label', swatch.title + ' for ' + row.textContent);
    row.append(swatch, value);

    async function copy() {
      try {
        await navigator.clipboard.writeText(hex);
        if (!row.isConnected) return;
        copyNote.textContent = 'Copied ' + hex + ' to the clipboard.';
        swatch.classList.add('copied');
        window.setTimeout(() => swatch.classList.remove('copied'), 1300);
      } catch {
        if (!row.isConnected) return;
        window.getSelection()?.selectAllChildren(value);
        copyNote.textContent = 'Clipboard unavailable. Copy the selected hex value manually.';
      }
    }
  }
  const cancel = button('Cancel', () => dialog.close());
  const apply = button('Use starter design', () =>
    safe(() => {
      if (!candidate || apply.disabled) return;
      if (getDesign() !== source) {
        feedback.textContent = 'Design changed. Close and reopen this preview.';
        feedback.classList.add('problem');
        apply.disabled = true;
        return;
      }
      const replace = mode.control.value !== 'group';
      const next = candidate;
      dialog.close();
      commit(next, replace);
    }),
  );
  apply.id = 'console-apply';
  apply.className = 'primary';
  const isLeverless = () => mode.control.value === 'leverless';
  const isOsc = () => mode.control.value === 'osc';
  const leverlessCount = () => (actionCount.control.value === '6' ? (6 as const) : (8 as const));
  function updateArrangements(): void {
    const existing = mode.control.value === 'group',
      leverless = isLeverless();
    const previous = arrangement.control.value;
    const initial = existing ? 'current' : leverless ? 'compact' : 'showcase';
    const options = leverless ? leverlessArrangements(leverlessCount()) : CONSOLE_ARRANGEMENTS;
    arrangement.control.replaceChildren(
      new Option(
        existing ? 'Keep current positions' : leverless ? 'Compact curved' : 'Showcase arrangement',
        initial,
      ),
    );
    for (const choice of options) arrangement.control.add(new Option(choice.label, choice.id));
    if (existing)
      for (const [id, label] of OSC_GROUP_CHOICES) arrangement.control.add(new Option(label, id));
    if (
      options.some((p) => p.id === previous) ||
      (existing && OSC_GROUP_CHOICES.some(([id]) => id === previous))
    )
      arrangement.control.value = previous;
  }
  function updateMode(): void {
    const existing = mode.control.value === 'group',
      leverless = isLeverless(),
      osc = isOsc();
    player.wrap.hidden = existing || osc;
    artwork.wrap.hidden = existing || leverless || osc;
    platform.wrap.hidden = legends.wrap.hidden = colors.wrap.hidden = leverless || osc;
    actionCount.wrap.hidden = !leverless;
    group.wrap.hidden = !existing;
    oscBoard.wrap.hidden = !osc;
    arrangement.wrap.hidden = osc;
    arrangement.control.value = '';
    updateArrangements();
    colors.control.checked = !existing;
    mappingDetails.open = !osc;
    apply.textContent = existing ? 'Apply group preset' : 'Use starter design';
    if (osc && !oscMod) loadOsc();
    refresh();
  }
  function refresh(): void {
    release();
    candidate = undefined;
    scope.textContent = '';
    apply.disabled = true;
    mapping.replaceChildren();
    copyNote.hidden = true;
    const consoleChoice = CONSOLES.find((c) => c.id === platform.control.value);
    const existing = mode.control.value === 'group',
      leverless = isLeverless(),
      osc = isOsc(),
      oscGroup = existing && arrangement.control.value.startsWith('osc:');
    if (!consoleChoice && !osc) return;
    if ((osc || oscGroup) && !oscMod) {
      feedback.classList.remove('problem');
      feedback.textContent = 'Loading OpenStickCommunity board layouts...';
      loadOsc();
      return;
    }
    const oscBoardInfo = osc
      ? oscMod?.getOscBoard(oscBoard.control.value)
      : oscGroup
        ? oscMod?.getOscBoard(arrangement.control.value.slice(4))
        : undefined;
    if (osc && !oscBoardInfo) return;
    mappingTitle.textContent = osc
      ? 'Review fixed-PCB switch centers'
      : leverless
        ? 'Review directional and action roles'
        : colors.control.checked
          ? 'Review action-button color assignments'
          : 'Review action-button assignments';
    reference.href = osc
      ? (oscBoardInfo?.sourceUrl ?? '')
      : leverless
        ? LEVERLESS_SOURCE
        : (consoleChoice?.source ?? '');
    reference.textContent = osc
      ? 'OpenStickCommunity Hardware (99a8e6f)'
      : 'Controller convention reference';
    const physical = GROUP_LAYOUTS[arrangement.control.value];
    sourceNote.textContent = osc
      ? (oscBoardInfo?.notes ?? '') +
        ' ' +
        (oscBoardInfo?.licenseNote ?? '') +
        ' Fixed-PCB layout: moving or removing switches breaks PCB alignment. '
      : leverless
        ? 'Left, Down and Right sit above a larger Up / Jump thumb button. Original measured station, not manufacturer center dimensions. 24 mm small buttons and 30 mm thumb button use documented Seimitsu references. No SOCD or input wiring implementation. '
        : (consoleChoice?.notes ?? '') + ' ';
    sourceNote.append(reference);
    const addLink = (href: string, label: string) => {
      const a = document.createElement('a');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = label;
      sourceNote.append(' · ', a);
    };
    if (osc && oscBoardInfo?.upstreamUrl)
      addLink(oscBoardInfo.upstreamUrl, 'Jfedor Flatbox Rev 5 (c940638)');
    else if (oscGroup && oscBoardInfo)
      addLink(oscBoardInfo.sourceUrl, oscBoardInfo.name + ' (99a8e6f)');
    else if (physical?.reference) addLink(physical.reference.url, 'Measured arrangement reference');
    try {
      const options = {
        platform: consoleChoice?.id ?? 'xbox',
        arrangement: arrangement.control.value,
        legends: legends.control.checked,
        colors: colors.control.checked,
      };
      const players = player.control.value === '2' ? 2 : 1;
      const next =
        osc && oscMod && oscBoardInfo
          ? oscMod.createOscStarter(oscBoardInfo.id)
          : leverless
            ? createLeverlessStarter({
                players,
                count: leverlessCount(),
                arrangement: options.arrangement,
              })
            : existing
              ? oscGroup && oscMod && oscBoardInfo
                ? applyConsoleGroup(
                    oscMod.applyOscActionGroup(source, group.control.value, oscBoardInfo.id),
                    group.control.value,
                    { ...options, arrangement: 'current' },
                  )
                : applyConsoleGroup(source, group.control.value, options)
              : createConsoleStarter({ ...options, players, artwork: artwork.control.checked });
      const unchanged = JSON.stringify(next) === JSON.stringify(source);
      if (existing) {
        const { positions, legends, colors } = groupImpact(source, next, group.control.value);
        scope.textContent =
          'Changes · Positions ' +
          positions +
          ' · Legends ' +
          legends +
          ' · Colors ' +
          colors +
          '. Assignments follow saved button order. Names, hardware and other groups stay the same.';
      } else if (unchanged) {
        scope.textContent = 'This starter matches your current design.';
      } else {
        scope.textContent =
          'Replaces ' +
          current +
          '. Undo works during this session. Save a copy to keep both designs. Local images stay on this device.';
      }
      if (osc && oscBoardInfo) {
        for (const c of oscBoardInfo.controls) {
          const li = document.createElement('li');
          li.textContent =
            c.label + ' (' + c.role + (c.holeMm === null ? ' · opening omitted' : '') + ')';
          mapping.append(li);
        }
      } else if (leverless) {
        for (const p of next.parts.filter((p) => p.id.startsWith('p1-'))) {
          const li = document.createElement('li');
          li.textContent = p.label.replace(/^P1: /, '');
          mapping.append(li);
        }
      } else {
        const roles = consoleActionRoles(options.platform);
        const targets = existing
          ? groupActionButtons(source, group.control.value)
          : groupActionButtons(next, next.groups[0]?.id ?? '');
        copyNote.hidden = !options.colors;
        copyNote.textContent = 'Select a color square to copy its hex value.';
        targets.forEach((p, i) => {
          const role = roles[i];
          if (!role) return;
          const li = document.createElement('li');
          const label = role.label.replace(/^P1: /, '');
          const name = document.createElement('span');
          name.textContent =
            (existing ? p.label + ' → ' : 'Slot ' + (i + 1) + ': ') +
            (options.legends ? label : 'Keep ' + (existing ? 'legend' : 'generic legend'));
          li.append(name);
          if (options.colors) addColor(li, role.color);
          mapping.append(li);
        });
      }
      const warnings = (d: Design) => [
        ...inspectDesign(d),
        ...machiningProjection(d).warnings,
        ...plateProjection(d).warnings,
      ];
      const prior = existing ? new Set(warnings(source)) : new Set<string>();
      const added = warnings(next).filter((w) => !prior.has(w));
      previewUrl = URL.createObjectURL(
        new Blob([svgDocument(next, 'layout', [], existing ? imageData : undefined)], {
          type: 'image/svg+xml',
        }),
      );
      image.src = previewUrl;
      image.hidden = false;
      summary.textContent =
        shown(next.panel.width) +
        ' × ' +
        shown(next.panel.depth) +
        ' ' +
        units() +
        ' · ' +
        next.parts.length +
        ' controls · ' +
        next.groups.length +
        (next.groups.length === 1 ? ' group' : ' groups');
      const missing = existing && source.panelImage && !imageData;
      feedback.classList.toggle('problem', added.length > 0 || Boolean(missing));
      feedback.textContent = added.length
        ? 'This preview introduces ' +
          added.length +
          ' geometry warning(s): ' +
          added[0] +
          '. Choose a different arrangement.'
        : (unchanged ? 'No changes selected.' : 'Preview ready. Review before applying.') +
          (missing ? ' Local image missing; preview omits it.' : '');
      if (!added.length && !unchanged) {
        candidate = next;
        apply.disabled = false;
      }
    } catch (error) {
      image.hidden = true;
      image.removeAttribute('src');
      summary.textContent = 'No valid preview.';
      feedback.classList.add('problem');
      feedback.textContent = errorMessage(error);
    }
  }
  const actions = document.createElement('div');
  actions.className = 'actions layout-dialog-actions';
  actions.append(cancel, apply);
  dialog.append(
    heading,
    fields,
    scope,
    sourceNote,
    preview,
    summary,
    mappingDetails,
    feedback,
    actions,
  );
  $('workspace').append(dialog);
  mode.control.addEventListener('change', updateMode);
  fields.addEventListener('change', (event) => {
    if (event.target === mode.control) return;
    if (event.target === actionCount.control) updateArrangements();
    refresh();
  });
  dialog.addEventListener(
    'close',
    () => {
      release();
      dialog.remove();
      $('console-presets').focus();
    },
    { once: true },
  );
  updateMode();
  showDialog(dialog);
}
