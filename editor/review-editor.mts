import { factor, shown, units, errorMessage } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Body, Measurement } from './equipment-model.mjs';
import type { Fit } from './mount-fit.mjs';
import {
  contactKinds,
  doorOpenings,
  emptyReview,
  evidenceCategories,
  newContact,
  newDoor,
  newPassage,
  newRemoval,
  newVent,
  orientations,
  reviewExample,
  reviewRevision,
  validateReview,
  ventKinds,
  type CabinetReview,
  type ContactKind,
  type DoorFace,
  type DoorOpening,
  type EvidenceCategory,
  type ExtractDir,
  type FaceSide,
  type HingeEdge,
  type Orientation,
  type VentKind,
} from './review-model.mjs';
import { inspectReview, type ReviewFinding, type ReviewStatus } from './review-checks.mjs';
import type { ReviewView } from './review-view.mjs';

interface Actions {
  commit: (doc: Cabinet) => void;
  task: (fn: () => Promise<void>) => void;
  draw: () => void;
  say: (msg: string, bad?: boolean) => void;
}

const subtabs = [
  ['ventilation', 'Ventilation'],
  ['access', 'Access'],
  ['support', 'Support'],
  ['transport', 'Transport'],
  ['evidence', 'Evidence'],
] as const;
type Subtab = (typeof subtabs)[number][0];

const badges: Record<ReviewStatus, string> = {
  conflict: '✕ Conflict',
  'possible conflict': '△ Possible conflict',
  unknown: '? Unknown',
  'within entered limits': '✓ Within limits',
  'not applicable': '— N/A',
};

const order: Record<ReviewStatus, number> = {
  conflict: 0,
  'possible conflict': 1,
  unknown: 2,
  'within entered limits': 3,
  'not applicable': 4,
};

function h<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function btn(label: string, run: () => void, pressed?: boolean) {
  const b = h('button', label);
  b.type = 'button';
  b.onclick = run;
  if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
  return b;
}

function row(...items: HTMLElement[]) {
  const g = h('div', '', 'rev-row');
  g.append(...items);
  return g;
}

function grid(...items: HTMLElement[]) {
  const g = h('div', '', 'cab-fields');
  g.append(...items);
  return g;
}

const dist = (n: number) => shown(n) + ' ' + units();

export function reviewEditor(tab: HTMLElement, actions: Actions) {
  const settings: ReviewView = {
    show: false,
    vent: true,
    doors: true,
    removals: true,
    support: true,
    transport: true,
    passage: null,
    activeDoor: null,
    activeRemoval: null,
    travel: 0,
    conflicts: new Set(),
  };

  let current: Subtab = 'ventilation',
    latest: Cabinet | undefined,
    latestFit: Fit | null = null,
    editing: Cabinet | undefined,
    revDigest = '',
    revVersion = 0,
    draftCat: EvidenceCategory = 'cooling',
    draftSum = '',
    draftSrc = '';
  const open = new Set<string>();
  const summaryBox = h('div', '', 'rev-summary');
  summaryBox.setAttribute('role', 'status');
  const staleBanner = h('div', '', 'rev-stale');
  const findingsBox = h('div', '', 'rev-findings');
  let onInspect: ((f: ReviewFinding) => void) | undefined;

  function paintFindings(doc: Cabinet, fit: Fit | null) {
    const res = inspectReview(doc, fit, revDigest || undefined);
    settings.conflicts.clear();
    for (const f of res.findings) {
      if ((f.status === 'conflict' || f.status === 'possible conflict') && f.inspect)
        settings.conflicts.add(f.inspect.id);
    }
    const count = (s: ReviewStatus) => res.findings.filter((f) => f.status === s).length;
    const conflicts = count('conflict'),
      possible = count('possible conflict'),
      unknown = count('unknown'),
      clear = count('within entered limits');
    summaryBox.textContent = `${conflicts} conflict${conflicts === 1 ? '' : 's'} · ${possible} possible · ${unknown} unknown · ${clear} within limits`;
    summaryBox.classList.toggle('rev-conflict', conflicts > 0);
    summaryBox.classList.toggle('rev-possible', !conflicts && possible > 0);
    const staleCount = res.evidence.filter((e) => !e.current).length;
    staleBanner.hidden = !(revDigest && staleCount > 0);
    staleBanner.textContent =
      staleCount +
      ' recorded observation' +
      (staleCount === 1 ? ' is' : 's are') +
      ' from an earlier cabinet revision. Recheck affected hardware and geometry before relying on them.';
    findingsBox.replaceChildren();
    if (current !== 'evidence') {
      const rows = res.findings
        .filter((f) => f.area === current)
        .sort((a, b) => order[a.status] - order[b.status]);
      if (!rows.length) {
        findingsBox.append(h('p', 'No findings for this area yet.', 'rev-empty'));
      } else {
        for (const f of rows) {
          const card = h('div', '', 'rev-card');
          card.dataset['status'] = f.status;
          const head = h('div', '', 'rev-card-head');
          const badge = h('span', badges[f.status], 'rev-badge');
          badge.dataset['status'] = f.status;
          head.append(h('p', f.pair, 'rev-pair'), badge);
          card.append(head);
          const parts: string[] = [];
          if (f.gap !== undefined) parts.push('Gap ' + dist(f.gap));
          if (f.worst !== undefined) parts.push('Worst ' + dist(f.worst));
          if (f.limit !== undefined) parts.push('Limit ' + dist(f.limit));
          if (f.fraction !== undefined) parts.push('At ' + Math.round(f.fraction * 100) + '%');
          if (parts.length) card.append(h('p', parts.join(' · '), 'rev-meta'));
          card.append(h('p', 'Source: ' + f.source, 'rev-meta'), h('p', f.next, 'rev-next'));
          if (f.inspect) {
            const label =
              f.fraction !== undefined
                ? 'Inspect at ' + Math.round(f.fraction * 100) + '%'
                : 'Inspect in view';
            card.append(btn(label, () => onInspect?.(f)));
          }
          findingsBox.append(card);
        }
      }
    }
    return res;
  }

  function render(doc: Cabinet, fit: Fit | null) {
    if (latest?.id !== doc.id) {
      current = 'ventilation';
      settings.passage = null;
      settings.activeDoor = null;
      settings.activeRemoval = null;
      settings.travel = 0;
      open.clear();
      revDigest = '';
    }
    latest = doc;
    latestFit = fit;

    const seq = ++revVersion;
    void reviewRevision(doc)
      .then((digest) => {
        if (seq !== revVersion || digest === revDigest) return;
        revDigest = digest;
        if (doc.review?.evidence.length) render(doc, latestFit);
      })
      .catch(() => {
        // Keep stale state honest without crashing rendering.
      });

    if (editing === doc) {
      paintFindings(doc, fit);
      return;
    }

    const scroll = tab.parentElement?.scrollTop ?? 0;
    const rev: CabinetReview = structuredClone(doc.review ?? emptyReview());
    const result = paintFindings(doc, fit);

    function save(field = false) {
      if (!latest) return;
      try {
        const review = validateReview(rev);
        const next: Cabinet = { ...latest, schemaVersion: 5, review };
        editing = field ? next : undefined;
        actions.commit(next);
      } catch (err) {
        render(latest, latestFit);
        actions.say(errorMessage(err), true);
      } finally {
        editing = undefined;
      }
    }

    function redrawOnly() {
      if (!latest) return;
      render(latest, latestFit);
      actions.draw();
    }

    function num(label: string, val: Measurement, set: (v: Measurement) => void, raw = false) {
      const wrap = h('label', label);
      const input = h('input');
      input.type = 'number';
      input.step = 'any';
      input.inputMode = 'decimal';
      input.placeholder = 'Unknown';
      input.value = val === null ? '' : raw ? String(val) : shown(val);
      input.onchange = () => {
        if (input.validity.badInput) {
          if (latest) render(latest, latestFit);
          actions.say('Check ' + label + '.', true);
          return;
        }
        set(input.value === '' ? null : input.valueAsNumber / (raw ? 1 : factor()));
        save(true);
      };
      input.onkeydown = (e) => {
        if (e.key === 'Enter') input.blur();
      };
      wrap.append(input);
      return wrap;
    }

    function text(label: string, val: string, set: (v: string) => void, max = 120) {
      const wrap = h('label', label);
      const input = h('input');
      input.maxLength = max;
      input.value = val;
      input.placeholder = 'Unspecified';
      input.onchange = () => {
        set(input.value.trim());
        save(true);
      };
      wrap.append(input);
      return wrap;
    }

    function pick<T extends string>(
      label: string,
      val: T,
      options: readonly (readonly [T, string])[],
      set: (v: T) => void,
      commitChange = true,
    ) {
      const wrap = h('label', label);
      const select = h('select');
      for (const [k, name] of options) {
        const opt = h('option', name);
        opt.value = k;
        opt.selected = k === val;
        select.append(opt);
      }
      select.onchange = () => {
        set(select.value as T);
        if (commitChange) save();
      };
      wrap.append(select);
      return wrap;
    }

    function check(label: string, val: boolean, set: (v: boolean) => void) {
      const wrap = h('label', '', 'rev-check');
      const box = h('input');
      box.type = 'checkbox';
      box.checked = val;
      box.onchange = () => set(box.checked);
      wrap.append(box, h('span', label));
      return wrap;
    }

    function section(id: string, title: string, ...items: HTMLElement[]) {
      const d = h('details');
      const sum = h('summary', title);
      sum.onclick = () => {
        if (d.open) open.delete(id);
        else open.add(id);
      };
      d.open = open.has(id);
      d.append(sum, ...items);
      d.ontoggle = () => {
        if (!d.isConnected) return;
        if (d.open) open.add(id);
        else open.delete(id);
      };
      return d;
    }

    function bodyFields(b: Body) {
      return [
        grid(
          num('Width', b.width, (n) => (b.width = n)),
          num('Height', b.height, (n) => (b.height = n)),
          num('Depth', b.depth, (n) => (b.depth = n)),
          num('Tilt (°)', b.tilt, (n) => (b.tilt = n), true),
        ),
        grid(
          num('From left', b.x, (n) => (b.x = n)),
          num('From rear', b.y, (n) => (b.y = n)),
          num('From floor', b.z, (n) => (b.z = n)),
        ),
      ];
    }

    onInspect = (f: ReviewFinding) => {
      const target = f.inspect;
      if (!target) return;
      settings.show = true;
      if (target.kind === 'vent') {
        settings.vent = true;
        current = 'ventilation';
        open.add('vent-' + target.id);
      } else if (target.kind === 'door') {
        settings.doors = true;
        settings.activeDoor = target.id;
        settings.activeRemoval = null;
        settings.travel = target.fraction ?? 0.5;
        current = 'access';
        open.add('door-' + target.id);
      } else if (target.kind === 'removal') {
        settings.removals = true;
        settings.activeRemoval = target.id;
        settings.activeDoor = null;
        settings.travel = target.fraction ?? 0.5;
        current = 'access';
        open.add('rem-' + target.id);
      } else if (target.kind === 'contact') {
        settings.support = true;
        current = 'support';
        open.add('cnt-' + target.id);
      } else if (target.kind === 'passage') {
        settings.transport = true;
        settings.passage = target.id;
        current = 'transport';
        open.add('pas-' + target.id);
      }
      redrawOnly();
    };

    const tabs = h('div', '', 'rev-tabs');
    for (const [key, label] of subtabs) {
      tabs.append(
        btn(
          label,
          () => {
            current = key;
            if (latest) render(latest, latestFit);
            if (tab.parentElement) tab.parentElement.scrollTop = 0;
          },
          current === key,
        ),
      );
    }

    const hasEntries =
      rev.vents.length +
        rev.doors.length +
        rev.removals.length +
        rev.contacts.length +
        rev.passages.length >
      0;

    tab.replaceChildren(tabs, summaryBox);
    tab.append(
      row(
        btn(
          settings.show ? 'Hide review overlay' : 'Show review overlay',
          () => {
            settings.show = !settings.show;
            redrawOnly();
          },
          settings.show,
        ),
        ...(!hasEntries
          ? [
              btn('Try worked example', () => {
                const ex = reviewExample();
                Object.assign(rev, ex);
                settings.show = true;
                settings.passage = ex.passages[0]?.id ?? null;
                settings.activeDoor = ex.doors[0]?.id ?? null;
                save();
              }),
            ]
          : []),
      ),
    );
    tab.append(
      h(
        'p',
        'Digital checks compare entered geometry only. Never treat cleared items as structural, thermal, electrical, or transport approval.',
        'rev-notice',
      ),
      staleBanner,
    );

    if (current === 'ventilation') {
      tab.append(
        row(
          check('Show vents & air paths', settings.vent, (v) => {
            settings.vent = v;
            actions.draw();
          }),
        ),
        findingsBox,
        h('h2', 'Airflow settings'),
        grid(
          num('Per-face tolerance', rev.tolerance, (n) => (rev.tolerance = n)),
          text('Measurement source', rev.source, (v) => (rev.source = v)),
        ),
        h('h2', 'Add opening or exclusion'),
        row(
          ...(Object.entries(ventKinds) as [VentKind, string][]).map(([k, label]) =>
            btn(label, () => {
              if (rev.vents.length >= 12) return;
              const v = newVent(k);
              rev.vents.push(v);
              open.add('vent-' + v.id);
              settings.show = true;
              settings.vent = true;
              save();
            }),
          ),
        ),
      );
      const faceOpts = (
        ['rear', 'front', 'left', 'right', 'top', 'bottom', 'interior'] as FaceSide[]
      ).map((k) => [k, k] as const);
      for (const [i, v] of rev.vents.entries()) {
        tab.append(
          section(
            'vent-' + v.id,
            v.label + ' · ' + ventKinds[v.kind],
            text('Label', v.label, (s) => (v.label = s), 60),
            grid(
              pick(
                'Kind',
                v.kind,
                Object.entries(ventKinds) as [VentKind, string][],
                (k) => (v.kind = k),
              ),
              pick('Face', v.face, faceOpts, (f) => (v.face = f)),
            ),
            ...bodyFields(v.body),
            grid(
              num('Clearance gap', v.clearance, (n) => (v.clearance = n)),
              num('Air path depth', v.path, (n) => (v.path = n)),
            ),
            text('Manual / filter note', v.manual, (s) => (v.manual = s)),
            row(
              btn('Remove', () => {
                rev.vents.splice(i, 1);
                save();
              }),
            ),
          ),
        );
      }
    }

    if (current === 'access') {
      const travelWrap = h('div', '', 'rev-travel');
      const activeName =
        rev.doors.find((d) => d.id === settings.activeDoor)?.label ??
        rev.removals.find((r) => r.id === settings.activeRemoval)?.label ??
        '';
      if (activeName) {
        const range = h('input');
        range.type = 'range';
        range.min = '0';
        range.max = '100';
        range.step = '1';
        range.id = 'rev-travel';
        range.value = String(Math.round(settings.travel * 100));
        const readout = h('label', activeName + ' · ' + range.value + '%');
        readout.htmlFor = range.id;
        range.oninput = () => {
          settings.travel = range.valueAsNumber / 100;
          readout.textContent = activeName + ' · ' + range.value + '%';
          actions.draw();
        };
        travelWrap.append(readout, range);
        tab.append(travelWrap);
      }
      tab.append(
        row(
          check('Show doors', settings.doors, (v) => {
            settings.doors = v;
            actions.draw();
          }),
          check('Show removals', settings.removals, (v) => {
            settings.removals = v;
            actions.draw();
          }),
        ),
        findingsBox,
        h('h2', 'Service doors'),
        row(
          btn('Add service door', () => {
            if (rev.doors.length >= 8) return;
            const d = newDoor();
            rev.doors.push(d);
            settings.activeDoor = d.id;
            settings.activeRemoval = null;
            settings.show = true;
            settings.doors = true;
            open.add('door-' + d.id);
            save();
          }),
        ),
      );
      const dFaces = (['rear', 'front', 'left', 'right', 'top'] as DoorFace[]).map(
        (k) => [k, k] as const,
      );
      const hinges = (['left', 'right', 'top', 'bottom'] as HingeEdge[]).map(
        (k) => [k, k] as const,
      );
      for (const [i, d] of rev.doors.entries()) {
        tab.append(
          section(
            'door-' + d.id,
            d.label + ' · ' + doorOpenings[d.opening],
            text('Label', d.label, (s) => (d.label = s), 60),
            grid(
              pick('Face', d.face, dFaces, (f) => (d.face = f)),
              pick(
                'Opening',
                d.opening,
                Object.entries(doorOpenings) as [DoorOpening, string][],
                (o) => (d.opening = o),
              ),
            ),
            ...(d.opening === 'hinged'
              ? [
                  grid(
                    pick('Hinge edge', d.hinge, hinges, (e) => (d.hinge = e)),
                    num('Swing (°)', d.swing, (n) => (d.swing = n), true),
                  ),
                ]
              : [num('Pull / slide', d.pull, (n) => (d.pull = n))]),
            ...bodyFields(d.body),
            num('Tool clearance', d.tool, (n) => (d.tool = n)),
            text('Retention / stay note', d.support, (s) => (d.support = s)),
            row(
              btn(
                'Preview motion',
                () => {
                  settings.show = true;
                  settings.doors = true;
                  settings.activeDoor = d.id;
                  settings.activeRemoval = null;
                  redrawOnly();
                },
                settings.activeDoor === d.id,
              ),
              btn('Remove', () => {
                rev.doors.splice(i, 1);
                if (settings.activeDoor === d.id) settings.activeDoor = null;
                save();
              }),
            ),
          ),
        );
      }
      tab.append(
        h('h2', 'Equipment removal paths'),
        row(
          btn('Add display removal', () => {
            if (rev.removals.length >= 16) return;
            const r = newRemoval('display', 'Display removal');
            rev.removals.push(r);
            settings.activeRemoval = r.id;
            settings.activeDoor = null;
            settings.show = true;
            settings.removals = true;
            open.add('rem-' + r.id);
            save();
          }),
          btn('Add marquee removal', () => {
            if (rev.removals.length >= 16) return;
            const r = newRemoval('marquee', 'Marquee removal');
            rev.removals.push(r);
            settings.activeRemoval = r.id;
            settings.activeDoor = null;
            settings.show = true;
            settings.removals = true;
            open.add('rem-' + r.id);
            save();
          }),
        ),
      );
      const dirs = (['front', 'rear', 'left', 'right', 'top'] as ExtractDir[]).map(
        (k) => [k, k] as const,
      );
      for (const [i, r] of rev.removals.entries()) {
        tab.append(
          section(
            'rem-' + r.id,
            r.label + ' · ' + r.direction,
            text('Label', r.label, (s) => (r.label = s), 60),
            grid(
              text('Target ID', r.target, (s) => (r.target = s), 48),
              pick('Direction', r.direction, dirs, (dir) => (r.direction = dir)),
            ),
            num('Travel distance', r.distance, (n) => (r.distance = n)),
            text('Connector access note', r.connector, (s) => (r.connector = s)),
            row(
              btn(
                'Preview motion',
                () => {
                  settings.show = true;
                  settings.removals = true;
                  settings.activeRemoval = r.id;
                  settings.activeDoor = null;
                  redrawOnly();
                },
                settings.activeRemoval === r.id,
              ),
              btn('Remove', () => {
                rev.removals.splice(i, 1);
                if (settings.activeRemoval === r.id) settings.activeRemoval = null;
                save();
              }),
            ),
          ),
        );
      }
    }

    if (current === 'support') {
      const stats = h('div', '', 'rev-stats');
      const massLabel =
        result.totalMassKg === null ? 'Unknown' : Number(result.totalMassKg.toFixed(1)) + ' kg';
      const oh = result.assembled;
      const maxOh = Math.max(oh.overhangLeft, oh.overhangRight, oh.overhangFront);
      for (const [label, value] of [
        ['Measured mass', massLabel],
        ['Max overhang', maxOh > 0 ? dist(maxOh) : '0 ' + units()],
      ]) {
        const box = h('div', '', 'rev-stat');
        box.append(h('span', label), h('strong', value));
        stats.append(box);
      }
      tab.append(
        row(
          check('Show support pads', settings.support, (v) => {
            settings.support = v;
            actions.draw();
          }),
        ),
        stats,
        findingsBox,
        h('h2', 'Restraint & masses'),
        grid(
          text('Restraint method', rev.restraint.method, (s) => (rev.restraint.method = s)),
          text('Anchor location', rev.restraint.location, (s) => (rev.restraint.location = s)),
        ),
        num('Rated load (kg)', rev.restraint.ratedLoad, (n) => (rev.restraint.ratedLoad = n), true),
        row(
          check('Play', rev.restraint.play, (v) => {
            rev.restraint.play = v;
            save();
          }),
          check('Removal', rev.restraint.removal, (v) => {
            rev.restraint.removal = v;
            save();
          }),
          check('Service', rev.restraint.service, (v) => {
            rev.restraint.service = v;
            save();
          }),
        ),
        grid(
          num('Cabinet mass (kg)', rev.masses.cabinet, (n) => (rev.masses.cabinet = n), true),
          num(
            'Controller mass (kg)',
            rev.masses.controller,
            (n) => (rev.masses.controller = n),
            true,
          ),
          num('Other mass (kg)', rev.masses.other, (n) => (rev.masses.other = n), true),
        ),
        h('h2', 'Floor contact points'),
        row(
          ...(Object.entries(contactKinds) as [ContactKind, string][]).map(([k, label]) =>
            btn(label, () => {
              if (rev.contacts.length >= 12) return;
              const c = newContact(k);
              rev.contacts.push(c);
              open.add('cnt-' + c.id);
              settings.show = true;
              settings.support = true;
              save();
            }),
          ),
        ),
      );
      for (const [i, c] of rev.contacts.entries()) {
        tab.append(
          section(
            'cnt-' + c.id,
            c.label + ' · ' + contactKinds[c.kind],
            text('Label', c.label, (s) => (c.label = s), 60),
            pick(
              'Kind',
              c.kind,
              Object.entries(contactKinds) as [ContactKind, string][],
              (k) => (c.kind = k),
            ),
            grid(
              num('Center X', c.x, (n) => (c.x = n)),
              num('Center Y', c.y, (n) => (c.y = n)),
              num('Width', c.width, (n) => (c.width = n)),
              num('Depth', c.depth, (n) => (c.depth = n)),
              num('Lift height', c.height, (n) => (c.height = n)),
            ),
            check('Locking / fixed restraint', c.locking, (v) => {
              c.locking = v;
              save();
            }),
            row(
              btn('Remove', () => {
                rev.contacts.splice(i, 1);
                save();
              }),
            ),
          ),
        );
      }
    }

    if (current === 'transport') {
      tab.append(
        row(
          check('Show passage frame', settings.transport, (v) => {
            settings.transport = v;
            actions.draw();
          }),
        ),
        findingsBox,
        h('h2', 'Stripped envelope (optional)'),
        grid(
          num('Stripped width', rev.strip.width, (n) => (rev.strip.width = n)),
          num('Stripped depth', rev.strip.depth, (n) => (rev.strip.depth = n)),
          num('Stripped height', rev.strip.height, (n) => (rev.strip.height = n)),
        ),
        text('Removed parts', rev.strip.removed, (s) => (rev.strip.removed = s)),
        h('h2', 'Doorways & passages'),
        row(
          btn('Add passage', () => {
            if (rev.passages.length >= 8) return;
            const p = newPassage();
            rev.passages.push(p);
            settings.show = true;
            settings.passage = p.id;
            open.add('pas-' + p.id);
            save();
          }),
        ),
      );
      for (const [i, p] of rev.passages.entries()) {
        tab.append(
          section(
            'pas-' + p.id,
            p.label + ' · ' + (p.stripped ? 'Stripped' : 'Assembled'),
            text('Label', p.label, (s) => (p.label = s), 60),
            grid(
              num('Opening width', p.width, (n) => (p.width = n)),
              num('Opening height', p.height, (n) => (p.height = n)),
              num('Allowance / side', p.allowance, (n) => (p.allowance = n)),
            ),
            pick(
              'Orientation',
              p.orientation,
              Object.entries(orientations) as [Orientation, string][],
              (o) => (p.orientation = o),
            ),
            check('Compare stripped envelope', p.stripped, (v) => {
              p.stripped = v;
              save();
            }),
            row(
              btn(
                settings.passage === p.id ? 'Hide frame' : 'Frame in view',
                () => {
                  settings.show = true;
                  settings.passage = settings.passage === p.id ? null : p.id;
                  redrawOnly();
                },
                settings.passage === p.id,
              ),
              btn('Remove', () => {
                rev.passages.splice(i, 1);
                if (settings.passage === p.id) settings.passage = null;
                save();
              }),
            ),
          ),
        );
      }
    }

    if (current === 'evidence') {
      const catSel = pick(
        'Category',
        draftCat,
        Object.entries(evidenceCategories) as [EvidenceCategory, string][],
        (c) => (draftCat = c),
        false,
      );
      const sumWrap = h('label', 'Observed finding');
      const sumIn = h('input');
      sumIn.maxLength = 160;
      sumIn.value = draftSum;
      sumIn.placeholder = 'e.g. Rear intake stayed unobstructed during 60 min test';
      sumIn.oninput = () => (draftSum = sumIn.value);
      sumWrap.append(sumIn);
      const srcWrap = h('label', 'Instrument / manual / date');
      const srcIn = h('input');
      srcIn.maxLength = 120;
      srcIn.value = draftSrc;
      srcIn.placeholder = 'e.g. IR thermometer, prototype run 2026-12-21';
      srcIn.oninput = () => (draftSrc = srcIn.value);
      srcWrap.append(srcIn);

      tab.append(
        h('h2', 'Record physical observation'),
        catSel,
        sumWrap,
        srcWrap,
        row(
          btn('Record observation', () => {
            const summary = draftSum.trim();
            const source = draftSrc.trim();
            if (!summary) {
              actions.say('Enter an observation summary before recording.', true);
              return;
            }
            if (rev.evidence.length >= 24) {
              actions.say('Maximum 24 observations reached.', true);
              return;
            }
            actions.task(async () => {
              const digest = await reviewRevision({ ...doc, review: rev });
              rev.evidence.unshift({
                id: 'obs-' + Date.now().toString(36),
                category: draftCat,
                summary,
                source: source || 'Unspecified',
                revision: digest,
              });
              draftSum = '';
              draftSrc = '';
              revDigest = digest;
              save();
            });
          }),
        ),
        h('h2', 'Recorded observations (' + rev.evidence.length + ')'),
      );
      if (!rev.evidence.length) {
        tab.append(h('p', 'No physical observations recorded yet.', 'rev-empty'));
      } else {
        for (const [i, item] of rev.evidence.entries()) {
          const isCurrent = revDigest ? item.revision === revDigest : true;
          const card = h('div', '', 'rev-evidence');
          card.dataset['current'] = String(isCurrent);
          const head = h('div', '', 'rev-card-head');
          const badge = h('span', isCurrent ? 'Current revision' : 'Stale — recheck', 'rev-badge');
          badge.dataset['status'] = isCurrent ? 'within entered limits' : 'possible conflict';
          head.append(h('p', evidenceCategories[item.category], 'rev-pair'), badge);
          card.append(
            head,
            h('p', item.summary),
            h('p', item.source + ' · rev ' + item.revision.slice(0, 8), 'rev-meta'),
            row(
              btn('Remove', () => {
                rev.evidence.splice(i, 1);
                save();
              }),
            ),
          );
          tab.append(card);
        }
      }
    }

    if (tab.parentElement) tab.parentElement.scrollTop = scroll;
  }

  return { settings, render };
}
