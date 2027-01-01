import { outlineCore } from '../model.mjs';
import { customLayer } from './cabinet-geometry.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { showConfirmation } from './confirmation.mjs';
import { $, errorMessage, loadStyles, readout, setDialogBusy, showDialog } from './dom.mjs';
import { button, node } from './legend-elements.mjs';
import {
  applyDeckMachiningDraft,
  controlHardwareOptions,
  deckControlKey,
  deckMachiningPlan,
  deckMachiningTarget,
  extractDeckMachiningDraft,
  machiningFromHardware,
  resolveControlHardware,
  type ControlHardwareRef,
  type ControlMachining,
  type ControlMachiningProvenance,
  type ControlMachiningState,
  type ControlMountHole,
  type DeckConflict,
  type DeckMachiningControlPlan,
  type DeckMachiningDraft,
  type DeckMachiningPlan,
  type DeckMachiningPlanOptions,
  type DeckPocket,
} from './machining-deck-model.mjs';
import { validateControlMachining, validateDeckPockets } from './machining-deck-schema.mjs';
import { renderSectionSvg, renderTopSvg } from './machining-deck-drawing.mjs';
import { machiningMeasure } from './machining-model.mjs';
import { panelMargin } from './outline-clearance.mjs';
import type { Unit } from './plan-document.mjs';

export interface DeckMachiningHooks {
  conflicts?: (c: Cabinet) => DeckConflict[];
  plan?: (
    c: Cabinet,
    unit: Unit,
    extra: DeckConflict[],
    resolve?: DeckMachiningPlanOptions['resolve'],
  ) => DeckMachiningPlan | null;
  fullChecks?: boolean;
  exportDxf?: (c: Cabinet, unit: Unit) => void | Promise<void>;
  printSchedule?: (c: Cabinet, unit: Unit) => void | Promise<void>;
}

export interface DeckMachiningCallbacks {
  save: (next: Cabinet) => Promise<void> | void;
  hooks?: DeckMachiningHooks;
}

interface PreviewStage {
  choice: string;
  mode: 'variant' | 'manual' | 'clear';
  machining: ControlMachining | undefined;
  label: string;
  replacesCustom: boolean;
}

interface UnitField {
  input: HTMLInputElement;
  holder: HTMLLabelElement;
  raw: () => number | null;
  set: (v: number | null) => void;
  bad: () => boolean;
  sync: () => void;
}

const MM = 25.4;
const STATES: Record<ControlMachiningState, string> = {
  measured: 'Measured',
  incomplete: 'Incomplete',
  conflict: 'Conflict',
  unmeasured: 'Unmeasured',
};
const PROVENANCE: Record<ControlMachiningProvenance, string> = {
  none: 'Unmeasured',
  variant: 'Catalog variant',
  manual: 'Manual measurement',
  'variant+manual': 'Variant + manual edits',
};

let styled = false;

const hwKey = (ref: ControlHardwareRef) => ref.catalog + ':' + ref.id;
const fmtInput = (raw: number | null, factor: number) =>
  raw === null ? '' : String(Number((raw * factor).toPrecision(12)));
const fieldWrap = (title: string, control: HTMLElement) => {
  const l = node('label', 'mc-field');
  l.append(node('span', '', title), control);
  return l;
};
const badge = (state: ControlMachiningState, text = STATES[state]) =>
  node('span', 'dm-badge dm-state-' + state, text);
const byId = <T extends HTMLElement>(elNode: T, id: string) => {
  elNode.id = id;
  return elNode;
};
const idBtn = (id: string, label: string, fn: () => void, cls?: string) =>
  byId(button(label, fn, cls), id);

function parseHwKey(value: string): ControlHardwareRef | null {
  const i = value.indexOf(':');
  if (i <= 0) return null;
  const catalog = value.slice(0, i);
  const id = value.slice(i + 1);
  return (catalog === 'button' || catalog === 'lever' || catalog === 'deck') && id
    ? { catalog, id }
    : null;
}

function makeSelect(id: string, opts: readonly (readonly [string, string])[] = []) {
  const s = byId(node('select'), id);
  for (const [v, t] of opts) s.add(new Option(t, v));
  return s;
}

function detailsList(id: string, title: string, items: readonly string[], open = false) {
  const wrap = byId(node('details', 'mc-details'), id);
  const ul = node('ul');
  for (const t of items) ul.append(node('li', '', t));
  wrap.append(node('summary', '', title + ' · ' + items.length), ul);
  wrap.open = open && items.length > 0;
  wrap.hidden = !items.length;
  return wrap;
}

export async function openDeckMachining(
  cabinet: Cabinet,
  initialUnit: Unit,
  callbacks: DeckMachiningCallbacks,
  extraHooks?: DeckMachiningHooks,
): Promise<Cabinet | undefined> {
  const target = deckMachiningTarget(cabinet);
  if (!target || !cabinet.players) throw Error('Cabinet has no player deck.');
  if (!styled && !document.querySelector('link[href$="machining.css"]')) {
    await loadStyles('./machining.css');
    styled = true;
  }
  if (document.getElementById('deck-machining-dialog')) return undefined;

  const hooks = extraHooks ?? callbacks.hooks;
  let unit: Unit = initialUnit;
  let draft: DeckMachiningDraft = extractDeckMachiningDraft(cabinet);
  const allControls = cabinet.players.stations.flatMap((s) =>
    s.controls.map((q) => ({ station: s, control: q, key: deckControlKey(s.id, q.id) })),
  );
  let selectedKey = allControls[0]?.key ?? '';
  let preview: PreviewStage | null = null;
  let mountIdx = 'new';
  let pocketId = '';
  let busy = false;
  let result: Cabinet | undefined;
  const errors = new Map<string, string>();
  const seenDisclosures = new Set<string>();
  const unitFields: UnitField[] = [];

  const scale = () => (unit === 'mm' ? MM : 1);
  const fmt = (v: number | null | undefined) => machiningMeasure(unit)(v ?? null);
  const infoOf = () => allControls.find((item) => item.key === selectedKey);
  const getM = (k = selectedKey) =>
    Object.hasOwn(draft.controls, k) ? draft.controls[k] : undefined;
  const setM = (next: ControlMachining | undefined, k = selectedKey) => {
    if (next) draft.controls[k] = next;
    else delete draft.controls[k];
  };
  const choiceOf = (m: ControlMachining | undefined) =>
    !m ? '' : m.hardware ? hwKey(m.hardware) : 'manual';
  const pockets = (): DeckPocket[] =>
    Object.hasOwn(draft, 'pockets') ? (draft.pockets ?? []) : (cabinet.players?.pockets ?? []);

  function numField(id: string, title: string, onEdit: () => void, angle = false): UnitField {
    const input = byId(node('input'), id);
    input.type = 'number';
    input.inputMode = 'decimal';
    input.step = 'any';
    const labelText = node('span');
    const holder = node('label', 'mc-field');
    holder.append(labelText, input);
    let value: number | null = null;
    const fac = () => (angle ? 1 : scale());
    const sync = () => {
      labelText.textContent = title + ' (' + (angle ? '°' : unit) + ')';
      if (!input.validity.badInput) input.value = fmtInput(value, fac());
    };
    input.addEventListener('input', () => {
      if (!input.validity.badInput) {
        value =
          input.value.trim() === ''
            ? null
            : Number.isFinite(input.valueAsNumber)
              ? input.valueAsNumber / fac()
              : null;
      }
      onEdit();
    });
    const f: UnitField = {
      input,
      holder,
      raw: () => value,
      set(v) {
        value = v;
        input.value = fmtInput(value, fac());
      },
      bad: () => input.validity.badInput && !holder.closest('[hidden]'),
      sync,
    };
    unitFields.push(f);
    sync();
    return f;
  }

  function makeSection(id: string, title: string, errId: string, open = false) {
    const sec = byId(node('details', 'mc-details'), id);
    sec.open = open;
    const sum = node('summary', '', title);
    const err = byId(node('p', 'mc-alert'), errId);
    err.hidden = true;
    sec.append(sum);
    return { sec, sum, err };
  }

  function evaluate(previewControl?: { key: string; machining: ControlMachining | undefined }) {
    const conflicts: DeckConflict[] = [];
    let effCab: Cabinet | null = null;
    if (hooks?.conflicts || hooks?.plan) {
      try {
        const eff: DeckMachiningDraft = previewControl
          ? {
              controls: { ...draft.controls, [previewControl.key]: previewControl.machining },
              ...(Object.hasOwn(draft, 'pockets') ? { pockets: draft.pockets } : {}),
            }
          : draft;
        effCab = applyDeckMachiningDraft(cabinet, eff);
        if (hooks.conflicts) conflicts.push(...hooks.conflicts(effCab));
      } catch {
        // Keep base plan evaluation available if hook fails on transient state.
      }
    }
    const l = cabinet.players;
    if (l && l.width !== null && l.depth !== null) {
      const edgeKind = !cabinet.mount && customLayer(cabinet, 'top') ? 'outline' : 'edge';
      const w = l.width;
      const d = l.depth;
      for (const p of pockets()) {
        const outside = outlineCore(p).some(
          ([x, u]) => panelMargin(cabinet, w, d, x, u, p.radius * 2) <= 1e-7,
        );
        if (outside && !conflicts.some((cf) => cf.pocketId === p.id && cf.kind === edgeKind))
          conflicts.push({
            kind: edgeKind,
            pocketId: p.id,
            message: p.label + ' touches or extends beyond the deck ' + edgeKind + '.',
          });
      }
    }
    const plan =
      (effCab && hooks?.plan
        ? hooks.plan(effCab, unit, conflicts, resolveControlHardware)
        : null) ??
      deckMachiningPlan(cabinet, unit, {
        draft,
        ...(previewControl ? { previewControl } : {}),
        ...(conflicts.length ? { conflicts } : {}),
      });
    if (!plan) throw Error('Player deck plan unavailable.');
    if (!hooks?.fullChecks)
      plan.warnings.push(
        'Visible station and deck-edge pocket checks only: bore-to-bore, mount, plate, recess and 3D underside/framing clearances are not checked here.',
      );
    return plan;
  }

  // Dialog skeleton
  const dialog = byId(node('dialog', 'mc-dialog'), 'deck-machining-dialog');
  const heading = byId(node('h1', '', 'Player deck machining'), 'dm-title');
  dialog.setAttribute('aria-labelledby', heading.id);
  const body = node('div', 'dialog-body');
  const targetInfo = byId(node('div', 'mc-target'), 'dm-target');
  const metaHint = byId(node('p', 'group-hint'), 'dm-meta');
  const summaryStrip = byId(node('div', 'dm-counts'), 'dm-summary');
  const head = node('div', 'dm-head');
  head.append(targetInfo, metaHint, summaryStrip);

  const controlSelect = makeSelect('dm-control');
  const unitSelect = makeSelect('dm-unit', [
    ['in', 'in'],
    ['mm', 'mm'],
  ]);
  unitSelect.value = unit;
  const pickers = node('div', 'dm-pick');
  pickers.append(fieldWrap('Control', controlSelect), fieldWrap('Units', unitSelect));

  const work = node('div', 'dm-work');
  const leftCol = node('div', 'dm-inputs');
  const rightCol = node('div', 'dm-stage');

  const listWrap = byId(node('details', 'mc-details dm-list-wrap'), 'dm-list-details');
  listWrap.open = true;
  const listSummary = node('summary', '', 'Stations & controls');
  const controlList = byId(node('div', 'dm-list'), 'dm-control-list');
  listWrap.append(listSummary, controlList);

  const ctrlHead = byId(node('div', 'dm-ctrl-head'), 'dm-ctrl-head');

  // Hardware selector + non-mutating preview panel
  const hwCard = node('div', 'dm-hw-card');
  const hwSelect = makeSelect('dm-hardware');
  const wheelNote = byId(
    node(
      'p',
      'group-hint',
      'No catalog bore exists for steering wheels. Visible rim Ø is not a bore — enter measured shaft opening, plate, mounts, and underside manually below.',
    ),
    'dm-wheel-note',
  );
  wheelNote.hidden = true;
  const previewPanel = byId(node('div', 'dm-preview-panel'), 'dm-preview-panel');
  previewPanel.hidden = true;
  const previewDiff = byId(node('div', 'dm-preview-diff'), 'dm-preview-diff');
  const previewNotes = byId(node('div', 'dm-preview-notes'), 'dm-preview-unresolved');
  const useHwBtn = idBtn('dm-use-hardware', 'Use hardware values', applyPreview, 'primary');
  const cancelPreviewBtn = idBtn('dm-discard-preview', 'Cancel preview', () => {
    preview = null;
    hwSelect.value = choiceOf(getM());
    render();
    hwSelect.focus();
  });
  const previewBtns = node('div', 'mc-row');
  previewBtns.append(useHwBtn, cancelPreviewBtn);
  previewPanel.append(
    node('strong', '', 'Previewing hardware change (not yet applied to draft)'),
    previewDiff,
    previewNotes,
    previewBtns,
  );
  hwCard.append(fieldWrap('Hardware variant', hwSelect), wheelNote, previewPanel);

  // 1. Through opening
  const hole = makeSection('dm-sec-hole', 'Through opening', 'dm-hole-err', true);
  const holeField = numField('dm-hole', 'Opening diameter', commitHole);
  const clearHoleBtn = byId(
    button('Clear opening', () => {
      holeField.set(null);
      commitHole();
    }),
    'dm-clear-hole',
  );
  hole.sec.append(
    holeField.holder,
    clearHoleBtn,
    hole.err,
    node(
      'p',
      'group-hint',
      'Through-cut bore only. Never derived from visual Ø, wheel rim, trackball ball, or bezel.',
    ),
  );

  const mcGrid = (...els: HTMLElement[]) => {
    const g = node('div', 'mc-grid');
    g.append(...els);
    return g;
  };
  const recess = makeSection('dm-sec-recess', 'Blind recess', 'dm-recess-err');
  const rDia = numField('dm-recess-dia', 'Diameter', commitRecess);
  const rDep = numField('dm-recess-depth', 'Depth from underside', commitRecess);
  const rX = numField('dm-recess-x', 'X offset', commitRecess);
  const rY = numField('dm-recess-y', 'Y offset', commitRecess);
  const rRemove = idBtn('dm-recess-remove', 'Remove recess', () => {
    rDia.set(null);
    rDep.set(null);
    rX.set(0);
    rY.set(0);
    commitRecess();
  });
  recess.sec.append(
    mcGrid(rDia.holder, rDep.holder, rX.holder, rY.holder),
    rRemove,
    recess.err,
    node(
      'p',
      'group-hint',
      'Station-local offsets rotate with the player station. Depth from underside.',
    ),
  );

  // 3. Mounting plate
  const plate = makeSection('dm-sec-plate', 'Mounting plate', 'dm-plate-err');
  const pW = numField('dm-plate-w', 'Width', commitPlate);
  const pD = numField('dm-plate-d', 'Depth', commitPlate);
  const pT = numField('dm-plate-t', 'Thickness (optional)', commitPlate);
  const pX = numField('dm-plate-x', 'X offset', commitPlate);
  const pY = numField('dm-plate-y', 'Y offset', commitPlate);
  const pA = numField('dm-plate-angle', 'Angle', commitPlate, true);
  const pRemove = idBtn('dm-plate-remove', 'Remove plate', () => {
    pW.set(null);
    pD.set(null);
    pT.set(null);
    pX.set(0);
    pY.set(0);
    pA.set(0);
    commitPlate();
  });
  plate.sec.append(
    mcGrid(pW.holder, pD.holder, pT.holder, pX.holder, pY.holder, pA.holder),
    pRemove,
    plate.err,
    node('p', 'group-hint', 'Station-local reference plate.'),
  );

  // 4. Mounts & slots
  const mounts = makeSection('dm-sec-mounts', 'Mounting fasteners & slots', 'dm-mount-err');
  const mPat = byId(node('input'), 'dm-mount-pattern');
  mPat.type = 'text';
  mPat.maxLength = 80;
  mPat.placeholder = 'e.g. 4-hole plate, M4 inserts';
  const mSel = makeSelect('dm-mount-select');
  const mKind = makeSelect('dm-mount-kind', [
    ['through', 'Through'],
    ['blind', 'Blind'],
  ]);
  const mShape = makeSelect('dm-mount-shape', [
    ['round', 'Round hole'],
    ['slot', 'Slot'],
  ]);
  const clearMErr = () => {
    setErr('mounts', mounts.err, null);
    render();
  };
  const mDia = numField('dm-mount-dia', 'Diameter / slot width', clearMErr);
  const mDep = numField('dm-mount-depth', 'Depth from underside', clearMErr);
  const mDx = numField('dm-mount-dx', 'X offset', clearMErr);
  const mDy = numField('dm-mount-dy', 'Y offset', clearMErr);
  const mLen = numField('dm-mount-len', 'Slot length', clearMErr);
  const mAng = numField('dm-mount-angle', 'Slot angle', clearMErr, true);
  const mGrid = mcGrid(
    fieldWrap('Operation', mKind),
    fieldWrap('Shape', mShape),
    mDia.holder,
    mDep.holder,
    mDx.holder,
    mDy.holder,
    mLen.holder,
    mAng.holder,
  );
  const mSave = idBtn('dm-mount-save', 'Add fastener', saveMount);
  const mDiscard = idBtn('dm-mount-discard', 'Discard inputs', () => {
    loadMounts();
    render();
  });
  const mRem = idBtn('dm-mount-remove', 'Remove fastener', removeMount);
  const mClr = idBtn('dm-mounts-clear', 'Clear all mounts', clearMounts);
  const mBtns = node('div', 'mc-row');
  mBtns.append(mSave, mDiscard, mRem, mClr);
  mounts.sec.append(
    fieldWrap('Pattern label', mPat),
    fieldWrap('Fastener', mSel),
    mGrid,
    mBtns,
    mounts.err,
    node('p', 'group-hint', 'Station-local offsets rotate with the player station.'),
  );

  // 5. Underside envelope
  const under = makeSection('dm-sec-underside', 'Underside envelope', 'dm-under-err');
  const uW = numField('dm-under-w', 'Width', commitUnder);
  const uD = numField('dm-under-d', 'Depth', commitUnder);
  const uH = numField('dm-under-h', 'Height below deck', commitUnder);
  const uX = numField('dm-under-x', 'X offset', commitUnder);
  const uY = numField('dm-under-y', 'Y offset', commitUnder);
  const uA = numField('dm-under-angle', 'Angle', commitUnder, true);
  const uRemove = idBtn('dm-under-remove', 'Remove underside', () => {
    uW.set(null);
    uD.set(null);
    uH.set(null);
    uX.set(0);
    uY.set(0);
    uA.set(0);
    commitUnder();
  });
  under.sec.append(
    mcGrid(uW.holder, uD.holder, uH.holder, uX.holder, uY.holder, uA.holder),
    uRemove,
    under.err,
    node('p', 'group-hint', 'Measured body, switch, and connector clearance below deck.'),
  );

  // 6. Deck underside pockets
  const pock = makeSection('dm-sec-pockets', 'Deck underside pockets', 'dm-pocket-err');
  const kSel = makeSelect('dm-pocket-select');
  const kLab = byId(node('input'), 'dm-pocket-label');
  kLab.type = 'text';
  kLab.maxLength = 80;
  kLab.placeholder = 'e.g. Player 1 relief pocket';
  const clearPErr = () => {
    setErr('pockets', pock.err, null);
    render();
  };
  kLab.addEventListener('input', clearPErr);
  const kX = numField('dm-pocket-x', 'Center X', clearPErr);
  const kY = numField('dm-pocket-y', 'Center U (from rear)', clearPErr);
  const kW = numField('dm-pocket-w', 'Width', clearPErr);
  const kH = numField('dm-pocket-h', 'Front to back', clearPErr);
  const kR = numField('dm-pocket-r', 'Corner radius', clearPErr);
  const kD = numField('dm-pocket-depth', 'Depth from underside', clearPErr);
  const kSave = idBtn('dm-pocket-save', 'Add pocket', savePocket);
  const kDiscard = idBtn('dm-pocket-discard', 'Discard inputs', () => {
    loadPockets();
    render();
  });
  const kRem = idBtn('dm-pocket-remove', 'Remove pocket', removePocket);
  const kBtns = node('div', 'mc-row');
  kBtns.append(kSave, kDiscard, kRem);
  pock.sec.append(
    fieldWrap('Pocket', kSel),
    fieldWrap('Pocket label', kLab),
    mcGrid(kX.holder, kY.holder, kW.holder, kH.holder, kR.holder, kD.holder),
    kBtns,
    pock.err,
    node('p', 'group-hint', 'Deck-coordinate underside pockets (X right, U toward player).'),
  );

  // Right stage
  const previewBanner = byId(
    node(
      'p',
      'mc-alert',
      'Previewing unapplied hardware variant on the selected control. Click "Use hardware values" to keep it.',
    ),
    'dm-preview-banner',
  );
  previewBanner.hidden = true;
  const planWrap = byId(node('div', 'mc-plan'), 'dm-plan');
  const sectionWrap = byId(node('div', 'mc-section'), 'dm-section');
  const reviewWrap = byId(node('div', 'mc-review'), 'dm-review');

  leftCol.append(
    listWrap,
    ctrlHead,
    hwCard,
    hole.sec,
    recess.sec,
    plate.sec,
    mounts.sec,
    under.sec,
    pock.sec,
  );
  rightCol.append(
    previewBanner,
    planWrap,
    node(
      'p',
      'group-hint',
      'Top view · Dashed grey: visual Ø (not a bore) · Solid white: measured bore · Amber: underside recess/pocket · Blue dashed: plate · Violet: blind mount · Teal dashed: underside · Red: conflict.',
    ),
    sectionWrap,
    reviewWrap,
  );
  work.append(leftCol, rightCol);
  body.append(head, pickers, work);

  // Footer
  const foot = node('div', 'mc-foot');
  const status = byId(node('p', 'mc-status'), 'dm-status');
  status.role = 'status';
  status.tabIndex = 0;
  const footBtns = node('div', 'mc-row');
  const dxfBtn = hooks?.exportDxf
    ? idBtn('dm-export-dxf', 'Export DXF', () => void runHook('dxf'))
    : null;
  const schedBtn = hooks?.printSchedule
    ? idBtn('dm-print-schedule', 'Print schedule', () => void runHook('schedule'))
    : null;
  const resetBtn = idBtn('dm-reset', 'Reset draft', () => {
    draft = extractDeckMachiningDraft(cabinet);
    preview = null;
    errors.clear();
    loadControl();
    loadPockets();
    render();
  });
  const cancelBtn = idBtn('dm-cancel', 'Cancel', () => requestClose());
  const applyBtn = idBtn('dm-apply', 'Apply', () => void commitDraft(), 'primary');
  if (dxfBtn) footBtns.append(dxfBtn);
  if (schedBtn) footBtns.append(schedBtn);
  footBtns.append(resetBtn, cancelBtn, applyBtn);
  foot.append(status, footBtns);
  dialog.append(heading, body, foot);

  function setErr(key: string, errEl: HTMLElement, msg: string | null) {
    if (msg) errors.set(key, msg);
    else errors.delete(key);
    errEl.textContent = msg ?? '';
    errEl.hidden = !msg;
  }

  function updateControl(
    key: string,
    errEl: HTMLElement,
    mutate: (base: ControlMachining) => ControlMachining,
  ) {
    const info = infoOf();
    if (!info) return;
    const prev = getM();
    const base: ControlMachining = prev ? structuredClone(prev) : { hole: null };
    let ok = false;
    try {
      const validated = validateControlMachining(mutate(base), info.control.kind);
      setErr(key, errEl, null);
      preview = null;
      setM(validated);
      hwSelect.value = choiceOf(validated);
      ok = true;
    } catch (e) {
      setErr(key, errEl, errorMessage(e));
    }
    render();
    return ok;
  }

  function commitHole(recheck = true) {
    if (holeField.bad()) {
      setErr('hole', hole.err, 'Enter a valid opening diameter.');
      render();
      return;
    }
    const v = holeField.raw();
    if (
      updateControl('hole', hole.err, (b) => ({ ...b, hole: v })) &&
      recheck &&
      errors.has('recess')
    )
      commitRecess(false);
  }

  function commitRecess(recheck = true) {
    if ([rDia, rDep, rX, rY].some((f) => f.bad())) {
      setErr('recess', recess.err, 'Check blind recess numbers.');
      render();
      return;
    }
    const d = rDia.raw(),
      dep = rDep.raw();
    if (d === null && dep === null) {
      if (
        updateControl('recess', recess.err, (b) => {
          const c = { ...b };
          delete c.recess;
          return c;
        }) &&
        recheck &&
        errors.has('hole')
      )
        commitHole(false);
      return;
    }
    if (d === null || dep === null) {
      setErr('recess', recess.err, 'Enter both recess diameter and depth from underside.');
      render();
      return;
    }
    if (
      updateControl('recess', recess.err, (b) => ({
        ...b,
        recess: { diameter: d, depth: dep, offsetX: rX.raw() ?? 0, offsetY: rY.raw() ?? 0 },
      })) &&
      recheck &&
      errors.has('hole')
    )
      commitHole(false);
  }

  function commitPlate() {
    if ([pW, pD, pT, pX, pY, pA].some((f) => f.bad())) {
      setErr('plate', plate.err, 'Check mounting plate numbers.');
      render();
      return;
    }
    const w = pW.raw(),
      d = pD.raw(),
      t = pT.raw();
    if (w === null && d === null && t === null) {
      updateControl('plate', plate.err, (b) => {
        const c = { ...b };
        delete c.plate;
        return c;
      });
      return;
    }
    if (w === null || d === null) {
      setErr('plate', plate.err, 'Enter both plate width and depth.');
      render();
      return;
    }
    updateControl('plate', plate.err, (b) => ({
      ...b,
      plate: {
        width: w,
        depth: d,
        offsetX: pX.raw() ?? 0,
        offsetY: pY.raw() ?? 0,
        angle: pA.raw() ?? 0,
        ...(t !== null ? { thickness: t } : {}),
      },
    }));
  }

  function commitUnder() {
    if ([uW, uD, uH, uX, uY, uA].some((f) => f.bad())) {
      setErr('underside', under.err, 'Check underside envelope numbers.');
      render();
      return;
    }
    const w = uW.raw(),
      d = uD.raw(),
      h = uH.raw();
    if (w === null && d === null && h === null) {
      updateControl('underside', under.err, (b) => {
        const c = { ...b };
        delete c.underside;
        return c;
      });
      return;
    }
    if (w === null || d === null || h === null) {
      setErr('underside', under.err, 'Enter underside width, depth, and height below deck.');
      render();
      return;
    }
    updateControl('underside', under.err, (b) => ({
      ...b,
      underside: {
        width: w,
        depth: d,
        height: h,
        offsetX: uX.raw() ?? 0,
        offsetY: uY.raw() ?? 0,
        angle: uA.raw() ?? 0,
      },
    }));
  }

  function toggleMountFields() {
    mDep.holder.hidden = mKind.value !== 'blind';
    mLen.holder.hidden = mAng.holder.hidden = mShape.value !== 'slot';
  }

  function loadMounts() {
    const m = getM();
    const list = m?.mounts?.holes ?? [];
    mPat.value = m?.mounts?.pattern ?? '';
    mSel.replaceChildren();
    for (const [i, h] of list.entries())
      mSel.add(new Option(i + 1 + ' · ' + h.kind + (h.slot ? ' slot' : ' hole'), String(i)));
    mSel.add(new Option('New fastener', 'new'));
    if (mountIdx !== 'new' && !list[Number(mountIdx)]) mountIdx = 'new';
    mSel.value = mountIdx;
    const h = mountIdx === 'new' ? undefined : list[Number(mountIdx)];
    mKind.value = h?.kind ?? 'through';
    mShape.value = h?.slot ? 'slot' : 'round';
    mDia.set(h?.diameter ?? null);
    mDep.set(h?.kind === 'blind' ? h.depth : null);
    mDx.set(h?.dx ?? 0);
    mDy.set(h?.dy ?? 0);
    mLen.set(h?.slot?.length ?? null);
    mAng.set(h?.slot?.angle ?? 0);
    toggleMountFields();
    mSave.textContent = h ? 'Update fastener' : 'Add fastener';
    mRem.hidden = !h;
    mClr.hidden = !list.length;
    setErr('mounts', mounts.err, null);
  }

  function saveMount() {
    if ([mDia, mDep, mDx, mDy, mLen, mAng].some((f) => f.bad())) {
      setErr('mounts', mounts.err, 'Check fastener numbers.');
      render();
      return;
    }
    const dia = mDia.raw(),
      dx = mDx.raw(),
      dy = mDy.raw(),
      kind = mKind.value === 'blind' ? 'blind' : 'through',
      dep = kind === 'blind' ? mDep.raw() : null,
      slot = mShape.value === 'slot',
      len = mLen.raw();
    if (dia === null || dx === null || dy === null) {
      setErr('mounts', mounts.err, 'Enter fastener diameter and X/Y offsets.');
      render();
      return;
    }
    if (kind === 'blind' && dep === null) {
      setErr('mounts', mounts.err, 'Enter blind fastener depth from underside.');
      render();
      return;
    }
    if (slot && len === null) {
      setErr('mounts', mounts.err, 'Enter overall slot length.');
      render();
      return;
    }
    const entry: ControlMountHole = {
      dx,
      dy,
      diameter: dia,
      kind,
      depth: dep,
      ...(slot && len !== null ? { slot: { length: len, angle: mAng.raw() ?? 0 } } : {}),
    };
    const list = getM()?.mounts?.holes ?? [];
    const idx = mountIdx === 'new' ? list.length : Number(mountIdx);
    const next = list.slice();
    next[idx] = entry;
    updateControl('mounts', mounts.err, (b) => ({
      ...b,
      mounts: { pattern: mPat.value.trim(), holes: next },
    }));
    if (!errors.has('mounts')) {
      mountIdx = String(idx);
      loadMounts();
      render();
    }
  }

  function removeMount() {
    const list = getM()?.mounts?.holes ?? [];
    const idx = Number(mountIdx);
    if (mountIdx === 'new' || !list[idx]) return;
    const next = list.filter((_, i) => i !== idx);
    if (
      updateControl('mounts', mounts.err, (b) => {
        const c = { ...b };
        if (next.length) c.mounts = { pattern: mPat.value.trim(), holes: next };
        else delete c.mounts;
        return c;
      })
    ) {
      mountIdx = 'new';
      loadMounts();
      render();
    }
  }

  function clearMounts() {
    updateControl('mounts', mounts.err, (b) => {
      const c = { ...b };
      delete c.mounts;
      return c;
    });
    mountIdx = 'new';
    loadMounts();
    render();
  }

  function loadPockets() {
    const list = pockets();
    kSel.replaceChildren();
    for (const [i, p] of list.entries()) kSel.add(new Option(i + 1 + ' · ' + p.label, p.id));
    kSel.add(new Option('New deck pocket', ''));
    if (pocketId !== '' && !list.some((p) => p.id === pocketId)) pocketId = '';
    kSel.value = pocketId;
    const active = pocketId === '' ? undefined : list.find((p) => p.id === pocketId);
    const l = cabinet.players;
    kLab.value = active?.label ?? '';
    kX.set(active?.x ?? (l?.width ? l.width / 2 : null));
    kY.set(active?.y ?? (l?.depth ? l.depth / 2 : null));
    kW.set(active?.width ?? null);
    kH.set(active?.height ?? null);
    kR.set(active?.radius ?? 0);
    kD.set(active?.depth ?? null);
    kSave.textContent = active ? 'Update pocket' : 'Add pocket';
    kRem.hidden = !active;
    setErr('pockets', pock.err, null);
  }

  function savePocket() {
    if ([kX, kY, kW, kH, kR, kD].some((f) => f.bad())) {
      setErr('pockets', pock.err, 'Check deck pocket numbers.');
      render();
      return;
    }
    const px = kX.raw(),
      py = kY.raw(),
      pw = kW.raw(),
      ph = kH.raw(),
      pd = kD.raw();
    if (px === null || py === null || pw === null || ph === null || pd === null) {
      setErr('pockets', pock.err, 'Enter pocket center X/U, width, depth, and cut depth.');
      render();
      return;
    }
    const list = pockets();
    const cur = pocketId === '' ? undefined : list.find((p) => p.id === pocketId);
    const id = cur?.id ?? 'pocket-' + crypto.randomUUID().slice(0, 8);
    const item: DeckPocket = {
      id,
      label: kLab.value.trim() || 'Deck pocket',
      x: px,
      y: py,
      width: pw,
      height: ph,
      radius: kR.raw() ?? 0,
      depth: pd,
    };
    const next = cur ? list.map((p) => (p.id === id ? item : p)) : [...list, item];
    try {
      draft.pockets =
        validateDeckPockets(next, cabinet.players?.width, cabinet.players?.depth) ?? [];
      pocketId = id;
      setErr('pockets', pock.err, null);
      loadPockets();
    } catch (e) {
      setErr('pockets', pock.err, errorMessage(e));
    }
    render();
  }

  function removePocket() {
    if (pocketId === '') return;
    draft.pockets = pockets().filter((p) => p.id !== pocketId);
    pocketId = '';
    loadPockets();
    render();
  }

  const differs = (pairs: readonly (readonly [UnitField, number | null])[]) =>
    pairs.some(([f, v]) => {
      if (f.bad()) return true;
      const r = f.raw();
      return !(r === v || (r !== null && v !== null && Math.abs(r - v) <= 1e-9));
    });

  function hasPendingMount(): boolean {
    const h = mountIdx === 'new' ? undefined : (getM()?.mounts?.holes ?? [])[Number(mountIdx)];
    if (mKind.value !== (h?.kind ?? 'through') || mShape.value !== (h?.slot ? 'slot' : 'round'))
      return true;
    return differs([
      [mDia, h?.diameter ?? null],
      [mDx, h?.dx ?? 0],
      [mDy, h?.dy ?? 0],
      ...(mKind.value === 'blind' ? ([[mDep, h?.depth ?? null]] as const) : []),
      ...(mShape.value === 'slot'
        ? ([
            [mLen, h?.slot?.length ?? null],
            [mAng, h?.slot?.angle ?? 0],
          ] as const)
        : []),
    ]);
  }

  function hasPendingPocket(): boolean {
    const active = pocketId === '' ? undefined : pockets().find((p) => p.id === pocketId);
    const l = cabinet.players;
    if (kLab.value.trim() !== (active?.label ?? '')) return true;
    return differs([
      [kX, active?.x ?? (l?.width ? l.width / 2 : null)],
      [kY, active?.y ?? (l?.depth ? l.depth / 2 : null)],
      [kW, active?.width ?? null],
      [kH, active?.height ?? null],
      [kR, active?.radius ?? 0],
      [kD, active?.depth ?? null],
    ]);
  }

  function loadControl() {
    for (const [k, elErr] of [
      ['hole', hole.err],
      ['recess', recess.err],
      ['plate', plate.err],
      ['mounts', mounts.err],
      ['underside', under.err],
    ] as const)
      setErr(k, elErr, null);

    const info = infoOf();
    const m = getM();
    hwSelect.replaceChildren(
      new Option('Unmeasured / clear', ''),
      new Option('Manual measurement (unlinked)', 'manual'),
    );
    if (info) {
      const opts = controlHardwareOptions(info.control.kind);
      const groups = new Map<string, HTMLOptGroupElement>();
      for (const o of opts) {
        let g = groups.get(o.manufacturer);
        if (!g) {
          g = document.createElement('optgroup');
          g.label = o.manufacturer;
          groups.set(o.manufacturer, g);
          hwSelect.append(g);
        }
        g.append(new Option(o.label + ' — ' + o.summary, hwKey(o.ref)));
      }
      const hw = m?.hardware;
      if (hw && !opts.some((o) => hwKey(o.ref) === hwKey(hw)))
        hwSelect.add(new Option('Unavailable reference · ' + hw.id, hwKey(hw)));
      wheelNote.hidden = info.control.kind !== 'wheel';
      hwSelect.value = preview ? preview.choice : choiceOf(m);
    }
    const none = !info;
    hwCard.hidden =
      hole.sec.hidden =
      recess.sec.hidden =
      plate.sec.hidden =
      mounts.sec.hidden =
      under.sec.hidden =
        none;

    holeField.set(m?.hole ?? null);
    rDia.set(m?.recess?.diameter ?? null);
    rDep.set(m?.recess?.depth ?? null);
    rX.set(m?.recess?.offsetX ?? 0);
    rY.set(m?.recess?.offsetY ?? 0);
    pW.set(m?.plate?.width ?? null);
    pD.set(m?.plate?.depth ?? null);
    pT.set(m?.plate?.thickness ?? null);
    pX.set(m?.plate?.offsetX ?? 0);
    pY.set(m?.plate?.offsetY ?? 0);
    pA.set(m?.plate?.angle ?? 0);
    uW.set(m?.underside?.width ?? null);
    uD.set(m?.underside?.depth ?? null);
    uH.set(m?.underside?.height ?? null);
    uX.set(m?.underside?.offsetX ?? 0);
    uY.set(m?.underside?.offsetY ?? 0);
    uA.set(m?.underside?.angle ?? 0);
    mountIdx = 'new';
    loadMounts();
    recess.sec.open = Boolean(m?.recess);
    plate.sec.open = Boolean(m?.plate);
    mounts.sec.open = Boolean(m?.mounts?.holes.length);
    under.sec.open = Boolean(m?.underside);
  }

  function stageChoice(choice: string) {
    const info = infoOf();
    if (!info) return;
    const cur = getM();
    if (choice === choiceOf(cur)) {
      preview = null;
      render();
      return;
    }
    if (choice === '') {
      preview = {
        choice,
        mode: 'clear',
        machining: undefined,
        label: 'Unmeasured / clear',
        replacesCustom: Boolean(cur),
      };
    } else if (choice === 'manual') {
      const stripped = cur
        ? validateControlMachining(
            {
              hole: cur.hole,
              ...(cur.recess ? { recess: cur.recess } : {}),
              ...(cur.plate ? { plate: cur.plate } : {}),
              ...(cur.mounts ? { mounts: cur.mounts } : {}),
              ...(cur.underside ? { underside: cur.underside } : {}),
            },
            info.control.kind,
          )
        : undefined;
      preview = {
        choice,
        mode: 'manual',
        machining: stripped,
        label: 'Manual measurement (unlinked)',
        replacesCustom: false,
      };
    } else {
      const ref = parseHwKey(choice);
      if (!ref) return;
      try {
        const res = machiningFromHardware(ref, info.control.kind);
        preview = {
          choice,
          mode: 'variant',
          machining: res.machining,
          label: res.resolved.label,
          replacesCustom: Boolean(cur?.recess ?? cur?.mounts ?? cur?.underside),
        };
      } catch {
        preview = null;
        hwSelect.value = choiceOf(cur);
      }
    }
    render();
  }

  function applyPreview() {
    if (!preview) return;
    const staged = preview;
    preview = null;
    if (staged.mode === 'manual' && !staged.machining) {
      setM(undefined);
      loadControl();
      hole.sec.open = true;
      render();
      holeField.input.focus();
      return;
    }
    setM(staged.machining);
    loadControl();
    render();
    hwSelect.focus();
  }

  function selectControl(key: string) {
    if (key === selectedKey) return;
    if (errors.size > 0 || hasPendingMount() || hasPendingPocket()) {
      controlSelect.value = selectedKey;
      status.classList.add('mc-alert');
      status.textContent = 'Fix or discard invalid or unsaved fields before switching controls.';
      return;
    }
    selectedKey = key;
    preview = null;
    loadControl();
    render();
  }

  function renderPreview(base?: DeckMachiningControlPlan, next?: DeckMachiningControlPlan) {
    const show = Boolean(preview && base && next);
    previewPanel.hidden = previewBanner.hidden = !show;
    if (!show || !preview || !base || !next) return;
    const hFmt = (v: number | null) => (v !== null ? 'Ø ' + fmt(v) : 'Unmeasured (not cut)');
    const pFmt = (p: DeckMachiningControlPlan['plate']) =>
      p
        ? fmt(p.width) +
          ' × ' +
          fmt(p.depth) +
          (p.thickness != null ? ' · ' + fmt(p.thickness) + ' thick' : ' · thickness unknown')
        : 'None';
    previewDiff.replaceChildren();
    for (const [k, a, b] of [
      ['Status', STATES[base.state], STATES[next.state]],
      ['Through bore', hFmt(base.hole), hFmt(next.hole)],
      ['Mounting plate', pFmt(base.plate), pFmt(next.plate)],
    ] as const) {
      const row = node('div', 'dm-diff-row');
      row.append(node('strong', '', k + ': '), node('span', '', a + ' → ' + b));
      previewDiff.append(row);
    }
    if (preview.replacesCustom) {
      previewDiff.append(
        node(
          'p',
          'group-hint',
          preview.mode === 'clear'
            ? 'Clearing removes all saved bore, recess, plate, mount, and underside values on this control.'
            : 'Applying hardware values replaces bore/plate with this variant baseline and clears existing custom recess, mounts, and underside.',
        ),
      );
    } else if (preview.mode === 'manual') {
      previewDiff.append(
        node(
          'p',
          'group-hint',
          base.machining
            ? 'Unlinking removes the catalog reference while keeping your entered measurements.'
            : 'Enter measured opening or geometry below. Visual Ø is never converted to a bore.',
        ),
      );
    }
    previewNotes.replaceChildren();
    for (const [title, list] of [
      ['Unresolved fields for this choice:', next.unresolved],
      ['Disclosures:', next.disclosures],
    ] as const) {
      if (!list.length) continue;
      const ul = node('ul');
      for (const line of list) ul.append(node('li', '', line));
      previewNotes.append(node('p', 'dm-subhead', title), ul);
    }
    useHwBtn.textContent =
      preview.mode === 'clear'
        ? 'Clear control machining'
        : preview.mode === 'manual'
          ? base.machining?.hardware
            ? 'Unlink to manual'
            : 'Enter manual values'
          : 'Use hardware values';
  }

  const ctrlDom = new Map<
    string,
    {
      opt: HTMLOptionElement;
      btn: HTMLButtonElement;
      pill: HTMLElement;
      meta: HTMLElement;
      idx: number;
    }
  >();

  function render() {
    const basePlan = evaluate();
    const activePlan = preview
      ? evaluate({ key: selectedKey, machining: preview.machining })
      : basePlan;
    const t = basePlan.target;
    const isCustom = !cabinet.mount && customLayer(cabinet, 'top');
    targetInfo.textContent =
      cabinet.label + ' · ' + (t.mode === 'integrated' ? 'Integrated deck' : 'Removable deck');
    metaHint.textContent =
      [fmt(t.width), fmt(t.depth), fmt(t.thickness)].join(' × ') +
      ' · ' +
      t.stationCount +
      (t.stationCount === 1 ? ' station' : ' stations') +
      ' · ' +
      t.controlCount +
      ' controls' +
      (t.pitch !== null ? ' · ' + readout(t.pitch, 2) + '° pitch' : '') +
      (isCustom ? ' · Custom top outline' : '') +
      ' · Edits player deck directly (no second controller).';
    summaryStrip.replaceChildren(
      badge('measured', 'Measured: ' + basePlan.summary.measured),
      badge('incomplete', 'Incomplete: ' + basePlan.summary.incomplete),
      badge('conflict', 'Conflict: ' + basePlan.summary.conflict),
      badge('unmeasured', 'Unmeasured: ' + basePlan.summary.unmeasured),
    );

    if (!ctrlDom.size) {
      const byStation = new Map<string, DeckMachiningControlPlan[]>();
      for (const r of basePlan.controls) {
        const arr = byStation.get(r.stationId) ?? [];
        arr.push(r);
        byStation.set(r.stationId, arr);
      }
      let idx = 0;
      for (const st of cabinet.players?.stations ?? []) {
        const gTitle =
          st.label +
          (st.angle !== null ? ' · ' + readout(st.angle, 1) + '°' : '') +
          (st.artwork ? ' · ' + st.artwork : '');
        const og = document.createElement('optgroup');
        og.label = gTitle;
        const card = node('div', 'dm-station-group');
        card.append(node('div', 'dm-station-title', gTitle));
        for (const r of byStation.get(st.id) ?? []) {
          idx++;
          const opt = new Option('', r.key);
          og.append(opt);
          const btn = button('', () => selectControl(r.key), 'dm-ctrl-btn');
          btn.dataset['key'] = r.key;
          const top = node('div', 'dm-ctrl-row');
          const pill = badge(r.state);
          const meta = node('small', 'group-hint');
          top.append(node('strong', '', idx + ' · ' + r.label + ' · ' + r.kindLabel), pill);
          btn.append(top, meta);
          card.append(btn);
          ctrlDom.set(r.key, { opt, btn, pill, meta, idx });
        }
        controlSelect.append(og);
        controlList.append(card);
      }
      listSummary.textContent = 'Stations & controls · ' + basePlan.controls.length;
    }
    for (const r of basePlan.controls) {
      const el = ctrlDom.get(r.key);
      if (!el) continue;
      const optTxt = el.idx + ' · ' + r.label + ' (' + STATES[r.state] + ')';
      if (el.opt.textContent !== optTxt) el.opt.textContent = optTxt;
      const pressed = String(r.key === selectedKey);
      if (el.btn.getAttribute('aria-pressed') !== pressed)
        el.btn.setAttribute('aria-pressed', pressed);
      const pillCls = 'dm-badge dm-state-' + r.state;
      if (el.pill.className !== pillCls) el.pill.className = pillCls;
      if (el.pill.textContent !== STATES[r.state]) el.pill.textContent = STATES[r.state];
      const metaTxt =
        'X ' +
        fmt(r.x) +
        ' / U ' +
        fmt(r.u) +
        ' · Visual Ø ' +
        fmt(r.visibleDiameter) +
        ' (not a bore) · ' +
        (r.hole !== null ? 'Bore Ø ' + fmt(r.hole) : 'Bore unmeasured');
      if (el.meta.textContent !== metaTxt) el.meta.textContent = metaTxt;
    }
    if (controlSelect.value !== selectedKey) controlSelect.value = selectedKey;

    const baseRow = basePlan.controls.find((r) => r.key === selectedKey);
    const activeRow = activePlan.controls.find((r) => r.key === selectedKey);
    ctrlHead.replaceChildren();
    if (baseRow) {
      const top = node('div', 'dm-ctrl-row');
      top.append(
        node('h2', '', baseRow.stationLabel + ' · ' + baseRow.label),
        badge(baseRow.state),
      );
      const facts = node('div', 'dm-facts');
      for (const [k, v] of [
        [
          'Type & source',
          baseRow.kindLabel +
            (baseRow.assignment ? ' (' + baseRow.assignment + ')' : '') +
            ' · ' +
            PROVENANCE[baseRow.provenance],
        ],
        ['Visual Ø (not a bore)', fmt(baseRow.visibleDiameter)],
        [
          'Deck center',
          'X ' +
            fmt(baseRow.x) +
            ' / U ' +
            fmt(baseRow.u) +
            ' · Station ' +
            (baseRow.stationAngle !== null ? readout(baseRow.stationAngle, 2) + '°' : 'Unknown'),
        ],
        [
          'Measured bore',
          baseRow.hole !== null ? 'Ø ' + fmt(baseRow.hole) : 'Unmeasured (not cut)',
        ],
        [
          'Local remaining web',
          baseRow.localThickness !== null ? fmt(baseRow.localThickness) : 'Withheld / unknown',
        ],
      ] as const) {
        const line = node('div');
        line.append(node('strong', '', k + ': '), document.createTextNode(v));
        facts.append(line);
      }
      ctrlHead.append(top, facts);
    }

    const m = getM();
    clearHoleBtn.disabled = m?.hole == null && holeField.raw() === null;
    rRemove.hidden = !m?.recess;
    pRemove.hidden = !m?.plate;
    uRemove.hidden = !m?.underside;
    hole.sum.textContent =
      'Through opening · ' + (m?.hole != null ? 'Ø ' + fmt(m.hole) : 'Unmeasured');
    recess.sum.textContent =
      'Blind recess · ' + (m?.recess ? 'Ø ' + fmt(m.recess.diameter) : 'None');
    plate.sum.textContent =
      'Mounting plate · ' + (m?.plate ? fmt(m.plate.width) + ' × ' + fmt(m.plate.depth) : 'None');
    mounts.sum.textContent = 'Mounting fasteners & slots · ' + (m?.mounts?.holes.length ?? 0);
    under.sum.textContent =
      'Underside envelope · ' +
      (m?.underside ? fmt(m.underside.width) + ' × ' + fmt(m.underside.depth) : 'None');
    pock.sum.textContent = 'Deck underside pockets · ' + pockets().length;

    renderPreview(baseRow, activeRow);
    planWrap.replaceChildren(
      renderTopSvg(cabinet, activePlan, selectedKey, preview !== null, selectControl),
    );
    sectionWrap.replaceChildren(
      node(
        'strong',
        '',
        'Cross-section schematic' +
          (activeRow ? ' · ' + activeRow.stationLabel + ' · ' + activeRow.label : ''),
      ),
      renderSectionSvg(cabinet, activeRow, activePlan, unit),
      node(
        'p',
        'group-hint',
        'Schematic thickness · Blue: deck stock · White: measured bore · Amber: underside cut · Blue bar: plate · Violet: blind mount.',
      ),
    );

    const conflictMsgs = [
      ...(activeRow?.conflicts.map((cf) => cf.message) ?? []),
      ...activePlan.conflicts
        .filter((cf) => !activeRow?.conflicts.includes(cf))
        .map((cf) => 'Deck · ' + cf.message),
    ];
    const prevOpen = new Map<string, boolean>();
    for (const d of reviewWrap.querySelectorAll<HTMLDetailsElement>('details[id]'))
      if (!d.hidden) prevOpen.set(d.id, d.open);
    const activeDisc = activeRow?.disclosures ?? [];
    let newLimitDisc = false;
    for (const msg of activeDisc) {
      const tag = selectedKey + ':' + msg;
      if (!seenDisclosures.has(tag)) {
        seenDisclosures.add(tag);
        if (/thickness|range|recess|exceed|ceiling|minimum/i.test(msg)) newLimitDisc = true;
      }
    }
    const reviewItem = (
      id: string,
      title: string,
      items: readonly string[],
      defOpen = false,
      forceOpen = false,
    ) => detailsList(id, title, items, forceOpen ? true : (prevOpen.get(id) ?? defOpen));
    reviewWrap.replaceChildren(
      reviewItem('dm-conflicts', 'Conflicts', conflictMsgs, true),
      reviewItem('dm-unresolved', 'Unresolved fields', activeRow?.unresolved ?? [], true),
      reviewItem(
        'dm-disclosures',
        'Catalog disclosures & limits',
        activeDisc,
        activeDisc.some((d) => /thickness|range|recess|exceed|ceiling|minimum/i.test(d)),
        newLimitDisc,
      ),
      reviewItem('dm-operations', 'Resolved operations', activeRow?.operations ?? [], true),
      reviewItem('dm-warnings', 'Deck checks & reminders', activePlan.warnings),
    );

    const pendingM = hasPendingMount();
    const pendingP = hasPendingPocket();
    const pendingSub = pendingM || pendingP;
    mDiscard.hidden = !pendingM;
    kDiscard.hidden = !pendingP;

    let dirty = false;
    let draftErr: string | null = null;
    if (!errors.size) {
      try {
        dirty = applyDeckMachiningDraft(cabinet, draft) !== cabinet;
      } catch (e) {
        draftErr = errorMessage(e);
      }
    }
    const err = errors.values().next().value ?? draftErr;
    const blocked = Boolean(err) || preview !== null || pendingSub;
    resetBtn.disabled = !dirty && !errors.size && !preview && !pendingSub;
    applyBtn.disabled = !dirty || blocked;
    if (dxfBtn) dxfBtn.disabled = blocked;
    if (schedBtn) schedBtn.disabled = blocked;
    status.classList.toggle('mc-alert', Boolean(err ?? basePlan.conflicts.length) || pendingSub);
    status.textContent =
      err ??
      (pendingSub
        ? 'Save or discard pending ' +
          (pendingM && pendingP ? 'fastener and pocket' : pendingM ? 'fastener' : 'pocket') +
          ' inputs before applying.'
        : preview
          ? 'Previewing "' +
            preview.label +
            '" without changing your draft. Click "' +
            useHwBtn.textContent +
            '" to keep it.'
          : basePlan.conflicts.length
            ? basePlan.conflicts.length +
              (basePlan.conflicts.length === 1 ? ' conflict' : ' conflicts') +
              ' on this deck. Review Conflicts before cutting.' +
              (dirty ? ' Apply saves your draft for correction.' : '')
            : dirty
              ? 'Draft updated (' +
                basePlan.summary.measured +
                '/' +
                basePlan.summary.total +
                ' measured). Apply to update this cabinet, or Cancel to leave it unchanged.'
              : 'Planning only · Visible diameters never set bores. Assign variants or enter measured values per control.');
  }

  function hasUnsavedWork(): boolean {
    if (errors.size > 0 || preview !== null || hasPendingMount() || hasPendingPocket()) return true;
    try {
      return applyDeckMachiningDraft(cabinet, draft) !== cabinet;
    } catch {
      return true;
    }
  }

  function requestClose() {
    if (busy) return;
    if (!hasUnsavedWork()) {
      dialog.close();
      return;
    }
    const ask = node('dialog', 'cab-dialog');
    ask.setAttribute('aria-label', 'Discard player deck machining draft');
    ask.append(
      node('h1', '', 'Discard player deck machining draft?'),
      node('p', '', 'Unsaved machining changes have not been applied to ' + cabinet.label + '.'),
    );
    $('workspace').append(ask);
    showConfirmation(ask, {
      confirmId: 'dm-discard',
      cancelId: 'dm-keep',
      label: 'Discard draft',
      apply: () => dialog.close(),
      fallback: () => cancelBtn,
    });
  }

  async function withBusy(fn: () => Promise<void>) {
    if (busy || errors.size > 0) return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    busy = body.inert = footBtns.inert = true;
    setDialogBusy(dialog, true);
    let failed = false;
    try {
      await fn();
    } catch (e) {
      failed = true;
      status.textContent = errorMessage(e);
      status.classList.add('mc-alert');
    } finally {
      busy = body.inert = footBtns.inert = false;
      setDialogBusy(dialog, false);
      if (!failed && dialog.open) render();
      if (dialog.open && prevFocus?.isConnected) prevFocus.focus({ preventScroll: true });
    }
  }

  const runHook = (kind: 'dxf' | 'schedule') =>
    withBusy(async () => {
      const fn = kind === 'dxf' ? hooks?.exportDxf : hooks?.printSchedule;
      if (fn) await fn(applyDeckMachiningDraft(cabinet, draft), unit);
    });

  const commitDraft = () =>
    withBusy(async () => {
      const next = applyDeckMachiningDraft(cabinet, draft);
      if (next === cabinet) {
        dialog.close();
        return;
      }
      await callbacks.save(next);
      result = next;
      dialog.close();
    });

  controlSelect.addEventListener('change', () => selectControl(controlSelect.value));
  unitSelect.addEventListener('change', () => {
    unit = unitSelect.value === 'mm' ? 'mm' : 'in';
    for (const f of unitFields) f.sync();
    render();
  });
  hwSelect.addEventListener('change', () => stageChoice(hwSelect.value));
  mSel.addEventListener('change', () => {
    if (hasPendingMount()) {
      mSel.value = mountIdx;
      status.classList.add('mc-alert');
      status.textContent = 'Save or discard pending fastener inputs before switching fasteners.';
      return;
    }
    mountIdx = mSel.value;
    loadMounts();
    render();
  });
  mKind.addEventListener('change', () => {
    toggleMountFields();
    clearMErr();
  });
  mShape.addEventListener('change', () => {
    toggleMountFields();
    clearMErr();
  });
  mPat.addEventListener('input', () => {
    const cur = getM()?.mounts;
    if (!cur?.holes.length) return;
    updateControl('mounts', mounts.err, (b) => ({
      ...b,
      mounts: { pattern: mPat.value.trim(), holes: cur.holes },
    }));
  });
  kSel.addEventListener('change', () => {
    if (hasPendingPocket()) {
      kSel.value = pocketId;
      status.classList.add('mc-alert');
      status.textContent = 'Save or discard pending pocket inputs before switching pockets.';
      return;
    }
    pocketId = kSel.value;
    loadPockets();
    render();
  });
  dialog.oncancel = (e) => {
    e.preventDefault();
    requestClose();
  };

  loadControl();
  loadPockets();
  render();

  $('workspace').append(dialog);
  return new Promise<Cabinet | undefined>((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(result);
    };
    showDialog(dialog);
  });
}
