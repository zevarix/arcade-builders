import {
  choiceField,
  decimalInput,
  fieldGrid as grid,
  labeledField,
  readDecimal,
} from './desktop-dom.mjs';
import { $, shown, units, factor, errorMessage } from './dom.mjs';
import {
  inspectShell,
  cabinetVersion,
  cabinetCodec,
  setPitch,
  type Cabinet,
  type Shell,
} from './cabinet-model.mjs';
import type { Design } from '../model.mjs';
import { download } from './downloads.mjs';
import { current, type MeasuredEnclosure } from './enclosure-measurements.mjs';
import { measuredDraftStore } from './enclosure-measurement-storage.mjs';
import { enclosureDraftStore } from './enclosure-storage.mjs';
import { canonicalJson, enclosureDigest } from './enclosure-model.mjs';
import { bindSlot, pinEnclosure, sourceOf, dockStore, type Box } from './dock-model.mjs';
import { mountSource, type Mount } from './mount-model.mjs';
export { resetMountChecks } from './dock-restore.mjs';
import { followFront } from './form-points.mjs';
import { fitMount, matchLedge, type Fit } from './mount-fit.mjs';
import type { Preview } from './mount-view.mjs';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', id = '') {
  const n = document.createElement(tag);
  n.textContent = text;
  if (id) n.id = 'mount-' + id;
  return n;
}
function button(text: string, fn: () => void, id = '') {
  const b = node('button', text, id);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
const size = (n: number | null) => (n === null ? 'Unknown' : shown(n) + ' ' + units());
const degrees = (n: number | null) => (n === null ? 'Unknown' : Number(n.toFixed(4)) + '°');
async function saved(dock: boolean) {
  if (dock) return (await dockStore.read()).active;
  const e = (await measuredDraftStore.read()).active ?? (await enclosureDraftStore.read()).active;
  return e ? current(e) : null;
}
function options<T extends string>(
  name: string,
  title: string,
  choices: readonly (readonly [T, string])[],
  value: T,
  change: (s: T) => void,
) {
  return choiceField('mount-' + name, title, choices, value, change);
}
function field(
  parent: HTMLElement,
  name: string,
  title: string,
  value: number | null,
  change: (n: number | null) => void,
  angle = false,
  optional = true,
  min = -1000,
) {
  const input = decimalInput(node('input', '', name));
  const multiplier = angle ? 1 : factor();
  input.required = !optional;
  input.min = String(min * multiplier);
  input.max = String((angle ? 89.9999 : 1000) * multiplier);
  input.placeholder = optional ? 'Unknown' : 'Required';
  const original = value === null ? '' : String(Number((value * multiplier).toFixed(6)));
  input.value = original;
  input.onchange = () => {
    if (!input.reportValidity()) {
      input.value = original;
      return;
    }
    const next = readDecimal(input, value, original, multiplier);
    if (next !== undefined && next !== value) change(next);
  };
  parent.append(labeledField(title, input));
}
function note(text: string, warn = false) {
  const p = node('p', text);
  if (warn) p.className = 'mount-warning';
  return p;
}
function widthReport(m: Mount, f: Fit) {
  const w = f.width,
    dock = m.source.kind === 'arcade-builders-dock' ? m.source : null;
  const gap = dock?.receiver.gap;
  const body = node('div', '', 'width');
  const status = (n: number | null, limit: number | null | undefined) =>
    n !== null && limit != null && n < limit - 1e-8;
  body.append(
    note(
      'Available ' +
        size(w.available) +
        ' · ' +
        (dock ? 'Needed ' : 'Span ') +
        size(w.needed) +
        '\nSpare ' +
        size(w.spare),
      status(w.spare, 0),
    ),
  );
  for (const [face, n, limit] of [
    ['Left', w.left, gap?.left],
    ['Right', w.right, gap?.right],
    ['Between', w.between, dock?.receiver.between],
  ] as const) {
    if (face === 'Between' && f.items.length < 2) continue;
    const conflict = dock && status(n, limit ?? 0);
    body.append(
      note(
        face +
          (n !== null && n < 0 && !dock ? ' overhang ' + size(-n) : ' gap ' + size(n)) +
          (dock ? ' · need ' + size(limit ?? null) : '') +
          (conflict ? ' · short' : ''),
        !!conflict,
      ),
    );
  }
  return body;
}
function diagnostics(
  m: Mount,
  f: Fit,
  index: number,
  show: (a: Preview['action'], t: number) => void,
) {
  const group = node('div', '', 'review');
  const item = f.items[index];
  if (!item) return group;
  const { report, slot } = item;
  const hitCount = item.hits.length;
  group.append(
    node('h2', item.label + ' · inspection'),
    note(
      !item.solids.length
        ? 'Geometry missing. Measure the panel placement before checking clearance.'
        : hitCount
          ? hitCount + ' possible intersections'
          : 'No intersections found in checked geometry',
      !!hitCount,
    ),
  );
  for (const hit of item.hits.slice(0, 10)) {
    const text =
      hit.action + ' ' + Math.round(100 * hit.fraction) + '% · ' + hit.part + ' / ' + hit.target;
    group.append(button(text, () => show(hit.action, hit.fraction)));
  }
  if (hitCount > 10) group.append(note('Showing the first ten intersections.'));
  if (item.warnings.length) group.append(note('Review · ' + item.warnings.join(', '), true));
  if (item.unknown.length) group.append(note('Unknown · ' + item.unknown.join(', ')));
  group.append(
    note(
      'Ledge support · ' +
        m.support +
        '\nSliding restraint · ' +
        m.restraint +
        (Math.abs(f.angle) > 1e-8 && m.restraint !== 'secured'
          ? ' · check downslope movement'
          : ''),
      m.restraint === 'missing' || m.support === 'missing',
    ),
  );
  if (slot && report)
    group.append(
      note(
        'Dock support · ' +
          report.support.status +
          '\nLocator · ' +
          report.locator.status +
          '\nRetained · ' +
          slot.retained +
          '\nCable · ' +
          slot.cable,
      ),
    );
  const profileIds = [
    ...new Set(
      item.e.source.design.parts.flatMap((p) => {
        if (p.deckReference) return [p.deckReference.profileId + '/' + p.deckReference.optionId];
        const id = p.catalogVariantId ?? p.hardwareProfileId;
        return id ? [id] : [];
      }),
    ),
  ];
  if (profileIds.length) {
    const idNote = note('Catalog parts · ' + profileIds.join(', '));
    idNote.id = 'mount-catalog-ids';
    group.append(idNote);
    void import('./catalog-browser.mjs')
      .then(({ canonicalCatalogIdentity }) => {
        if (!idNote.isConnected) return;
        const labels = [
          ...new Set(
            profileIds.map((raw) => {
              const id = canonicalCatalogIdentity(raw);
              return id.status === 'unknown' ? id.displayLabel : id.canonicalId;
            }),
          ),
        ];
        idNote.textContent = 'Catalog parts · ' + labels.join(', ');
      })
      .catch(() => undefined);
  }
  const inspectCatalog = button(
    'Inspect parts in catalog',
    () => {
      void import('./catalog-browser.mjs')
        .then(({ openCatalogBrowser }) =>
          openCatalogBrowser({
            ...(profileIds[0] ? { profileId: profileIds[0] } : { category: 'button' }),
            trigger: inspectCatalog,
          }),
        )
        .catch(() => undefined);
    },
    'inspect-catalog',
  );
  group.append(
    inspectCatalog,
    note(
      'Conservative bounds can overlap before contact. Raised dimensions use available references; other dimensions are illustrative. Heights are excluded from fit checks. Check real grip travel, plugs, latch, support and cable slack on a prototype.',
    ),
  );
  return group;
}

interface Actions {
  controller: () => Design;
  project?: () => import('./art-model.mjs').ArtProject | undefined;
  switchProject?: ((next: import('./art-model.mjs').ArtProject) => void) | undefined;
  commit: (c: Cabinet, confirmed?: boolean, description?: string) => void;
  task: (fn: () => Promise<void>) => void;
  question: (title: string, body: string, ok: string, fn: () => void) => void;
  say: (message: string, error: boolean) => void;
  draw: () => void;
}
export function mountEditor(tab: HTMLElement, bar: HTMLElement, actions: Actions) {
  let preview: Preview | null = null,
    doc: Cabinet | undefined;
  let index = 0,
    focus = false,
    spaces = false;
  const status = node('p', '', 'status');
  const playback = node('div', '', 'playback');
  bar.before(playback);
  let request = 0;
  async function compare() {
    const m = doc?.mount;
    const token = ++request;
    if (!m) return;
    if (!status.textContent) status.textContent = 'Checking local revision…';
    try {
      const source = await saved(m.source.kind === 'arcade-builders-dock');
      const digest = source ? await enclosureDigest(canonicalJson(source)) : null;
      if (token !== request) return;
      status.textContent =
        digest === m.digest
          ? 'Matches saved revision'
          : !source
            ? 'No saved source here. The cabinet keeps its own copy.'
            : 'Saved source changed or cabinet copy edited. The cabinet keeps its own copy.';
    } catch {
      if (token === request)
        status.textContent = 'Cannot read the saved source. The cabinet copy is still available.';
    }
  }
  document.addEventListener(
    'close',
    (e) => {
      if (
        e.target instanceof HTMLDialogElement &&
        ['enclosure-planner', 'dock-planner'].includes(e.target.id)
      )
        void compare();
    },
    true,
  );
  let editing = false;
  function editCopy(c: Cabinet, m: Mount, trigger: HTMLButtonElement) {
    const i = index,
      src = m.source;
    const slot = src.kind === 'arcade-builders-dock' ? src.slots[i] : undefined;
    const initial =
      src.kind === 'arcade-builders-enclosure' ? src : slot ? sourceOf(src, slot) : null;
    if (!initial) return;
    const label = slot?.label ?? initial.label;
    actions.task(async () => {
      const { openEnclosureDialog } = await import('./enclosure-dialog.mjs');
      await openEnclosureDialog(actions.controller, download, undefined, {
        trigger,
        initial,
        slot: label,
        apply: async (value) => {
          const source =
            src.kind === 'arcade-builders-dock' && slot
              ? await bindSlot(src, await pinEnclosure(value), slot.id)
              : value;
          const fresh = await mountSource(source, c.shell);
          const mount: Mount = {
            ...fresh,
            at: m.at,
            target: m.target,
            leftRail: m.leftRail,
            rightRail: m.rightRail,
            obstacles: m.obstacles,
            slots: fresh.slots.map((v, j) => (i === j ? v : (m.slots[j] ?? v))),
            ...(m.configurationPlans ? { configurationPlans: m.configurationPlans } : {}),
          };
          const next = { ...c, mount };
          await cabinetCodec.serialize(next);
          const describe = (e: MeasuredEnclosure, a: Mount) => {
            const item = fitMount(c.shell, a, c.equipment, c)?.items[i];
            const warnings = item?.warnings ?? [];
            const dims =
              e.body.kind === 'rectangular'
                ? [e.body.width, e.body.depth].map(size).join(' × ') +
                  ' · rear ' +
                  size(e.body.rearTop) +
                  ' · front ' +
                  size(e.body.frontTop)
                : 'Panel ' + size(e.source.design.panel.width);
            return [
              dims,
              a.digest.slice(0, 8),
              item
                ? item.hits.length + ' possible contacts · ' + item.unknown.length + ' unknowns'
                : 'Fit unknown',
              warnings.length ? 'Fit warnings: ' + warnings.join(', ') : '',
            ]
              .filter(Boolean)
              .join(' · ');
          };
          if (doc !== c) throw Error('The cabinet changed. Reopen the copy.');
          if (
            !confirm(
              'Edit ' +
                label +
                ' in this cabinet only?\nFrom ' +
                describe(initial, m) +
                '\nTo ' +
                describe(value, mount) +
                '\nKeep placement, rails, target and obstacles. Reset support and restraint checks.' +
                (slot
                  ? ' Reset this station’s service and lift settings, tolerances, contacts, latch, cable, access and removal path.'
                  : '') +
                ' Saved sources stay unchanged.',
            )
          )
            return false;
          editing = true;
          try {
            actions.commit(next);
          } finally {
            editing = false;
          }
          return true;
        },
      });
    });
  }
  function planDeck() {
    const cabinet = doc;
    if (!cabinet) return;
    const source = () =>
      cabinet.surfaces?.preview && cabinet.source ? cabinet.source.design : actions.controller();
    actions.task(async () => {
      const { openEnclosureDialog } = await import('./enclosure-dialog.mjs');
      await openEnclosureDialog(source, download, (deck) => bind(false, deck));
    });
  }
  function bind(dock: boolean, deck?: MeasuredEnclosure) {
    const c = doc;
    if (!c) return;
    actions.task(async () => {
      const source = deck ?? (await saved(dock));
      if (!source)
        throw Error(
          dock ? 'Plan and save a dock first.' : 'Plan and save a cabinet-mounted deck first.',
        );
      const mounted = await mountSource(source, c.shell),
        old = c.mount;
      if (old?.digest === mounted.digest) {
        actions.say('This revision is already mounted.', false);
        return;
      }
      if (old) {
        mounted.obstacles = old.obstacles;
        mounted.target = old.target;
      }
      const next: Cabinet = {
        ...c,
        schemaVersion: cabinetVersion({ ...c, mount: mounted }),
        mount: mounted,
      };
      if (c.surfaces) next.surfaces = { ...c.surfaces, preview: false };
      await cabinetCodec.serialize(next);
      const name = source.label + ' · ' + mounted.digest.slice(0, 8);
      actions.question(
        old ? 'Replace mounted revision?' : 'Mount ' + (dock ? 'receiver' : 'deck') + '?',
        (old
          ? 'Replace ' + old.source.label + ' · ' + old.digest.slice(0, 8) + ' with '
          : 'Place ') +
          name +
          ' at X ' +
          size(mounted.at.x) +
          ' from the outside left, on the rear ledge. Review centering and both rail allowances (initially zero). ' +
          (old
            ? 'Placement, station settings, support and restraint reset. Cabinet obstacles and target stay. Undo restores the old mount.'
            : 'Check the datum before measuring.'),
        old ? 'Replace revision' : 'Mount',
        () => {
          index = 0;
          focus = true;
          actions.commit(next);
        },
      );
    });
  }
  const slider = node('input', '', 'travel');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '100';
  slider.step = '0.1';
  playback.setAttribute('role', 'group');
  const caption = node('strong', '', 'case');
  const readout = node('span', '', 'position');
  function show(action: Preview['action'], t: number) {
    if (!preview) return;
    preview.action = action;
    preview.t = t;
    slider.disabled = action === 'seated';
    slider.value = String(t * 100);
    const motion = preview.fit.items[index]?.lid;
    readout.textContent =
      action === 'lid' && motion?.kind === 'hinge'
        ? degrees(motion.openDegrees * t)
        : Math.round(100 * t) + '%';
    slider.setAttribute(
      'aria-valuetext',
      !t ? 'Seated' : (action === 'lid' ? 'Lid open ' : 'Withdrawn ') + readout.textContent,
    );
    for (const b of playback.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.id === 'mount-' + action));
    actions.draw();
  }
  slider.oninput = () => {
    if (preview) show(preview.action, slider.valueAsNumber / 100);
  };
  function play() {
    playback.replaceChildren();
    const item = preview?.fit.items[index];
    if (!item || (!item.lid && !item.remove)) return;
    const name = item.slot ? item.label : 'Deck';
    caption.textContent = name + ' · Preview';
    caption.title = 'Preview only. Movement does not change the saved cabinet.';
    playback.setAttribute('aria-labelledby', caption.id);
    const seated = button('Seated', () => show('seated', 0), 'seated');
    seated.setAttribute('aria-pressed', 'true');
    playback.append(caption, seated);
    if (item.lid) playback.append(button('Open lid', () => show('lid', 1), 'lid'));
    if (item.remove) playback.append(button('Withdraw', () => show('remove', 1), 'remove'));
    for (const b of playback.querySelectorAll('button:not([aria-pressed])'))
      b.setAttribute('aria-pressed', 'false');
    slider.setAttribute('aria-label', name + ' · Preview travel');
    slider.setAttribute('aria-valuetext', 'Seated');
    slider.value = '0';
    slider.disabled = true;
    readout.textContent = '0%';
    const travel = node('div', '', 'control');
    travel.append(slider, readout);
    playback.append(travel);
  }
  function render(c: Cabinet) {
    const scroll = tab.parentElement?.scrollTop ?? 0;
    const last = tab.contains(document.activeElement) ? document.activeElement?.id : null;
    const m = c.mount,
      prior = doc?.mount;
    if (prior?.digest !== m?.digest && !editing) {
      index = 0;
      if (!m) focus = false;
    }
    doc = c;
    const fit = m ? fitMount(c.shell, m, c.equipment, c) : null;
    preview = fit ? { fit, index, focus, spaces, t: 0, action: 'seated' } : null;
    play();
    tab.replaceChildren(node('h2', m ? m.source.label : 'Mount a controller'));
    if (m) {
      tab.append(
        note(
          (m.source.kind === 'arcade-builders-dock' ? 'Receiver' : 'Fixed deck') +
            ' · ' +
            m.digest.slice(0, 8),
        ),
        status,
        note(
          'Preview moves only the selected case from seated (0%) to the end of its path (100%). It does not detach or delete a controller.',
        ),
      );
      if (!fit)
        tab.append(note('Set rear offset, ledge heights and horizontal run in Shell.', true));
      if (m.source.kind === 'arcade-builders-dock') {
        const dock = m.source;
        const cfgBox = node('div', '', 'configs');
        const cfgList =
          dock.schemaVersion === 2 && dock.configurations?.length
            ? dock.configurations
            : [{ id: 'default', label: 'Fighting', kind: 'fight' as const, slots: dock.slots }];
        const activeId =
          dock.schemaVersion === 2 && dock.activeConfigurationId
            ? dock.activeConfigurationId
            : 'default';
        let chosenCfg = cfgList.find((x) => x.id !== activeId)?.id ?? activeId;
        const cfgSelect = options(
          'config-select',
          'Play configuration',
          cfgList.map(
            (cfg) =>
              [
                cfg.id,
                cfg.label + (cfg.id === activeId ? ' (active)' : '') + ' · ' + cfg.slots.length,
              ] as const,
          ),
          chosenCfg,
          (value) => {
            chosenCfg = value;
          },
        );
        const addTwinBtn = button(
          'Add twin-stick set',
          () => {
            actions.task(async () => {
              const { addDockConfiguration } = await import('./dock-config-model.mjs');
              const { dock: nextDock, configuration } = await addDockConfiguration(dock, {
                kind: 'twin-stick',
              });
              const digest = await enclosureDigest(canonicalJson(nextDock));
              actions.commit({ ...c, mount: { ...m, source: nextDock, digest } });
              actions.say(
                'Added ' +
                  configuration.label +
                  ' configuration. Choose Preview & switch to compare fit.',
                false,
              );
            });
          },
          'add-twin',
        );
        const swapBtn = button(
          'Preview & switch',
          () => {
            if (chosenCfg === activeId) {
              actions.say('Choose another configuration to preview a swap.', true);
              return;
            }
            actions.task(async () => {
              const { emptyArtwork } = await import('./art-model.mjs');
              const { previewConfigurationSwap } = await import('./dock-swap-checks.mjs');
              const { openSwapPreviewDialog } = await import('./dock-swap-dialog.mjs');
              const { switchProjectConfiguration } = await import('./dock-restore.mjs');
              const live = actions.project?.();
              const proj = live
                ? { ...live, cabinet: c }
                : {
                    version: 1 as const,
                    design: actions.controller(),
                    cabinet: c,
                    artwork: emptyArtwork(),
                  };
              const swapPreview = await previewConfigurationSwap(
                dock,
                chosenCfg,
                proj.wiring,
                c.id,
              );
              const applied = await openSwapPreviewDialog({
                preview: swapPreview,
                unit: units(),
                trigger: swapBtn,
                project: proj,
                download,
                onApply: async () => {
                  const res = await switchProjectConfiguration(proj, chosenCfg);
                  if (res.ok) {
                    actions.switchProject?.(res.project);
                    if (res.project.cabinet)
                      actions.commit(res.project.cabinet, true, 'Switch dock configuration');
                  }
                },
              });
              actions.say(
                applied
                  ? 'Switched to ' + swapPreview.toLabel + '. Other configurations stayed intact.'
                  : 'Swap canceled. Active hardware stayed unchanged.',
                false,
              );
            });
          },
          'swap-open',
        );
        swapBtn.disabled = cfgList.length < 2;
        const guideBtn = button(
          'Changeover guide',
          () => {
            if (chosenCfg === activeId) {
              actions.say('Choose another configuration to generate a changeover guide.', true);
              return;
            }
            actions.task(async () => {
              const { emptyArtwork } = await import('./art-model.mjs');
              const { changeoverGuideHtml } = await import('./dock-reconcile.mjs');
              const live = actions.project?.();
              const proj = live
                ? { ...live, cabinet: c }
                : {
                    version: 1 as const,
                    design: actions.controller(),
                    cabinet: c,
                    artwork: emptyArtwork(),
                  };
              const html = await changeoverGuideHtml(proj, activeId, chosenCfg, units());
              download(html, 'text/html', 'modular-changeover-guide.html');
              actions.say('Downloaded printable changeover guide.', false);
            });
          },
          'changeover-guide',
        );
        guideBtn.disabled = cfgList.length < 2;
        cfgBox.append(cfgSelect, addTwinBtn, swapBtn, guideBtn);
        tab.append(cfgBox);
      }
      if (m.source.kind === 'arcade-builders-dock' && m.source.slots.length > 1)
        tab.append(
          options(
            'station',
            'Inspect one at a time',
            m.source.slots.map((s, i) => [String(i), s.label] as const),
            String(index),
            (key) => {
              index = Number(key);
              render(c);
              actions.draw();
            },
          ),
        );
      const edit = button('Edit enclosure copy', () => editCopy(c, m, edit), 'edit-copy');
      tab.append(edit);
      if (fit) stationControls(c, m, fit);
      tab.append(node('h2', 'Placement · ' + units()));
      placement(c, m);
      if (fit) {
        tab.append(
          node('h2', 'Ledge depth'),
          note(
            'Along ledge ' +
              size(fit.length) +
              ' · source base ' +
              size(fit.depth) +
              '\nRear gap ' +
              size(fit.rear) +
              ' · front gap ' +
              size(fit.front),
            fit.rear < 0 || (fit.front !== null && fit.front < -1e-8),
          ),
        );
        const depth = fit.depth;
        if (depth !== null && fit.length !== null && Math.abs(depth - fit.length) > 1e-7)
          tab.append(
            button(
              'Match ledge to ' + size(depth),
              () => {
                try {
                  const shell = followFront(c.shell, matchLedge(c.shell, depth, fit.angle));
                  inspectShell(shell);
                  actions.commit({ ...c, shell });
                } catch (err) {
                  actions.say(errorMessage(err), true);
                }
              },
              'match',
            ),
          );
        tab.append(
          node('h2', 'Width at the mount'),
          widthReport(m, fit),
          diagnostics(m, fit, index, show),
        );
      }
      obstacles(c, m);
      tab.append(node('h2', 'Change revision'));
      void compare();
    } else
      tab.append(
        note(
          'Save a cabinet-mounted enclosure for a fixed deck, or a dock with one or more sticks. Each mount keeps its own copy.',
        ),
      );
    const sources = grid();
    sources.append(
      button('Plan enclosure', planDeck, 'plan-deck'),
      button('Plan dock', () => $('plan-dock').click(), 'plan-dock'),
      button('Use saved deck', () => bind(false), 'bind-deck'),
      button('Use saved dock', () => bind(true), 'bind-dock'),
    );
    tab.append(sources);
    if (m)
      tab.append(
        button(
          'Detach mount',
          () =>
            actions.question(
              'Detach mount?',
              'Remove the mounted source and its checks from this cabinet. The saved original stays available. Undo restores the mount.',
              'Detach',
              () => {
                const next: Cabinet = { ...c };
                delete next.mount;
                next.schemaVersion = cabinetVersion(next);
                focus = false;
                actions.commit(next);
              },
            ),
          'detach',
        ),
      );
    if (last) document.getElementById(last)?.focus({ preventScroll: true });
    if (tab.parentElement) tab.parentElement.scrollTop = scroll;
  }

  function update(c: Cabinet, m: Mount, pos = false) {
    const mount = pos ? { ...m, support: 'unknown' as const, restraint: 'unknown' as const } : m;
    actions.commit({ ...c, mount });
  }
  function stationControls(c: Cabinet, m: Mount, fit: Fit) {
    const item = fit.items[index],
      plan = m.slots[index];
    if (!item || !plan) return;
    const tools = grid();
    const zoom = button(
      'Focus mount',
      () => {
        focus = !focus;
        zoom.setAttribute('aria-pressed', String(focus));
        if (preview) preview.focus = focus;
        actions.draw();
      },
      'focus',
    );
    const zones = button(
      'Show spaces',
      () => {
        spaces = !spaces;
        zones.setAttribute('aria-pressed', String(spaces));
        if (preview) preview.spaces = spaces;
        actions.draw();
      },
      'zones',
    );
    zoom.setAttribute('aria-pressed', String(focus));
    zones.setAttribute('aria-pressed', String(spaces));
    tools.append(zoom, zones);
    tab.append(tools);
    const angles = node('div', '', 'angles');
    for (const [j, t] of fit.items.entries()) {
      const conflict =
        t.pitch !== null && m.target !== null && Math.abs(t.pitch - m.target) > 0.0001;
      const card = node('div');
      if (j === index) card.className = 'current';
      card.append(
        node('strong', t.label + ' · ' + degrees(t.pitch)),
        note(
          'Mount ' +
            degrees(fit.angle) +
            ' + source ' +
            degrees(t.assembly.geometry.frame?.slopeDegrees ?? null) +
            (conflict ? ' · off target' : ''),
          conflict,
        ),
        note(
          (t.finished ? 'Finished' : 'Slab') +
            ' · rear ' +
            size(t.rear) +
            ' · front ' +
            size(t.front),
        ),
      );
      angles.append(card);
    }
    tab.append(
      angles,
      note('Panel length along slope · ' + size(item.e.source.design.panel.depth)),
    );
    if (item.e.source.design.panelImage)
      tab.append(note('Image reference only. Keep the original project archive.'));
    const width = c.shell.width,
      panel = item.solids.find((s) => s.kind === 'panel');
    if (!item.slot && width !== null && panel) {
      const xs = panel.points.map((p) => p.x),
        min = Math.min(...xs),
        max = Math.max(...xs);
      const x = m.at.x + (width - min - max) / 2;
      const center = button(
        'Center on outside width',
        () => update(c, { ...m, at: { ...m.at, x } }, true),
        'center',
      );
      center.disabled = Math.abs(x - m.at.x) < 1e-7 || Math.abs(x) > 1000;
      tab.append(
        note(
          'Outside overhang · left ' +
            size(Math.max(0, -min)) +
            ' · right ' +
            size(Math.max(0, max - width)),
        ),
        center,
      );
    }
    if (item.slot) tab.append(note('Case revision · ' + item.slot.digest.slice(0, 8)));
    field(
      tab,
      'target',
      'Target playing angle (°)',
      m.target,
      (target) => update(c, { ...m, target }),
      true,
      true,
      -89.9999,
    );
    if (fit.incompatible)
      tab.append(note('Different source pitches cannot share one target on this receiver.', true));
    else if (fit.suggestion !== null) {
      const a = fit.suggestion;
      const apply = button(
        'Set ledge to ' + degrees(a),
        () => {
          try {
            actions.commit({ ...c, shell: setPitch(c.shell, a) });
          } catch (err) {
            actions.say(errorMessage(err), true);
          }
        },
        'solve',
      );
      apply.disabled = Math.abs(a - fit.angle) < 1e-8;
      tab.append(apply);
    }
    if (item.slot) {
      function change(p: Partial<typeof plan>) {
        update(c, { ...m, slots: m.slots.map((s, i) => (i === index ? { ...s, ...p } : s)) });
      }
      tab.append(
        node('h2', item.label + ' · travel'),
        options(
          'service',
          'Open the lid',
          [
            ['unknown', 'Unknown'],
            ['installed', 'While seated'],
            ['removed', 'After removal'],
          ],
          plan.service,
          (service) => change({ service }),
        ),
        options(
          'lift',
          'Removal direction',
          [
            ['source', 'Saved dock path'],
            ['vertical', 'Cabinet vertical'],
            ['normal', 'Ledge normal'],
          ],
          plan.lift,
          (lift) => change({ lift }),
        ),
      );
      if (plan.lift !== 'source')
        field(
          tab,
          'distance',
          'Travel (' + units() + ')',
          plan.distance,
          (distance) => change({ distance }),
          false,
          true,
          0.0001,
        );
      if (plan.service === 'removed')
        tab.append(note('Inspect lid motion separately in the enclosure planner.'));
    }
  }
  function placement(c: Cabinet, m: Mount) {
    const fields = grid();
    tab.append(
      note(
        'X from outside left. Advance along the slope from the rear ledge. Rise normal to the ledge. Enter rail intrusions at this section, excluding receiver losses.',
      ),
      fields,
    );
    for (const [key, title] of [
      ['x', 'X'],
      ['y', 'Advance'],
      ['z', 'Rise'],
    ] as const)
      field(
        fields,
        key,
        title,
        m.at[key],
        (v) => {
          if (v !== null) update(c, { ...m, at: { ...m.at, [key]: v } }, true);
        },
        false,
        false,
      );
    for (const [key, title] of [
      ['leftRail', 'Left rail'],
      ['rightRail', 'Right rail'],
    ] as const)
      field(fields, key, title, m[key], (v) => update(c, { ...m, [key]: v }, true), false, true, 0);
    tab.append(
      options(
        'support',
        'Support contact',
        [
          ['unknown', 'Unknown'],
          ['measured', 'Measured'],
          ['missing', 'Missing'],
        ],
        m.support,
        (support) => update(c, { ...m, support }),
      ),
      options(
        'restraint',
        'Sliding restraint',
        [
          ['unknown', 'Unknown'],
          ['secured', 'Secured'],
          ['missing', 'Missing'],
        ],
        m.restraint,
        (restraint) => update(c, { ...m, restraint }),
      ),
      note('Recheck both after moving the mount or changing the shell.'),
    );
  }
  function obstacles(c: Cabinet, m: Mount) {
    tab.append(
      node('h2', 'Fixed obstacles · ' + units()),
      note(
        'Use cabinet coordinates from the outside rear left at floor level. Enter the minimum corner and full size.',
      ),
    );
    const dims = ['x', 'y', 'z', 'width', 'depth', 'height'] as const;
    for (const o of m.obstacles) {
      tab.append(
        note(o.label + ' · ' + dims.map((k) => shown(o.box[k])).join(' / ')),
        button('Remove ' + o.label, () =>
          update(c, { ...m, obstacles: m.obstacles.filter((b) => o !== b) }),
        ),
      );
    }
    if (m.obstacles.length >= 16) return;
    const form = node('form', '', 'obstacle');
    const name = node('input', '', 'label');
    name.setAttribute('aria-label', 'Obstacle name');
    name.required = true;
    name.placeholder = 'Obstacle name';
    name.maxLength = 60;
    const fields = grid(),
      box: Box = { x: 0, y: 0, z: 0, width: 0, depth: 0, height: 0 };
    for (const [i, k] of dims.entries())
      field(
        fields,
        'block-' + k,
        k.toUpperCase(),
        null,
        (n) => {
          if (n !== null) box[k] = n;
        },
        false,
        false,
        i < 3 ? -1000 : 0.0001,
      );
    form.append(name, fields, node('button', 'Add obstacle', 'add'));
    form.onsubmit = (event) => {
      event.preventDefault();
      const label = name.value.trim();
      if (!label || /[\p{Cc}]/u.test(label)) {
        actions.say('Enter an obstacle name.', true);
        return;
      }
      for (const k of dims) {
        const input = form.querySelector<HTMLInputElement>('#mount-block-' + k);
        if (!input?.checkValidity()) return;
        box[k] = input.valueAsNumber / factor();
      }
      update(c, { ...m, obstacles: [...m.obstacles, { label, box }] });
    };
    tab.append(form);
  }
  return {
    render,
    compare,
    selected: () => index,
    selectCase(i: number) {
      if (!doc || index === i || !doc.mount?.slots[i]) return;
      index = i;
      render(doc);
      actions.draw();
    },
    inspect: (i: number, action: Preview['action'], fraction: number) => {
      if (!doc || !preview) return;
      index = i;
      render(doc);
      show(action, fraction);
    },
    view: (s: Shell): Preview | null => {
      if (!doc?.mount || s === doc.shell) return preview;
      const fit = fitMount(s, doc.mount, doc.equipment, doc);
      return fit ? { fit, index, focus, spaces, t: 0, action: 'seated' } : null;
    },
  };
}
