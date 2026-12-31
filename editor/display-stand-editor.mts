import type { Cabinet } from './cabinet-model.mjs';
import { showConfirmation } from './confirmation.mjs';
import { choiceField, fieldGrid as fields } from './desktop-dom.mjs';
import { standGeometry } from './display-stand-geometry.mjs';
import {
  blankDisplayStand,
  exampleAttachedStand,
  exampleFloorStand,
  standEvidenceMissing,
  switchStandArrangement,
  type DisplayStand,
  type DisplayStandArrangement,
  type DisplayStandSourceKind,
} from './display-stand-model.mjs';
import { $, showDialog, shown, units } from './dom.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import type { Display } from './equipment-model.mjs';

export type DisplaySupportMode = 'cabinet' | 'freestanding' | 'floor' | 'attached';

export interface StandEditorContext {
  cabinet: () => Cabinet;
  display: Display;
  open: Set<string>;
  amount: (
    title: string,
    value: number | null,
    change: (n: number | null) => void,
    raw?: boolean,
  ) => HTMLLabelElement;
  note: (
    title: string,
    value: string,
    change: (text: string) => void,
    max?: number,
    placeholder?: string,
    wrap?: boolean,
  ) => HTMLLabelElement;
  details: (title: string, ...items: HTMLElement[]) => HTMLDetailsElement;
  save: (field?: boolean) => void;
  fallback: () => HTMLElement;
}

export interface StandSection {
  nodes: HTMLElement[];
  update: (cabinet?: Cabinet) => void;
}

const SUPPORT_CHOICES: readonly (readonly [DisplaySupportMode, string])[] = [
  ['cabinet', 'Cabinet-mounted'],
  ['freestanding', 'Freestanding target (room position only)'],
  ['floor', 'Separate floor stand (rear stand)'],
  ['attached', 'Pedestal-attached upright (bolted to rear)'],
];

const KIND_CHOICES: readonly (readonly [DisplayStandSourceKind, string])[] = [
  ['example', 'Example reference'],
  ['purchased', 'Purchased assembly'],
  ['custom', 'Custom measured'],
];

const POST_CHOICES: readonly (readonly ['1' | '2', string])[] = [
  ['1', '1 post'],
  ['2', '2 paired posts'],
];

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function button(label: string, run: () => void) {
  const b = node('button', label);
  b.type = 'button';
  b.onclick = run;
  return b;
}

function row(...items: HTMLElement[]) {
  const bar = node('div');
  bar.className = 'eq-row';
  bar.append(...items);
  return bar;
}

function currentSupportMode(d: Display): DisplaySupportMode {
  if (!d.external) return 'cabinet';
  if (!d.stand) return 'freestanding';
  return d.stand.arrangement;
}

function hasStandData(stand: DisplayStand): boolean {
  return canonicalJson(stand) !== canonicalJson(blankDisplayStand(stand.arrangement));
}

function dist(n: number | null): string {
  return n === null ? 'unknown' : shown(n) + ' ' + units();
}

function examplePreview(arrangement: DisplayStandArrangement, stand: DisplayStand): string {
  return arrangement === 'floor'
    ? 'Illustrative floor stand: setback ' +
        dist(stand.setback) +
        ', post height ' +
        dist(stand.postHeight) +
        ' above room floor, floor base ' +
        dist(stand.baseWidth) +
        ' × ' +
        dist(stand.baseDepth) +
        '.'
    : 'Illustrative attached upright: setback ' +
        dist(stand.setback) +
        ', ' +
        (stand.postCount === 2 ? '2 paired posts' : '1 post') +
        ', post height ' +
        dist(stand.postHeight) +
        ' above attachment bottom, rear plate ' +
        dist(stand.attachWidth) +
        ' × ' +
        dist(stand.attachHeight) +
        '.';
}

function missingSummary(missing: string[]): string {
  if (!missing.length) return 'Stand geometry complete';
  if (missing.length <= 3) return 'Missing geometry: ' + missing.join(', ');
  return (
    'Missing geometry (' +
    missing.length +
    '): ' +
    missing.slice(0, 3).join(', ') +
    ' + ' +
    (missing.length - 3) +
    ' more'
  );
}

function supportFocus(fallback: () => HTMLElement): HTMLElement {
  return document.getElementById('eq-display-support') ?? fallback();
}

function confirmStand(
  title: string,
  details: string,
  acceptLabel: string,
  apply: () => void,
  fallback: () => HTMLElement,
  onCancel?: () => void,
) {
  const prior = document.querySelector<HTMLDialogElement>('#eq-stand-dialog');
  if (prior?.open) return;
  prior?.remove();
  const dialog = node('dialog');
  dialog.id = 'eq-stand-dialog';
  dialog.className = 'cab-dialog';
  const heading = node('h1', title);
  heading.id = 'eq-stand-heading';
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(heading, node('p', details));
  $('workspace').append(dialog);
  let settled = false;
  const finishCancel = () => {
    if (settled) return;
    settled = true;
    onCancel?.();
  };
  dialog.addEventListener('close', finishCancel, { once: true });
  showConfirmation(dialog, {
    confirmId: 'eq-stand-confirm',
    cancelId: 'eq-stand-cancel',
    label: acceptLabel,
    validate: () => {
      settled = true;
      return true;
    },
    apply,
    fallback,
  });
  const cancelBtn = dialog.querySelector<HTMLButtonElement>('#eq-stand-cancel');
  if (cancelBtn) {
    const closeDialog = cancelBtn.onclick;
    cancelBtn.onclick = (event) => {
      finishCancel();
      closeDialog?.call(cancelBtn, event);
    };
  }
}

function chooseStandStart(
  cabinet: Cabinet,
  arrangement: DisplayStandArrangement,
  apply: (stand: DisplayStand) => void,
  fallback: () => HTMLElement,
  onCancel?: () => void,
) {
  const prior = document.querySelector<HTMLDialogElement>('#eq-stand-dialog');
  if (prior?.open) return;
  prior?.remove();
  const trigger = document.activeElement;
  const example =
    arrangement === 'floor' ? exampleFloorStand(cabinet) : exampleAttachedStand(cabinet);
  const dialog = node('dialog');
  dialog.id = 'eq-stand-dialog';
  dialog.className = 'cab-dialog';
  const heading = node(
    'h1',
    arrangement === 'floor' ? 'Add separate floor stand' : 'Add pedestal-attached upright',
  );
  heading.id = 'eq-stand-heading';
  const body = node(
    'p',
    examplePreview(arrangement, example) +
      ' Choose Use worked example for editable starting geometry, or Start blank to enter your own measurements. ' +
      'All VESA, fastener, load rating, stand mass and stability fields stay blank until verified. ' +
      'Display dimensions, bezel and controls stay unchanged. Undo restores the previous setup.',
  );
  const actions = node('div');
  actions.className = 'actions layout-dialog-actions';
  let settled = false;
  const finishCancel = () => {
    if (settled) return;
    settled = true;
    onCancel?.();
  };
  const cancel = button('Cancel', () => {
    finishCancel();
    dialog.close();
  });
  cancel.id = 'eq-stand-cancel';
  const blank = button('Start blank', () => {
    if (!dialog.open) return;
    settled = true;
    dialog.close();
    apply(blankDisplayStand(arrangement));
  });
  blank.id = 'eq-stand-blank';
  const worked = button('Use worked example', () => {
    if (!dialog.open) return;
    settled = true;
    dialog.close();
    apply(example);
  });
  worked.id = 'eq-stand-example';
  worked.className = 'primary';
  actions.append(cancel, blank, worked);
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(heading, body, actions);
  dialog.onclose = () => {
    dialog.remove();
    finishCancel();
    if (document.activeElement !== document.body) return;
    if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    if (document.activeElement === document.body) fallback().focus();
  };
  $('workspace').append(dialog);
  showDialog(dialog);
  cancel.focus();
}

export function inspectStandSection(role: string, name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('base')) return 'Floor base footprint';
  if (lower.includes('attachment')) return 'Pedestal attachment';
  if (role === 'bracket' || lower.includes('bracket') || lower.includes('crossbar'))
    return 'Bracket & crossbar';
  if (
    role === 'space' ||
    lower.includes('cable') ||
    lower.includes('cover') ||
    lower.includes('service')
  )
    return 'Cable cover & rear service';
  return 'Position & posts';
}

export function displayStandSection(ctx: StandEditorContext): StandSection {
  const d = ctx.display;
  const mode = currentSupportMode(d);
  const focusReturn = () => supportFocus(ctx.fallback);

  let supportSelect: HTMLSelectElement | null = null;
  const restoreSelect = () => {
    if (supportSelect) supportSelect.value = mode;
  };

  const supportField = choiceField(
    'eq-display-support',
    'Display support',
    SUPPORT_CHOICES,
    mode,
    (next) => {
      if (next === mode) return;
      supportSelect?.focus({ preventScroll: true });
      const expected = ctx.cabinet();
      const stillCurrent = () => ctx.cabinet() === expected;

      if (next === 'floor' || next === 'attached') {
        if (!d.stand) {
          chooseStandStart(
            expected,
            next,
            (stand) => {
              if (!stillCurrent()) return;
              d.external = true;
              d.stand = stand;
              ctx.open.add('Support type & source');
              ctx.open.add('Position & posts');
              ctx.save();
            },
            focusReturn,
            restoreSelect,
          );
          return;
        }
        const toAttached = next === 'attached';
        confirmStand(
          toAttached ? 'Switch to pedestal-attached upright?' : 'Switch to separate floor stand?',
          (toAttached
            ? 'Clears floor base footprint measurements (base width, depth, height and front foot reach). Post height origin changes from Above room floor to Above attachment bottom (shell base Z = 0). '
            : 'Clears pedestal attachment measurements and attachment fasteners (plate width, height, depth, bottom above shell base and attachment fasteners). Post height origin changes from Above attachment bottom to Above room floor. ') +
            'Preserves display housing, bezel, controls, shared post, bracket and cable fields, and VESA, display fastener, load, mass and stability evidence. Undo restores the previous stand.',
          toAttached ? 'Switch to attached upright' : 'Switch to floor stand',
          () => {
            if (!stillCurrent() || !d.stand) return;
            d.external = true;
            d.stand = switchStandArrangement(d.stand, next);
            ctx.open.add(toAttached ? 'Pedestal attachment' : 'Floor base footprint');
            ctx.save();
          },
          focusReturn,
          restoreSelect,
        );
        return;
      }

      if (next === 'freestanding') {
        const apply = () => {
          if (!stillCurrent()) return;
          d.external = true;
          delete d.stand;
          ctx.save();
        };
        if (d.stand && hasStandData(d.stand)) {
          confirmStand(
            'Remove display stand?',
            'This removes the rear display stand measurements and stand evidence and keeps the screen as a freestanding room target. Display dimensions, bezel and controls stay unchanged. Undo restores the stand.',
            'Remove stand',
            apply,
            focusReturn,
            restoreSelect,
          );
          return;
        }
        apply();
        return;
      }

      const apply = () => {
        if (!stillCurrent()) return;
        delete d.external;
        delete d.stand;
        ctx.save();
      };
      if (d.stand && hasStandData(d.stand)) {
        confirmStand(
          'Switch to cabinet-mounted display?',
          'This removes the rear display stand measurements and stand evidence and mounts the display inside the cabinet envelope. Display dimensions, bezel and controls stay unchanged. Undo restores the stand.',
          'Switch to cabinet-mounted',
          apply,
          focusReturn,
          restoreSelect,
        );
        return;
      }
      apply();
    },
  );
  supportSelect = supportField.control instanceof HTMLSelectElement ? supportField.control : null;

  const items: HTMLElement[] = [node('h2', 'Display support'), supportField];

  if (mode === 'freestanding') {
    items.push(
      node(
        'p',
        'The screen travels separately. Check its stand, cables and handling on site, or select a rear stand above.',
      ),
    );
    return { nodes: items, update: () => undefined };
  }

  const stand = d.stand;
  if (!stand) return { nodes: items, update: () => undefined };

  const attached = stand.arrangement === 'attached';
  const unit = units();

  items.push(
    node(
      'p',
      attached
        ? 'Pedestal-attached upright bolted to shell rear Y = 0. The screen travels separately while the upright stays with the cabinet.'
        : 'Separate floor stand behind shell rear Y = 0. The screen and floor stand travel separately from the cabinet.',
    ),
  );

  const standSummary = node('p');
  standSummary.id = 'eq-stand-summary';
  const evidenceSummary = node('p');

  function updateStatus(doc?: Cabinet) {
    const activeDisplay = doc?.equipment?.display ?? d;
    const activeStand = activeDisplay.stand;
    if (!activeStand) return;
    const base = doc ?? ctx.cabinet();
    const preview: Cabinet =
      doc ?? (base.equipment ? { ...base, equipment: { ...base.equipment, display: d } } : base);
    const sg = standGeometry(preview);
    const missingEvidence = standEvidenceMissing(activeStand);
    const parts: string[] = [
      activeStand.kind === 'example'
        ? 'Example reference (unmeasured)'
        : activeStand.kind === 'purchased'
          ? 'Purchased assembly'
          : 'Custom measured',
      missingSummary(sg.missing),
      missingEvidence.length
        ? missingEvidence.length + ' evidence items unverified'
        : 'Stand evidence entered',
    ];
    standSummary.textContent = parts.join(' · ');
    standSummary.classList.toggle('eq-stand-warn', sg.incomplete || missingEvidence.length > 0);
    if (missingEvidence.length) {
      evidenceSummary.textContent =
        'Unverified (' + missingEvidence.length + '): ' + missingEvidence.join(' · ') + '.';
      evidenceSummary.classList.add('eq-stand-warn');
    } else {
      evidenceSummary.textContent =
        'All stand mounting evidence entered. Verify physical fit, fasteners and tip stability before building.';
      evidenceSummary.classList.remove('eq-stand-warn');
    }
  }
  updateStatus();
  items.push(standSummary);

  const standAmount = (
    title: string,
    value: number | null,
    change: (n: number | null) => void,
    raw = false,
  ) =>
    ctx.amount(
      title,
      value,
      (n) => {
        change(n);
        updateStatus();
      },
      raw,
    );
  const standNote = (title: string, value: string, change: (text: string) => void) =>
    ctx.note(title, value, (text) => {
      change(text);
      updateStatus();
    });

  function applyExample(arrangement: DisplayStandArrangement) {
    const expected = ctx.cabinet();
    const example =
      arrangement === 'floor' ? exampleFloorStand(expected) : exampleAttachedStand(expected);
    const run = () => {
      if (ctx.cabinet() !== expected) return;
      d.external = true;
      d.stand = example;
      ctx.open.add('Support type & source');
      ctx.open.add('Position & posts');
      ctx.save();
    };
    const current = d.stand;
    if (current && hasStandData(current)) {
      const switching = current.arrangement !== arrangement;
      const switchNotice = switching
        ? arrangement === 'attached'
          ? ' This switches from separate floor stand to pedestal-attached upright, clears floor base footprint measurements,'
          : ' This switches from pedestal-attached upright to separate floor stand, clears pedestal attachment measurements and attachment fasteners,'
        : ' This';
      confirmStand(
        arrangement === 'floor' ? 'Load floor stand example?' : 'Load attached upright example?',
        examplePreview(arrangement, example) +
          switchNotice +
          ' replaces the current stand dimensions and clears stand mounting evidence (VESA, fasteners, load rating, stand mass and stability note). Display dimensions, bezel and controls stay unchanged. Undo restores the previous setup.',
        arrangement === 'floor' ? 'Load floor example' : 'Load attached example',
        run,
        focusReturn,
      );
      return;
    }
    run();
  }

  function resetStand() {
    const current = d.stand;
    if (!current) return;
    const expected = ctx.cabinet();
    const arrangement = current.arrangement;
    const run = () => {
      if (ctx.cabinet() !== expected) return;
      d.external = true;
      d.stand = blankDisplayStand(arrangement);
      ctx.save();
    };
    if (hasStandData(current)) {
      confirmStand(
        'Reset stand fields?',
        'This clears all stand measurements, source notes and stand mounting evidence back to blank (unknown). Display dimensions, bezel and controls stay unchanged. Undo restores the previous setup.',
        'Reset stand',
        run,
        focusReturn,
      );
      return;
    }
    run();
  }

  function removeStand() {
    const current = d.stand;
    if (!current) return;
    const expected = ctx.cabinet();
    const run = () => {
      if (ctx.cabinet() !== expected) return;
      d.external = true;
      delete d.stand;
      ctx.save();
    };
    if (hasStandData(current)) {
      confirmStand(
        'Remove display stand?',
        'This removes the rear display stand measurements and stand evidence and keeps the screen as a freestanding room target. Display dimensions, bezel and controls stay unchanged. Undo restores the stand.',
        'Remove stand',
        run,
        focusReturn,
      );
      return;
    }
    run();
  }

  const postOrigin = node(
    'p',
    (attached
      ? 'Behind shell rear Y = 0 · Positive horizontal offset shifts right · Above shell base Z = 0 · Post height: Above attachment bottom'
      : 'Behind shell rear Y = 0 · Positive horizontal offset shifts right · From room floor · Post height: Above room floor') +
      ' (' +
      unit +
      ').',
  );
  postOrigin.id = 'eq-stand-post-origin';
  const offsetField = standAmount(
    'Horizontal offset from screen',
    stand.offsetX,
    (n) => (stand.offsetX = n),
  );
  offsetField.control?.setAttribute('aria-describedby', postOrigin.id);
  const postHeightField = standAmount(
    'Post height',
    stand.postHeight,
    (n) => (stand.postHeight = n),
  );
  postHeightField.control?.setAttribute('aria-describedby', postOrigin.id);

  items.push(
    ctx.details(
      'Support type & source',
      choiceField('eq-stand-kind', 'Source kind', KIND_CHOICES, stand.kind, (kind) => {
        stand.kind = kind;
        ctx.save();
      }),
      standNote('Source note', stand.source, (text) => (stand.source = text)),
      choiceField(
        'eq-stand-posts',
        'Post count',
        POST_CHOICES,
        stand.postCount === 2 ? '2' : '1',
        (count) => {
          stand.postCount = count === '2' ? 2 : 1;
          if (stand.postCount === 1) stand.postSpacing = null;
          ctx.save();
        },
      ),
      row(
        button('Load floor example', () => applyExample('floor')),
        button('Load attached example', () => applyExample('attached')),
      ),
      row(
        button('Reset stand fields', resetStand),
        button('Remove stand (keep room target)', removeStand),
      ),
    ),
    ctx.details(
      'Position & posts',
      postOrigin,
      fields(
        standAmount('Setback behind shell rear', stand.setback, (n) => (stand.setback = n)),
        offsetField,
        ...(stand.postCount === 2
          ? [standAmount('Post spacing', stand.postSpacing, (n) => (stand.postSpacing = n))]
          : []),
        standAmount('Post width', stand.postWidth, (n) => (stand.postWidth = n)),
        standAmount('Post depth', stand.postDepth, (n) => (stand.postDepth = n)),
        postHeightField,
      ),
    ),
    attached
      ? ctx.details(
          'Pedestal attachment',
          node(
            'p',
            'Bolted to shell rear Y = 0 · Bottom measured above shell base Z = 0 (' +
              unit +
              '). Record attachment fasteners separately from example geometry.',
          ),
          fields(
            standAmount(
              'Attachment plate width',
              stand.attachWidth,
              (n) => (stand.attachWidth = n),
            ),
            standAmount('Attachment height', stand.attachHeight, (n) => (stand.attachHeight = n)),
            standAmount('Attachment depth', stand.attachDepth, (n) => (stand.attachDepth = n)),
            standAmount(
              'Bottom above shell base',
              stand.attachBottom,
              (n) => (stand.attachBottom = n),
            ),
          ),
          standNote(
            'Attachment fasteners',
            stand.attachFasteners,
            (text) => (stand.attachFasteners = text),
          ),
        )
      : ctx.details(
          'Floor base footprint',
          node(
            'p',
            'From room floor · Front foot reach is forward of the post front face (' + unit + ').',
          ),
          fields(
            standAmount('Base width', stand.baseWidth, (n) => (stand.baseWidth = n)),
            standAmount('Base depth', stand.baseDepth, (n) => (stand.baseDepth = n)),
            standAmount('Base height', stand.baseHeight, (n) => (stand.baseHeight = n)),
            standAmount(
              'Front foot reach forward of post',
              stand.baseFrontOffset,
              (n) => (stand.baseFrontOffset = n),
            ),
          ),
        ),
    ctx.details(
      'Bracket & crossbar',
      node('p', 'Behind display housing · Dimensions in ' + unit + '.'),
      fields(
        standAmount('Bracket width', stand.bracketWidth, (n) => (stand.bracketWidth = n)),
        standAmount('Bracket height', stand.bracketHeight, (n) => (stand.bracketHeight = n)),
        standAmount('Bracket depth', stand.bracketDepth, (n) => (stand.bracketDepth = n)),
      ),
    ),
    ctx.details(
      'Cable cover & rear service',
      node(
        'p',
        'Non-structural cable cover — not a load-bearing connection. Measured behind shell rear Y = 0 (' +
          unit +
          ').',
      ),
      fields(
        standAmount('Cable cover width', stand.coverWidth, (n) => (stand.coverWidth = n)),
        standAmount('Cable cover height', stand.coverHeight, (n) => (stand.coverHeight = n)),
        standAmount('Cable cover depth', stand.coverDepth, (n) => (stand.coverDepth = n)),
        standAmount(
          'Post cable channel width',
          stand.channelWidth,
          (n) => (stand.channelWidth = n),
        ),
        standAmount(
          'Post cable channel depth',
          stand.channelDepth,
          (n) => (stand.channelDepth = n),
        ),
        standAmount('Minimum cable bend', stand.cableBend, (n) => (stand.cableBend = n)),
        standAmount('Rear service depth', stand.rearService, (n) => (stand.rearService = n)),
      ),
    ),
    ctx.details(
      'Measured mounting evidence',
      node(
        'p',
        'Measured mounting evidence is separate from example geometry. VESA dimensions in ' +
          unit +
          '; rated load and stand mass in kg.',
      ),
      evidenceSummary,
      fields(
        standAmount('VESA width', stand.vesaWidth, (n) => (stand.vesaWidth = n)),
        standAmount('VESA height', stand.vesaHeight, (n) => (stand.vesaHeight = n)),
        standAmount(
          'Rated display load (kg)',
          stand.loadRatingKg,
          (n) => (stand.loadRatingKg = n),
          true,
        ),
        standAmount('Stand mass (kg)', stand.standMassKg, (n) => (stand.standMassKg = n), true),
      ),
      standNote('Display fasteners', stand.fasteners, (text) => (stand.fasteners = text)),
      standNote(
        'Stability & anchorage note',
        stand.stabilityNote,
        (text) => (stand.stabilityNote = text),
      ),
    ),
  );

  return { nodes: items, update: updateStatus };
}
