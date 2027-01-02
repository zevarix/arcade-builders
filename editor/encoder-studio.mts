// Lazy Encoder & Harness Studio modal (#787).
// Combines per-player encoder selection, front/underside pinout inspection, platform
// compatibility matrix, harness & adapter matching, 3D placement summary, removable-module
// USB disconnect tracing, and non-mutating Preview -> Cancel / Apply wiring commits.

import { GEN5_HEADER_NOTE } from './encoder-brook.mjs';
import type { ArtProject } from './art-model.mjs';
import { isLocked, wireGroups, type WireGroup } from './auto-wire-model.mjs';
import { $, loadStyles, showDialog } from './dom.mjs';
import { analyzeBoardPlacement } from './encoder-placement.mjs';
import {
  ENCODER_PROFILE_IDS,
  detectEncoderProfileId,
  encoderProfiles,
  getEncoderCatalogMeta,
  inspectEncoderTerminals,
  isEncoderProfileId,
  type EncoderProfileId,
  type MultiStickRole,
  type TerminalOrientation,
} from './encoder-profiles.mjs';
import {
  HARNESS_OPTION_IDS,
  harnessBudgetItems,
  isHarnessOptionId,
  recommendHarnesses,
  type HarnessOptionId,
} from './harness-matcher.mjs';
import { traceRemovableModule } from './encoder-trace.mjs';
import {
  deriveGroupTerminalRequirements,
  deterministicGroupBoardId,
  groupEnclosureContext,
  proposeCatalogWiring,
  type CatalogWiringProposal,
  type CatalogWiringSelection,
} from './harness-reconcile.mjs';
import { button, node } from './legend-elements.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { emptyWiring, isDormantTarget, wirePanels, type Wiring } from './wire-model.mjs';

const HARD_GLOBAL_BLOCKERS = new Set([
  'MINI_BREAKOUT_REQUIRED',
  'ENCODER_HEADER_MISSING',
  'DUPLICATE_HEADER_CONFLICT',
  'CROSS_PLAYER_GROUND_FORBIDDEN',
]);

const PLATFORMS: readonly (readonly [string, string])[] = [
  ['ps5', 'PlayStation 5'],
  ['ps4', 'PlayStation 4'],
  ['pc', 'PC (Windows / XInput)'],
  ['switch', 'Nintendo Switch'],
  ['switch-2', 'Nintendo Switch 2'],
  ['xbox-series-xs', 'Xbox Series X|S'],
  ['steam-deck', 'Steam Deck'],
  ['linux', 'Linux'],
  ['batocera', 'Batocera'],
  ['macos', 'macOS'],
  ['xbox-one', 'Xbox One'],
  ['ps3', 'PlayStation 3'],
];

const ROLES: readonly (readonly [MultiStickRole, string])[] = [
  ['single-stick', 'Single stick (1 player per board)'],
  ['twin-stick', 'Twin-stick (simultaneous dual stick)'],
  ['wheel', 'Steering wheel'],
  ['pedal', 'Pedals'],
];

const HARNESS_LABELS: Readonly<Record<HarnessOptionId, string>> = {
  'brook-fighting-board-cable': 'Brook Fighting Board Cable (20-pin + 4-pin, .110" QDs)',
  'fa-ufb20pin-harness': 'Focus Attack 20-Pin Harness (5-pin + .110" QDs)',
  'fa-usa-wire-bundle': 'Focus Attack American Wiring Bundle (.187" + .110" aux)',
  'fa-187-to-5pin-lever-adapter': 'Focus Attack .187"-to-5-Pin Lever Adapter (lever only)',
  'neutrik-nausb-w-ab': 'Neutrik NAUSB-W Reversible USB A/B Feed-Through',
  'discrete-leads': 'Discrete hookup wire & matching QDs',
};

let stylesPromise: Promise<void> | undefined;

function badge(text: string, tone: 'ok' | 'warn' | 'conflict' | 'info' | '' = ''): HTMLSpanElement {
  return node('span', tone ? 'es-badge ' + tone : 'es-badge', text);
}

function callout(
  title: string,
  lines: readonly string[],
  tone: 'warn' | 'conflict' | 'info' | '' = '',
  id?: string,
): HTMLDivElement {
  const box = node('div', tone ? 'es-callout ' + tone : 'es-callout');
  if (id) box.id = id;
  box.append(node('strong', '', title));
  if (lines.length === 1 && lines[0]) box.append(node('p', '', lines[0]));
  else if (lines.length > 1) {
    const ul = node('ul', 'es-list');
    for (const line of lines) ul.append(node('li', '', line));
    box.append(ul);
  }
  return box;
}

function labeled(labelText: string, control: HTMLElement): HTMLLabelElement {
  const wrap = node('label', 'es-field', labelText);
  wrap.append(control);
  return wrap;
}

function makeTable(
  captionText: string,
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  tableId?: string,
): HTMLDivElement {
  const wrap = node('div', 'es-table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', captionText);
  const tbl = node('table');
  if (tableId) tbl.id = tableId;
  tbl.append(node('caption', '', captionText));
  const headRow = tbl.createTHead().insertRow();
  for (const h of headers) {
    const th = node('th', '', h);
    th.scope = 'col';
    headRow.append(th);
  }
  const tbody = tbl.createTBody();
  for (const row of rows) {
    const tr = tbody.insertRow();
    for (const cell of row) tr.insertCell().textContent = cell;
  }
  wrap.append(tbl);
  return wrap;
}

function initialGroupState(
  project: ArtProject,
  group: WireGroup,
  playerCount: number,
): {
  profileId: EncoderProfileId;
  harnessIds: Set<HarnessOptionId>;
  plugPrefix: string;
  chain: boolean;
} {
  const wiring = project.wiring ?? emptyWiring();
  const targetIds = new Set(group.targets.map((t) => t.id));
  const groupLinks = wiring.links.filter((l) => targetIds.has(l.target));
  const boardId = groupLinks[0]?.board;
  const board =
    wiring.boards.find((b) => b.id === boardId) ??
    wiring.boards.find((b) => b.id === deterministicGroupBoardId(group.id));
  const profileId: EncoderProfileId = board ? detectEncoderProfileId(board) : 'brook-gen5-full';
  const meta = board ? getEncoderCatalogMeta(board) : undefined;
  const savedOpts: HarnessOptionId[] = [];
  if (meta) {
    for (const id of meta.harnessIds ?? []) if (isHarnessOptionId(id)) savedOpts.push(id);
    for (const id of meta.adapterIds ?? []) if (isHarnessOptionId(id)) savedOpts.push(id);
    if (meta.usbPassThroughId && isHarnessOptionId(meta.usbPassThroughId)) {
      savedOpts.push(meta.usbPassThroughId);
    }
  } else {
    const reqs = deriveGroupTerminalRequirements(project, group);
    const recs = recommendHarnesses(profileId, reqs, {
      ...(group.panel.width !== null ? { panelWidthIn: group.panel.width } : {}),
      ...(group.panel.depth !== null ? { panelDepthIn: group.panel.depth } : {}),
      playerCount,
    });
    const top = recs[0];
    if (top) savedOpts.push(...top.options);
    else
      savedOpts.push(
        profileId === 'gp2040-pico-r3' ? 'discrete-leads' : 'brook-fighting-board-cable',
      );
  }
  const basePlug = (plug: string): string => plug.replace(/-DISC$/i, '');
  const firstPlugBase = groupLinks[0]?.plug ? basePlug(groupLinks[0].plug) : '';
  const uniformPlug =
    groupLinks.length > 0 &&
    firstPlugBase.length > 0 &&
    groupLinks.every((l) => basePlug(l.plug) === firstPlugBase)
      ? firstPlugBase
      : '';
  const chain = groupLinks.length
    ? groupLinks.some((l) => Boolean(l.via))
    : encoderProfiles[profileId].commonGround;
  return {
    profileId,
    harnessIds: new Set(savedOpts),
    plugPrefix: uniformPlug,
    chain,
  };
}

export async function openEncoderStudio(
  current: () => ArtProject,
  save: (w: Wiring) => void,
  unit: Unit,
  panelId = '',
  trigger?: HTMLElement | null,
): Promise<void> {
  const opened = current();
  stylesPromise ??= loadStyles('./encoder-studio.css').catch((err: unknown) => {
    stylesPromise = undefined;
    throw err;
  });
  await stylesPromise;
  if (
    current() !== opened ||
    (trigger && !trigger.isConnected) ||
    document.getElementById('encoder-studio')
  ) {
    return;
  }

  const project = opened;
  const panels = wirePanels(project);
  const groups = wireGroups(panels);
  if (!groups.length) return;

  const dockCount = groups.filter(
    (g) => g.panel.id.startsWith('dock:') || !!g.panel.removalCable,
  ).length;
  const playerDeckCount = groups.filter((g) => g.panel.id.startsWith('players:')).length;
  const playerCount = Math.max(1, dockCount || playerDeckCount || 1);

  const defaultGroup =
    groups.find((g) => g.id === panelId || g.panel.id === panelId) ??
    groups.find((g) => g.panel.id.startsWith('dock:')) ??
    groups[0];
  if (!defaultGroup) return;

  let activeGroup: WireGroup = defaultGroup;
  let state = initialGroupState(project, activeGroup, playerCount);
  let orientation: TerminalOrientation = 'front';
  let targetPlatform = 'ps5';
  let multiStickRole: MultiStickRole = 'single-stick';

  const activeId = document.activeElement instanceof HTMLElement ? document.activeElement.id : '';
  const triggerId = trigger?.id.length
    ? trigger.id
    : activeId.length
      ? activeId
      : 'wire-encoder-studio';

  const dialog = node('dialog');
  dialog.id = 'encoder-studio';
  const eyebrow = node('p', 'eyebrow', 'Catalog hardware & wiring reconciliation');
  const title = node('h1', '', 'Encoder & Harness Studio');
  title.id = 'encoder-studio-title';
  dialog.setAttribute('aria-labelledby', title.id);

  const body = node('div', 'dialog-body');
  const stationSec = node('section', 'es-card');
  const encoderSec = node('section', 'es-card');
  const harnessSec = node('section', 'es-card');
  const placementSec = node('section', 'es-card');
  const traceSec = node('section', 'es-card');
  const previewSec = node('section', 'es-card');
  const footer = node('div', 'es-footer');

  // Station selector.
  const stationSelect = node('select');
  stationSelect.id = 'es-station';
  for (const g of groups) {
    stationSelect.add(new Option(g.name, g.id, false, g.id === activeGroup.id));
  }
  const stationInfo = node('div', 'es-stack');

  // Encoder profile & platform selectors.
  const profileSelect = node('select');
  profileSelect.id = 'es-profile';
  for (const id of ENCODER_PROFILE_IDS) {
    profileSelect.add(new Option(encoderProfiles[id].name, id, false, id === state.profileId));
  }
  const platformSelect = node('select');
  platformSelect.id = 'es-platform';
  for (const [id, label] of PLATFORMS) {
    platformSelect.add(new Option(label, id, false, id === targetPlatform));
  }
  const roleSelect = node('select');
  roleSelect.id = 'es-role';
  for (const [id, label] of ROLES) {
    roleSelect.add(new Option(label, id, false, id === multiStickRole));
  }
  const orientFront = button('Front view', () => {
    orientation = 'front';
    render();
  });
  orientFront.id = 'es-orient-front';
  const orientUnderside = button('Underside (reversed)', () => {
    orientation = 'underside';
    render();
  });
  orientUnderside.id = 'es-orient-underside';
  const encoderDetail = node('div', 'es-stack');

  // Harness options.
  const harnessCheckboxes = new Map<HarnessOptionId, HTMLInputElement>();
  const harnessChecksWrap = node('div', 'es-checks');
  for (const optId of HARNESS_OPTION_IDS) {
    const input = node('input');
    input.type = 'checkbox';
    input.id = 'es-opt-' + optId;
    input.checked = state.harnessIds.has(optId);
    input.onchange = () => {
      if (input.checked) state.harnessIds.add(optId);
      else state.harnessIds.delete(optId);
      render();
    };
    harnessCheckboxes.set(optId, input);
    const lbl = node('label', 'es-check');
    lbl.append(input, HARNESS_LABELS[optId]);
    harnessChecksWrap.append(lbl);
  }
  const plugInput = node('input');
  plugInput.id = 'es-plug-prefix';
  plugInput.maxLength = 48;
  plugInput.placeholder = 'Automatic per station (e.g. P1-J9)';
  plugInput.value = state.plugPrefix;
  plugInput.oninput = () => {
    state.plugPrefix = plugInput.value;
    renderDynamic();
  };
  const chainInput = node('input');
  chainInput.type = 'checkbox';
  chainInput.id = 'es-chain';
  chainInput.checked = state.chain;
  chainInput.onchange = () => {
    state.chain = chainInput.checked;
    renderDynamic();
  };
  const chainWrap = node('label', 'es-check');
  chainWrap.append(chainInput, 'Chain common-ground returns within this player only');

  const recommendSummary = node('p');
  recommendSummary.id = 'es-recommend-summary';
  const recommendBtn = button('Apply top recommendation', () => {
    const reqs = deriveGroupTerminalRequirements(project, activeGroup);
    const top = recommendHarnesses(state.profileId, reqs, {
      ...(activeGroup.panel.width !== null ? { panelWidthIn: activeGroup.panel.width } : {}),
      ...(activeGroup.panel.depth !== null ? { panelDepthIn: activeGroup.panel.depth } : {}),
      playerCount,
    })[0];
    if (!top) return;
    state.harnessIds = new Set(top.options);
    syncInputs();
    render();
  });
  recommendBtn.id = 'es-recommend-btn';
  const harnessDetail = node('div', 'es-stack');

  // Preview & footer controls.
  const previewStatus = node('p');
  previewStatus.id = 'es-preview-status';
  previewStatus.role = 'status';
  const previewBody = node('div', 'es-stack');
  const footerNote = node('p', '', 'Cancel makes zero changes. Apply commits to the undo history.');
  footerNote.id = 'es-apply-note';
  const cancelBtn = button('Cancel', () => dialog.close());
  cancelBtn.id = 'es-cancel';
  let latestProposal: CatalogWiringProposal | undefined;
  let applyBlockedReason = '';
  const applyBtn = button(
    'Apply wiring',
    () => {
      if (!latestProposal || latestProposal.changedCount === 0 || applyBlockedReason) return;
      if (current() !== opened) {
        const msg = 'Project changed while Encoder & Harness Studio was open; reopen to apply.';
        previewStatus.textContent = msg;
        const feedback = document.getElementById('art-message');
        if (feedback) {
          feedback.textContent = msg;
          feedback.classList.add('problem');
        }
        dialog.close();
        return;
      }
      save(latestProposal.nextWiring);
      dialog.close();
    },
    'primary',
  );
  applyBtn.id = 'es-apply';

  function buildSelection(): CatalogWiringSelection {
    return {
      groupId: activeGroup.id,
      profileId: state.profileId,
      harnessIds: [...state.harnessIds],
      ...(state.plugPrefix.trim() ? { plugPrefix: state.plugPrefix.trim() } : {}),
      commonGroundChain: state.chain,
      targetPlatform,
      multiStickRole,
    };
  }

  function buildSelectionProposal() {
    return proposeCatalogWiring(project, [buildSelection()], { targetPlatform });
  }

  function syncInputs(): void {
    profileSelect.value = state.profileId;
    plugInput.value = state.plugPrefix;
    chainInput.checked = state.chain;
    chainInput.disabled = !encoderProfiles[state.profileId].commonGround;
    for (const [id, box] of harnessCheckboxes) {
      box.checked = state.harnessIds.has(id);
    }
  }

  function renderDynamic(): void {
    const reqs = deriveGroupTerminalRequirements(project, activeGroup);
    const proposal = buildSelectionProposal();
    latestProposal = proposal;
    const harnessEval = proposal.harnessEvaluations[activeGroup.id];
    const platCheck = proposal.platformChecks[activeGroup.id];
    const profile = encoderProfiles[state.profileId];
    const m = measurements(unit);

    // 1. Station summary & live board lookup.
    const existingWiring = project.wiring ?? emptyWiring();
    const targetSet = new Set(activeGroup.targets.map((t) => t.id));
    const groupLinks = existingWiring.links.filter((l) => targetSet.has(l.target));
    const lockedCount = groupLinks.filter((l) => isLocked(l)).length;
    const curBoard =
      existingWiring.boards.find((b) => b.id === groupLinks[0]?.board) ??
      existingWiring.boards.find((b) => b.id === deterministicGroupBoardId(activeGroup.id));
    const liveBoard =
      curBoard && detectEncoderProfileId(curBoard) === state.profileId ? curBoard : undefined;
    const inspection = inspectEncoderTerminals(
      liveBoard ?? state.profileId,
      orientation,
      liveBoard ? groupLinks : [],
    );
    stationInfo.replaceChildren(
      node(
        'p',
        '',
        `Current board: ${curBoard ? curBoard.name : 'None assigned'} · ${activeGroup.targets.filter((t) => t.kind === 'signal').length} signal inputs · ${lockedCount} locked lead(s) protected.`,
      ),
      ...(groups.length > 1
        ? [
            callout(
              'Independent player scope',
              [
                `Editing ${activeGroup.name} leaves all ${groups.length - 1} sibling station(s), grounds, plugs, and boards untouched.`,
              ],
              'info',
            ),
          ]
        : []),
    );

    // 2. Encoder pinout & platform matrix.
    orientFront.setAttribute('aria-pressed', String(orientation === 'front'));
    orientUnderside.setAttribute('aria-pressed', String(orientation === 'underside'));

    const encFragments: HTMLElement[] = [node('div', 'es-row', '')];
    encFragments[0]?.append(
      badge(
        inspection.hasVerifiedPinout
          ? 'Documented pinout'
          : 'Unverified pinout — holds unlocked leads',
        inspection.hasVerifiedPinout ? 'ok' : 'warn',
      ),
      badge(`Form factor: ${profile.formFactor}`, 'info'),
      badge(
        profile.commonGround ? 'Common ground' : 'Isolated / unverified ground',
        profile.commonGround ? 'info' : 'warn',
      ),
    );
    encFragments.push(
      node('p', '', `${profile.sourceRevision} · ${profile.firmwareAssumption}`),
      node('p', '', `Reading direction (${orientation}): ${inspection.readingDirection}`),
    );
    if (inspection.reversedNotice) {
      encFragments.push(
        callout(
          'Underside (reversed) wiring orientation',
          [inspection.reversedNotice],
          'warn',
          'es-underside-notice',
        ),
      );
    }
    if (profile.id === 'brook-gen5-full' && inspection.hasVerifiedPinout) {
      encFragments.push(
        callout(
          'Brook Gen-5 · J9 and J4',
          [
            GEN5_HEADER_NOTE,
            'J4 contacts 1–4 are TP, L3, R3 and ground. Confirm the revision before wiring.',
          ],
          'info',
        ),
      );
    }
    if (inspection.conflicts.length || inspection.unknowns.length) {
      encFragments.push(
        callout(
          `Pinout review holds (${inspection.holdCount})`,
          [...inspection.conflicts, ...inspection.unknowns]
            .slice(0, 8)
            .map((i) => `${i.pinCode ?? i.connectorId}: ${i.message}`),
          inspection.conflicts.length ? 'conflict' : 'warn',
          'es-pinout-holds',
        ),
      );
    }
    const pinRows = inspection.rows.map((r) => [
      r.connectorId,
      r.pinCode +
        (r.connectorId === 'j-20pin' && r.headerRow
          ? r.headerRow === 1
            ? ' (top)'
            : ' (bottom)'
          : r.visualSide
            ? ` (${r.visualSide})`
            : ''),
      r.signalLabel,
      r.role,
      r.status,
      r.reason ?? r.mode,
    ]);
    encFragments.push(
      makeTable(
        `${profile.name} terminals (${orientation} view · ${inspection.autoAssignableCount} auto-assignable)`,
        ['Connector', 'Pin', 'Signal', 'Role', 'Status', 'Notes'],
        pinRows,
        'es-pinout-table',
      ),
    );

    if (platCheck) {
      const platTone =
        platCheck.verdict === 'documented-supported'
          ? 'ok'
          : platCheck.verdict === 'unsupported'
            ? 'conflict'
            : 'warn';
      const platHead = node('div', 'es-row');
      platHead.append(
        node('h3', '', 'Platform & prerequisites'),
        badge(platCheck.verdict, platTone),
        badge(`Physical host trial: ${platCheck.physicalHostTrial}`, 'warn'),
        badge('Firmware not modified', 'info'),
      );
      encFragments.push(platHead, node('p', '', platCheck.explanation));
      if (platCheck.analogEmulationBlocked) {
        encFragments.push(
          callout(
            'Analog / multi-stick non-equivalence warning',
            [platCheck.explanation],
            'conflict',
            'es-analog-warning',
          ),
        );
      }
      if (platCheck.prerequisites.length) {
        encFragments.push(
          callout('Setup prerequisites (verify physically)', platCheck.prerequisites, 'info'),
        );
      }
      if (platCheck.warnings.length) {
        encFragments.push(callout('Platform warnings', platCheck.warnings, 'warn'));
      }
    }
    encoderDetail.replaceChildren(...encFragments);

    // 3. Harness & adapter evaluation.
    const recs = recommendHarnesses(state.profileId, reqs, {
      ...(activeGroup.panel.width !== null ? { panelWidthIn: activeGroup.panel.width } : {}),
      ...(activeGroup.panel.depth !== null ? { panelDepthIn: activeGroup.panel.depth } : {}),
      playerCount,
    });
    const topRec = recs[0];
    recommendSummary.textContent = topRec
      ? `Top recommendation: ${topRec.label} — ${topRec.summary}`
      : 'No harness recommendation available.';
    const hFragments: HTMLElement[] = [];
    if (harnessEval) {
      const hTone =
        harnessEval.status === 'compatible' || harnessEval.status === 'compatible-with-adapter'
          ? 'ok'
          : harnessEval.status === 'incompatible'
            ? 'conflict'
            : 'warn';
      const hHead = node('div', 'es-row');
      hHead.id = 'es-harness-status';
      hHead.append(
        badge(`Harness status: ${harnessEval.status}`, hTone),
        badge(
          `${harnessEval.coveredPartIds.length} covered / ${harnessEval.uncoveredPartIds.length} uncovered`,
          'info',
        ),
        badge(
          `Returns: ${harnessEval.returnCheck.needed} needed / ${harnessEval.returnCheck.available ?? 'discrete'} available (${harnessEval.returnCheck.reachStatus})`,
          harnessEval.returnCheck.reachStatus === 'insufficient' ? 'conflict' : 'info',
        ),
      );
      hFragments.push(hHead);

      const blockers = harnessEval.issues.filter((i) => i.severity === 'blocker');
      const warns = harnessEval.issues.filter((i) => i.severity !== 'blocker');
      if (blockers.length) {
        hFragments.push(
          callout(
            `Harness compatibility blockers (${blockers.length})`,
            blockers.map((b) => `[${b.code}] ${b.message}`),
            'conflict',
            'es-harness-blockers',
          ),
        );
      }
      if (warns.length) {
        hFragments.push(
          callout(
            `Harness review notes (${warns.length})`,
            warns.map((w) => `[${w.code}] ${w.message}`),
            'warn',
          ),
        );
      }
      const budget = harnessBudgetItems(harnessEval);
      if (budget.length) {
        hFragments.push(
          makeTable(
            'Single-counted harness Budget preview (zero duplicate discrete wire allowances)',
            ['Item', 'Qty', 'Replaces discrete wire', 'Notes'],
            budget.map((b) => [
              b.label,
              `${b.quantity} ${b.unit}`,
              b.replacesDiscreteWire ? `Yes (${b.coveredLeadCount} leads)` : 'No (extra/accessory)',
              b.reason,
            ]),
          ),
        );
      }
      if (harnessEval.unusedExtras.length) {
        const extraDet = node('details');
        extraDet.append(
          node('summary', '', `Unused bundle extras (${harnessEval.unusedExtras.length})`),
        );
        const ul = node('ul', 'es-list');
        for (const e of harnessEval.unusedExtras) {
          ul.append(node('li', '', `${e.quantity}× ${e.label} (${e.terminalType})`));
        }
        extraDet.append(ul);
        hFragments.push(extraDet);
      }
    }
    const reqDetails = node('details');
    reqDetails.id = 'es-panel-terminals';
    reqDetails.append(
      node('summary', '', `Derived panel switch terminals (${reqs.length} controls)`),
    );
    reqDetails.append(
      makeTable(
        'Switch terminals from active panel design',
        ['Control', 'Role', 'Variant', 'Terminal'],
        reqs.map((r) => [r.label, r.role, r.variantId ?? 'Generic / unspecified', r.terminalType]),
      ),
    );
    hFragments.push(reqDetails);
    harnessDetail.replaceChildren(...hFragments);

    // 4. 3D Placement & service clearance summary.
    const ctx = groupEnclosureContext(project, activeGroup.panel.id);
    const placementNodes: HTMLElement[] = [node('h2', '', '4. 3D placement & service clearance')];
    if (ctx.enclosure && ctx.installedBoards.length) {
      for (const bp of ctx.installedBoards) {
        const rev = analyzeBoardPlacement(bp, ctx.enclosure);
        const pTone =
          rev.status === 'clear' ? 'ok' : rev.status === 'obstructed' ? 'conflict' : 'warn';
        const row = node('div', 'es-row');
        row.append(
          node('strong', '', `${rev.label} · ${rev.title}`),
          badge(`Placement: ${rev.status}`, pTone),
          badge('Not a qualified fabrication drawing', 'warn'),
        );
        placementNodes.push(row);
        if (rev.conflicts.length) {
          placementNodes.push(
            callout(
              `Clearance conflicts (${rev.conflicts.length})`,
              rev.conflicts.map((c) => c.message),
              'conflict',
            ),
          );
        }
        if (rev.uncheckedDimensions.length) {
          const det = node('details');
          det.append(
            node(
              'summary',
              '',
              `Unchecked mechanical dimensions (${rev.uncheckedDimensions.length})`,
            ),
          );
          const ul = node('ul', 'es-list');
          for (const u of rev.uncheckedDimensions) ul.append(node('li', '', u));
          det.append(ul);
          placementNodes.push(det);
        }
      }
    } else {
      placementNodes.push(
        callout(
          'Placement status: unmeasured (not a qualified fabrication drawing)',
          [
            'No installed PCB placement is recorded on this enclosure yet. Mounting hole offsets, standoff height, header/breakout stack height, plug insertion length, cable bend radius, and cover removal lift remain unchecked.',
          ],
          'warn',
        ),
      );
    }
    placementSec.replaceChildren(...placementNodes);

    // 5. Removable-stick & USB disconnect trace.
    const previewProject: ArtProject = { ...project, wiring: proposal.nextWiring };
    const modTrace = traceRemovableModule(previewProject, activeGroup.id);
    const traceNodes: HTMLElement[] = [
      node('h2', '', '5. Removable module & USB disconnect trace'),
    ];
    const tBadges = node('div', 'es-row');
    tBadges.append(
      badge(
        `USB disconnect: ${modTrace.usbDisconnect.removalCableMode}`,
        modTrace.usbDisconnect.hasDetachableBoundary ? 'info' : 'warn',
      ),
      badge(
        `Slack: ${modTrace.usbDisconnect.slackStatus}`,
        modTrace.usbDisconnect.slackStatus === 'insufficient'
          ? 'conflict'
          : modTrace.usbDisconnect.slackStatus === 'unmeasured'
            ? 'warn'
            : 'info',
      ),
      badge(
        modTrace.zeroCrossPlayerGround
          ? 'Zero cross-player ground chain'
          : 'Cross-player ground conflict',
        modTrace.zeroCrossPlayerGround ? 'ok' : 'conflict',
      ),
      badge(
        modTrace.siblingPreserved ? 'Sibling slots isolated' : 'Sibling conflict',
        modTrace.siblingPreserved ? 'ok' : 'conflict',
      ),
    );
    traceNodes.push(
      tBadges,
      callout(
        'Unplug point during removal (separate from internal switch wiring)',
        [
          modTrace.usbDisconnect.unplugPoint,
          modTrace.usbDisconnect.separationNote,
          ...(modTrace.usbDisconnect.hops.length
            ? [
                'USB path: ' +
                  modTrace.usbDisconnect.hops
                    .map(
                      (h) =>
                        `${h.fromDevice} → ${h.toDevice}${h.unplugHere ? ' [UNPLUG HERE]' : ''}`,
                    )
                    .join(' · '),
              ]
            : []),
          ...(modTrace.usbDisconnect.removalTravelIn !== null
            ? [
                `Removal travel: ${m.length(modTrace.usbDisconnect.removalTravelIn)} · Measured USB slack: ${m.length(modTrace.usbDisconnect.measuredUsbSlackIn)}`,
              ]
            : []),
        ],
        'info',
        'es-usb-disconnect',
      ),
    );
    if (modTrace.usbDisconnect.checks.length) {
      const hasUsbConflict = modTrace.usbDisconnect.checks.some((c) =>
        /power only|duplicate|conflict|multiple|cycle|pinch|strain/i.test(c),
      );
      traceNodes.push(
        callout(
          `USB disconnect checks (${modTrace.usbDisconnect.checks.length})`,
          modTrace.usbDisconnect.checks.slice(0, 8),
          hasUsbConflict ? 'conflict' : 'warn',
          'es-usb-checks',
        ),
      );
    }
    const sampleTraces = [
      ...modTrace.joystickTraces.slice(0, 2),
      ...modTrace.buttonTraces.slice(0, 2),
    ];
    if (sampleTraces.length) {
      traceNodes.push(
        makeTable(
          'End-to-end sample trace (switch → ground return → board pin → USB disconnect)',
          ['Control', 'Wire / Plug', 'Board Pin', 'Ground Return', 'Connector Halves'],
          sampleTraces.map((tr) => [
            tr.controlName,
            `${tr.wireTag ?? 'Held'} · ${tr.plugLabel || '—'}`,
            `${tr.boardName} · ${tr.boardPin}`,
            tr.groundReturn.wireTag
              ? `${tr.groundReturn.wireTag} → ${tr.groundReturn.ultimatePin}${tr.groundReturn.isolatedToPlayer ? ' (isolated)' : ' (CROSS-PLAYER)'}`
              : 'Unassigned',
            tr.connectors
              .filter((c) => c.stage === 'switch-terminal' || c.stage === 'usb-disconnect')
              .map((c) => `${c.sideA} ↔ ${c.sideB}${c.unplugDuringRemoval ? ' [UNPLUG HERE]' : ''}`)
              .join(' | '),
          ]),
          'es-trace-table',
        ),
      );
    }
    const controlIssues = modTrace.allTraces.flatMap((tr) =>
      tr.issues
        .filter(
          (msg) =>
            Boolean(tr.wireId) ||
            Boolean(tr.groundReturn.wireId) ||
            !/Unassigned signal|Missing ground/i.test(msg),
        )
        .map((msg) => `${tr.controlName}: ${msg}`),
    );
    if (controlIssues.length) {
      const hasControlConflict = controlIssues.some((c) =>
        /missing encoder board|missing board|cycle|crosses player/i.test(c),
      );
      traceNodes.push(
        callout(
          `Control wiring trace issues (${controlIssues.length})`,
          controlIssues.slice(0, 8),
          hasControlConflict ? 'conflict' : 'warn',
          'es-trace-issues',
        ),
      );
    }
    const remainingRoutes = modTrace.pinchedOrUnknownRoutes.filter(
      (msg) => !modTrace.usbDisconnect.checks.includes(msg),
    );
    if (remainingRoutes.length) {
      traceNodes.push(
        callout(
          `Pinched or unknown routes (${remainingRoutes.length})`,
          remainingRoutes.slice(0, 6),
          'warn',
          'es-route-checks',
        ),
      );
    }
    traceSec.replaceChildren(...traceNodes);

    // 6. Wiring preview diff & Apply guard.
    const hardBlockerCodes = [
      ...new Set(
        (harnessEval?.issues ?? [])
          .filter((i) => i.severity === 'blocker' && HARD_GLOBAL_BLOCKERS.has(i.code))
          .map((i) => i.code),
      ),
    ];
    const trimmedPlug = state.plugPrefix.trim();
    const invalidPlug = trimmedPlug.length > 48 || /[\p{Cc}\u2028\u2029]/u.test(trimmedPlug);
    const isActiveDock =
      activeGroup.panel.id.startsWith('dock:') || !!activeGroup.panel.removalCable;
    const siblingDockPlugs = new Set<string>();
    if (isActiveDock) {
      const siblingDockTargets = new Set(
        groups
          .filter(
            (g) =>
              g.id !== activeGroup.id && (g.panel.id.startsWith('dock:') || !!g.panel.removalCable),
          )
          .flatMap((g) => g.targets.map((t) => t.id)),
      );
      for (const l of existingWiring.links) {
        if (
          !isDormantTarget(l.target, panels) &&
          siblingDockTargets.has(l.target) &&
          l.plug.trim()
        ) {
          const normPlug = l.plug.trim().toUpperCase();
          siblingDockPlugs.add(normPlug);
          siblingDockPlugs.add(normPlug.replace(/-DISC$/i, ''));
        }
      }
    }
    const duplicateDockPlug =
      isActiveDock &&
      trimmedPlug.length > 0 &&
      (siblingDockPlugs.has(trimmedPlug.toUpperCase()) ||
        siblingDockPlugs.has(trimmedPlug.replace(/-DISC$/i, '').toUpperCase()));
    const plugHold = proposal.holds.find((h) =>
      /Plug label must be single-line|distinct plug label/i.test(h),
    );
    const blockReasons: string[] = [];
    if (hardBlockerCodes.length) {
      blockReasons.push(`resolve compatibility blocker(s) (${hardBlockerCodes.join(', ')})`);
    }
    if (invalidPlug) {
      blockReasons.push('use a single-line plug prefix up to 48 characters');
    } else if (duplicateDockPlug) {
      blockReasons.push(
        `use a distinct plug prefix ("${trimmedPlug}" is already used by a sibling station)`,
      );
    } else if (plugHold) {
      blockReasons.push(plugHold);
    }
    applyBlockedReason = blockReasons.length ? `Apply blocked — ${blockReasons.join('; ')}.` : '';

    previewStatus.textContent = applyBlockedReason
      ? `${applyBlockedReason} (${proposal.holds.length} hold(s))`
      : proposal.changedCount === 0
        ? `No wiring changes · ${proposal.preservedLocked.length} locked · ${proposal.holds.length} hold(s)`
        : `${proposal.boardChanges.length} board change(s) · ${proposal.added.length} added · ${proposal.updated.length} updated · ${proposal.preservedLocked.length} locked · ${proposal.holds.length} hold(s)`;
    footerNote.textContent =
      applyBlockedReason || 'Cancel makes zero changes. Apply commits to the undo history.';
    applyBtn.disabled = Boolean(applyBlockedReason) || proposal.changedCount === 0;

    const pNodes: HTMLElement[] = [];
    if (proposal.holds.length) {
      pNodes.push(
        callout(
          `Wiring holds (${proposal.holds.length})`,
          proposal.holds.slice(0, 10),
          'warn',
          'es-preview-holds',
        ),
      );
    }
    if (proposal.serviceNotes.length) {
      pNodes.push(callout('Service loop & strain relief notes', proposal.serviceNotes, 'info'));
    }
    if (proposal.diff.length) {
      pNodes.push(
        makeTable(
          `Preview diff by wire ID (${proposal.diff.length} entries)`,
          ['Change', 'Wire ID / Tag', 'Control', 'Pin', 'Plug', 'Connector summary'],
          proposal.diff
            .slice(0, 30)
            .map((d) => [
              d.change,
              `${d.tag} (${d.wireId})`,
              d.controlName,
              d.beforePin && d.beforePin !== d.afterPin
                ? `${d.beforePin} → ${d.afterPin ?? ''}`
                : (d.afterPin ?? d.beforePin ?? '—'),
              d.afterPlug ?? d.beforePlug ?? '—',
              d.connectorNote,
            ]),
          'es-preview-diff',
        ),
      );
    }
    previewBody.replaceChildren(...pNodes);
  }

  function render(): void {
    syncInputs();
    renderDynamic();
  }

  stationSelect.onchange = () => {
    const next = groups.find((g) => g.id === stationSelect.value);
    if (!next) return;
    activeGroup = next;
    state = initialGroupState(project, activeGroup, playerCount);
    render();
  };
  profileSelect.onchange = () => {
    const val = profileSelect.value;
    if (!isEncoderProfileId(val)) return;
    state.profileId = val;
    state.chain = encoderProfiles[val].commonGround;
    render();
  };
  platformSelect.onchange = () => {
    targetPlatform = platformSelect.value;
    renderDynamic();
  };
  roleSelect.onchange = () => {
    const val = roleSelect.value;
    if (val === 'single-stick' || val === 'twin-stick' || val === 'wheel' || val === 'pedal') {
      multiStickRole = val;
      renderDynamic();
    }
  };

  stationSec.append(
    node('h2', '', '1. Player / station'),
    labeled('Active station', stationSelect),
    stationInfo,
  );

  const encGrid = node('div', 'es-grid');
  encGrid.append(
    labeled('Encoder model', profileSelect),
    labeled('Target host platform', platformSelect),
  );
  const roleRow = node('div', 'es-grid');
  const orientWrap = node('div', 'es-row');
  orientWrap.append(orientFront, orientUnderside);
  roleRow.append(labeled('Control role', roleSelect), orientWrap);
  encoderSec.append(
    node('h2', '', '2. Encoder, pinout & platform matrix'),
    encGrid,
    roleRow,
    encoderDetail,
  );

  const hTop = node('div', 'es-head');
  hTop.append(node('h2', '', '3. Harness, adapter & USB pass-through'), recommendBtn);
  const hGrid = node('div', 'es-grid');
  hGrid.append(labeled('Plug & wire tag prefix', plugInput), chainWrap);
  harnessSec.append(hTop, recommendSummary, harnessChecksWrap, hGrid, harnessDetail);

  previewSec.append(node('h2', '', '6. Preview changes by wire ID'), previewStatus, previewBody);
  const footerBtns = node('div', 'es-row');
  footerBtns.append(cancelBtn, applyBtn);
  footer.append(footerNote, footerBtns);

  body.append(stationSec, encoderSec, harnessSec, placementSec, traceSec, previewSec, footer);
  dialog.append(eyebrow, title, body);

  dialog.addEventListener(
    'close',
    () => {
      dialog.remove();
      if (trigger?.isConnected) trigger.focus();
      else document.getElementById(triggerId)?.focus();
    },
    { once: true },
  );

  render();
  $('workspace').append(dialog);
  showDialog(dialog);
  stationSelect.focus();
}
