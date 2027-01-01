import { $, errorMessage, readout, showDialog, units } from './dom.mjs';
import { node, button } from './legend-elements.mjs';
import { showConfirmation } from './confirmation.mjs';
import type { Design } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { machiningMeasure } from './machining-model.mjs';
import type { Unit } from './plan-document.mjs';
import { download } from './downloads.mjs';
import { openMachining } from './machining-view.mjs';
import {
  machiningTargets,
  applyMachining,
  deckMachiningTarget,
  stationSchedule,
  type MachiningTarget,
} from './machining-cabinet.mjs';
import { cabinetMachining, controllerMachining } from './machining-guide.mjs';

function printer(name: string, file = name) {
  return async (d: Design, preview: boolean, unit: Unit, refs: ReadonlyMap<string, string>) => {
    const html = await controllerMachining(d, name, unit, preview, refs);
    const base = file
      .replace(/[^a-z0-9]+/gi, '-')
      .slice(0, 45)
      .replace(/^-+|-+$/g, '');
    download(
      html,
      'text/html;charset=utf-8',
      'machining-' + (base || 'panel') + (preview ? '-preview' : '') + '.html',
    );
  };
}

export async function controllerPanel(
  read: () => Design,
  commit: (d: Design, message: string) => void,
  partId?: string,
) {
  const current = read();
  const name = current.title ?? 'Current controller';
  await openMachining({
    design: structuredClone(current),
    unit: units(),
    name,
    ...(partId ? { partId } : {}),
    print: printer(name),
    save(d) {
      if (read() !== current) throw Error('Controller changed. Reopen machining on this revision.');
      commit(d, 'Machining updated. Undo is available.');
      return Promise.resolve();
    },
  });
}

function confirmCase(t: MachiningTarget, trigger: HTMLElement) {
  const dialog = node('dialog', 'cab-dialog');
  dialog.id = 'mc-confirmation';
  const heading = 'Update ' + t.label + '?';
  dialog.setAttribute('aria-label', heading);
  dialog.append(
    node('h1', '', heading),
    node(
      'p',
      '',
      (t.slot === null
        ? 'This replaces only the cabinet snapshot.'
        : 'Save the current cabinet first to keep a copy. This clears the selected case’s layer, installation and lid measurements, slot fit, cable and removal checks, plus shared mount support and restraint. Other cases keep their measurements.') +
        ' The separate Controller is unchanged. Workshop records stay with the earlier cabinet revision. Cabinet Undo restores that revision.',
    ),
  );
  $('workspace').append(dialog);
  return new Promise<boolean>((resolve) => {
    dialog.addEventListener('close', () => resolve(false), { once: true });
    showConfirmation(dialog, {
      label: 'Update panel',
      confirmId: 'mc-confirm',
      cancelId: 'mc-back',
      apply: () => resolve(true),
      fallback: () => trigger,
    });
  });
}

export async function cabinetPanels(
  read: () => Cabinet | undefined,
  commit: (c: Cabinet, confirmed: boolean, description: string) => void,
) {
  const c = read();
  if (!c) return;
  const unit = units(),
    m = machiningMeasure(unit);
  const targets = machiningTargets(c);
  const deck = c.mount ? null : deckMachiningTarget(c);
  const stations = stationSchedule(c);
  const dialog = node('dialog');
  dialog.id = 'mc-dialog';
  dialog.setAttribute('aria-labelledby', 'mc-title');
  const title = node('h1', '', 'Controller machining');
  title.id = 'mc-title';
  const body = node('div', 'dialog-body');
  body.style.overflowWrap = 'anywhere';
  const status = node('p', 'group-hint');
  status.role = 'status';
  status.id = 'mc-status';
  const group = node('div');
  group.style.cssText = 'display:grid;gap:10px';
  body.append(
    node('strong', '', c.label),
    node(
      'p',
      'group-hint',
      targets.length && deck
        ? 'Choose a pinned controller panel or edit the player deck directly. Each keeps its own openings, plates, mounts and recesses.'
        : deck
          ? 'Edit the existing player deck directly without creating a second controller. Visible diameters stay separate from measured bores.'
          : targets.length
            ? 'Choose one workpiece. Each panel keeps its own recesses, openings and mounts.'
            : 'This cabinet has no linked controller panel or player stations.',
    ),
    group,
  );
  let busy = false;
  async function downloadDeckSchedule(target: Cabinet, u: Unit, preview = false) {
    const { doc, digest } = await cabinetSnapshot(target);
    download(
      cabinetMachining(doc, u, digest, undefined, undefined, preview),
      'text/html;charset=utf-8',
      'machining-' + digest.slice(0, 12) + (preview ? '-preview' : '') + '.html',
    );
  }
  async function downloadDeckDxf(target: Cabinet, u: Unit, preview = false) {
    const [{ doc, digest }, { storeZip }, { buildDeckDxfPackage }, { inspectDeckMachining }] =
      await Promise.all([
        cabinetSnapshot(target),
        import('./archive.mjs'),
        import('./machining-deck-dxf.mjs'),
        import('./machining-deck-checks.mjs'),
      ]);
    const plan = inspectDeckMachining(doc, u);
    const pkg = buildDeckDxfPackage(doc, u, {
      ...(plan ? { plan } : {}),
      ...(preview ? { preview: true } : {}),
    });
    const zip = storeZip(
      pkg.files.map((f) => ({ name: f.name, data: new TextEncoder().encode(f.content) })),
    );
    download(
      zip,
      'application/zip',
      'deck-dxf-' + digest.slice(0, 12) + (preview ? '-preview' : '') + '-' + u + '.zip',
    );
    return pkg;
  }
  async function editDeck(trigger: HTMLButtonElement) {
    if (busy || !c) return;
    busy = true;
    try {
      const [{ openDeckMachining }, { inspectDeckMachining }, { stationChecks }] =
        await Promise.all([
          import('./machining-deck-view.mjs'),
          import('./machining-deck-checks.mjs'),
          import('./station-geometry.mjs'),
        ]);
      const changed = await openDeckMachining(c, unit, {
        save(next) {
          if (read() !== c) throw Error('Cabinet changed. Reopen machining.');
          if (next === c) return;
          commit(next, false, 'Machining · Player deck');
          if (read() === c) throw Error('Could not apply player deck machining.');
        },
        hooks: {
          fullChecks: true,
          plan: (draftCab, u, extra, resolve) => {
            const p = inspectDeckMachining(
              draftCab,
              u,
              extra.length || resolve
                ? { ...(extra.length ? { conflicts: extra } : {}), ...(resolve ? { resolve } : {}) }
                : undefined,
            );
            if (p)
              for (const sc of stationChecks(draftCab))
                if (sc.level === 'conflict')
                  p.warnings.push('Layout (visible envelope) · ' + sc.message);
            return p;
          },
          exportDxf: async (draftCab, u) => {
            await downloadDeckDxf(draftCab, u, draftCab !== c);
          },
          printSchedule: (draftCab, u) => downloadDeckSchedule(draftCab, u, draftCab !== c),
        },
      });
      if (changed) dialog.close();
      else trigger.focus();
    } catch (e) {
      status.textContent = errorMessage(e);
    } finally {
      busy = false;
    }
  }
  async function edit(t: MachiningTarget, trigger: HTMLButtonElement) {
    if (busy) return;
    busy = true;
    try {
      const name = c?.label + ' · ' + t.label;
      const changed = await openMachining({
        name,
        design: structuredClone(t.design),
        unit,
        print: printer(name, t.label + ' ' + t.revision.slice(0, 12)),
        async save(d) {
          if (!c || read() !== c) throw Error('Cabinet changed. Reopen machining.');
          const next = await applyMachining(c, t, d);
          if (next === c) return;
          if (!(await confirmCase(t, trigger)))
            throw Error('Panel unchanged. Your preview is still here.');
          if (read() !== c) throw Error('Cabinet changed. Reopen machining.');
          commit(next, false, 'Machining · ' + t.label);
          if (read() === c) throw Error('Could not apply this panel. Check cabinet limits.');
        },
      });
      if (changed) dialog.close();
      else trigger.focus();
    } catch (e) {
      status.textContent = errorMessage(e);
    } finally {
      busy = false;
    }
  }
  if (deck) {
    const openDeck = button('Edit player deck machining', () => void editDeck(openDeck), 'primary');
    openDeck.id = 'mc-deck-edit';
    openDeck.style.cssText = 'width:100%;min-height:44px;white-space:normal;height:auto';
    openDeck.setAttribute('aria-haspopup', 'dialog');
    const row = node('div');
    row.append(
      openDeck,
      node(
        'small',
        'group-hint',
        [deck.width, deck.depth, deck.thickness].map(m).join(' × ') +
          ' · ' +
          deck.mode +
          ' · ' +
          deck.stationCount +
          (deck.stationCount === 1 ? ' station' : ' stations') +
          ' · ' +
          deck.controlCount +
          ' controls' +
          (deck.pitch !== null ? ' · ' + readout(deck.pitch, 2) + '° pitch' : ''),
      ),
    );
    group.append(row);
  }
  for (const [i, t] of targets.entries()) {
    const open = button(t.label, () => void edit(t, open));
    open.id = 'mc-panel-' + i;
    open.style.cssText = 'width:100%;min-height:44px;white-space:normal;height:auto';
    open.setAttribute('aria-haspopup', 'dialog');
    const row = node('div');
    const p = t.design.panel;
    row.append(
      open,
      node(
        'small',
        'group-hint',
        [p.width, p.depth, p.thickness].map(m).join(' × ') +
          ' · ' +
          t.design.parts.length +
          ' controls · ' +
          t.revision.slice(0, 12),
      ),
    );
    group.append(row);
  }
  if (stations.length) {
    body.append(
      node('h2', '', 'Station measurements'),
      node(
        'p',
        'group-hint',
        'Layout positions · X right and Y toward the player from the rear left of the deck. Rotation is included. Measure each bore separately from the outside diameter.',
      ),
    );
    for (const s of stations) {
      const area = node('details');
      const label = node('summary', '', s.label + ' · ' + s.controls.length + ' controls');
      label.style.cssText = 'padding:10px 0;min-height:44px;cursor:pointer';
      area.append(label);
      for (const p of s.controls) {
        const row = node('p');
        row.append(
          node('strong', '', p.label + ' · ' + p.kind),
          node('br'),
          'X ' + m(p.x) + ' / Y ' + m(p.y) + ' · Outside Ø ' + m(p.diameter),
        );
        area.append(row);
      }
      body.append(area);
    }
  }
  if (!targets.length || stations.length)
    body.append(
      node(
        'p',
        'group-hint',
        deck
          ? 'Player deck machining edits the existing stations directly. Separate controller snapshots and mounted cases stay independent under Controller or Mount.'
          : 'To plan actual openings, measure and lay out the panel in Controller. Use Cabinet → Controller → Use current controller for a separate snapshot, or attach a measured case under Mount.',
      ),
    );
  let dxfBtn: HTMLButtonElement | null = null;
  const setButtons = (off: boolean) => {
    report.disabled = off;
    if (dxfBtn) dxfBtn.disabled = off;
  };
  const report = button(
    'Download machining schedule',
    () => {
      if (busy) return;
      busy = true;
      setButtons(true);
      void downloadDeckSchedule(c, unit)
        .then(() => {
          status.textContent = 'Open the HTML to review or print this cabinet revision.';
        })
        .catch((e: unknown) => {
          status.textContent = errorMessage(e);
        })
        .finally(() => {
          busy = false;
          setButtons(false);
        });
    },
    'primary',
  );
  report.id = 'mc-print';
  report.style.cssText = 'min-height:44px;white-space:normal;height:auto;margin-top:12px';
  body.append(report);
  if (c.players && !c.mount) {
    dxfBtn = button('Download deck DXF ZIP', () => {
      if (busy) return;
      busy = true;
      setButtons(true);
      void downloadDeckDxf(c, unit)
        .then((pkg) => {
          status.textContent =
            'Downloaded ' +
            pkg.dxfFiles.length +
            ' DXF file' +
            (pkg.dxfFiles.length === 1 ? '' : 's') +
            ' + operations.json (' +
            pkg.manifest.exported.length +
            ' exported, ' +
            pkg.manifest.withheld.length +
            ' withheld).';
        })
        .catch((e: unknown) => {
          status.textContent = errorMessage(e);
        })
        .finally(() => {
          busy = false;
          setButtons(false);
        });
    });
    dxfBtn.id = 'mc-deck-dxf';
    dxfBtn.style.cssText = 'min-height:44px;white-space:normal;height:auto;margin-top:8px';
    body.append(dxfBtn);
  }
  body.append(status);
  dialog.append(title, body);
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  $('workspace').append(dialog);
  return new Promise<void>((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve();
    };
    showDialog(dialog);
  });
}
