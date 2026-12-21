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
  type DoorFace,
  type EvidenceCategory,
  type ExtractDir,
  type FaceSide,
  type HingeEdge,
} from './review-model.mjs';
import { inspectReview, type ReviewFinding, type ReviewStatus } from './review-checks.mjs';
import type { ReviewView } from './review-view.mjs';

interface Actions {
  example: (data: CabinetReview, apply: () => void) => void;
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
    const counts: Record<ReviewStatus, number> = {
      conflict: 0,
      'possible conflict': 0,
      unknown: 0,
      'within entered limits': 0,
      'not applicable': 0,
    };
    for (const f of res.findings) counts[f.status]++;
    const { conflict: conflicts, 'possible conflict': possible, unknown } = counts;
    const clear = counts['within entered limits'];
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
      const wrap = h('label', label),
        input = Object.assign(h('input'), {
          type: 'number',
          step: 'any',
          inputMode: 'decimal',
          placeholder: 'Unknown',
          value: val === null ? '' : raw ? String(val) : shown(val),
        });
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
      const wrap = h('label', label),
        input = Object.assign(h('input'), {
          maxLength: max,
          value: val,
          placeholder: 'Unspecified',
        });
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
      const wrap = h('label', label),
        select = h('select');
      select.append(...options.map(([k, name]) => new Option(name, k, false, k === val)));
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
    const numF = <K extends string>(o: Record<K, Measurement>, k: K, label: string, raw = false) =>
      num(label, o[k], (n) => (o[k] = n), raw);
    const txtF = <K extends string>(o: Record<K, string>, k: K, label: string, max = 120) =>
      text(label, o[k], (s) => (o[k] = s), max);
    const pickF = <K extends string, V extends string>(
      o: Record<K, V>,
      k: K,
      label: string,
      opts: readonly (readonly [V, string])[],
    ) => pick(label, o[k], opts, (v) => (o[k] = v));
    const checkF = <K extends string>(o: Record<K, boolean>, k: K, label: string) =>
      check(label, o[k], (v) => {
        o[k] = v;
        save();
      });
    const toggle = (label: string, key: 'vent' | 'doors' | 'removals' | 'support' | 'transport') =>
      check(label, settings[key], (v) => {
        settings[key] = v;
        actions.draw();
      });
    const same = <T extends string>(xs: readonly T[]) => xs.map((k) => [k, k] as const);
    const entries = <T extends string>(o: Record<T, string>) => Object.entries(o) as [T, string][];
    const del = <T,>(xs: T[], i: number, clean?: () => void) =>
      btn('Remove', () => {
        xs.splice(i, 1);
        clean?.();
        save();
      });

    function section(id: string, title: string, ...items: HTMLElement[]) {
      const d = h('details');
      d.open = open.has(id);
      d.append(h('summary', title), ...items);
      d.ontoggle = () => {
        if (!d.isConnected) return;
        if (d.open) open.add(id);
        else open.delete(id);
      };
      return d;
    }

    function addEntry<T extends { id: string }>(
      xs: T[],
      max: number,
      item: T,
      prefix: string,
      layer: 'vent' | 'doors' | 'removals' | 'support' | 'transport',
      after?: () => void,
    ) {
      if (xs.length >= max) return;
      xs.push(item);
      open.add(prefix + item.id);
      settings.show = true;
      settings[layer] = true;
      after?.();
      save();
    }

    function previewBtn(kind: 'door' | 'removal', id: string) {
      const active = (kind === 'door' ? settings.activeDoor : settings.activeRemoval) === id;
      return btn(
        'Preview motion',
        () => {
          settings.show = true;
          settings[kind === 'door' ? 'doors' : 'removals'] = true;
          settings.activeDoor = kind === 'door' ? id : null;
          settings.activeRemoval = kind === 'removal' ? id : null;
          redrawOnly();
        },
        active,
      );
    }

    function bodyFields(b: Body) {
      return [
        grid(
          numF(b, 'width', 'Width'),
          numF(b, 'height', 'Height'),
          numF(b, 'depth', 'Depth'),
          numF(b, 'tilt', 'Tilt (°)', true),
        ),
        grid(numF(b, 'x', 'From left'), numF(b, 'y', 'From rear'), numF(b, 'z', 'From floor')),
      ];
    }

    const inspectMap = {
      vent: ['vent', 'ventilation', 'vent-'],
      door: ['doors', 'access', 'door-'],
      removal: ['removals', 'access', 'rem-'],
      contact: ['support', 'support', 'cnt-'],
      passage: ['transport', 'transport', 'pas-'],
    } as const;

    onInspect = (f: ReviewFinding) => {
      const target = f.inspect;
      if (!target) return;
      const [layer, sub, prefix] = inspectMap[target.kind];
      settings.show = true;
      settings[layer] = true;
      current = sub;
      open.add(prefix + target.id);
      if (target.kind === 'door' || target.kind === 'removal') {
        settings.activeDoor = target.kind === 'door' ? target.id : null;
        settings.activeRemoval = target.kind === 'removal' ? target.id : null;
        settings.travel = target.fraction ?? 0.5;
      } else if (target.kind === 'passage') settings.passage = target.id;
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
              btn('Try worked example', () =>
                actions.example(rev, () => {
                  const ex = reviewExample();
                  Object.assign(rev, ex, { evidence: rev.evidence });
                  settings.show = true;
                  settings.passage = ex.passages[0]?.id ?? null;
                  settings.activeDoor = ex.doors[0]?.id ?? null;
                  save();
                }),
              ),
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
        row(toggle('Show vents & air paths', 'vent')),
        findingsBox,
        h('h2', 'Airflow settings'),
        grid(
          numF(rev, 'tolerance', 'Per-face tolerance'),
          txtF(rev, 'source', 'Measurement source'),
        ),
        h('h2', 'Add opening or exclusion'),
        row(
          ...entries(ventKinds).map(([k, label]) =>
            btn(label, () => addEntry(rev.vents, 12, newVent(k), 'vent-', 'vent')),
          ),
        ),
      );
      const faceOpts = same<FaceSide>([
        'rear',
        'front',
        'left',
        'right',
        'top',
        'bottom',
        'interior',
      ]);
      for (const [i, v] of rev.vents.entries()) {
        tab.append(
          section(
            'vent-' + v.id,
            v.label + ' · ' + ventKinds[v.kind],
            txtF(v, 'label', 'Label', 60),
            grid(pickF(v, 'kind', 'Kind', entries(ventKinds)), pickF(v, 'face', 'Face', faceOpts)),
            ...bodyFields(v.body),
            grid(numF(v, 'clearance', 'Clearance gap'), numF(v, 'path', 'Air path depth')),
            txtF(v, 'manual', 'Manual / filter note'),
            row(del(rev.vents, i)),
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
        const range = Object.assign(h('input'), {
          type: 'range',
          min: '0',
          max: '100',
          step: '1',
          id: 'rev-travel',
          value: String(Math.round(settings.travel * 100)),
        });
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
        row(toggle('Show doors', 'doors'), toggle('Show removals', 'removals')),
        findingsBox,
        h('h2', 'Service doors'),
        row(
          btn('Add service door', () => {
            const d = newDoor();
            addEntry(rev.doors, 8, d, 'door-', 'doors', () => {
              settings.activeDoor = d.id;
              settings.activeRemoval = null;
            });
          }),
        ),
      );
      const dFaces = same<DoorFace>(['rear', 'front', 'left', 'right', 'top']);
      const hinges = same<HingeEdge>(['left', 'right', 'top', 'bottom']);
      for (const [i, d] of rev.doors.entries()) {
        tab.append(
          section(
            'door-' + d.id,
            d.label + ' · ' + doorOpenings[d.opening],
            txtF(d, 'label', 'Label', 60),
            grid(
              pickF(d, 'face', 'Face', dFaces),
              pickF(d, 'opening', 'Opening', entries(doorOpenings)),
            ),
            ...(d.opening === 'hinged'
              ? [grid(pickF(d, 'hinge', 'Hinge edge', hinges), numF(d, 'swing', 'Swing (°)', true))]
              : [numF(d, 'pull', 'Pull / slide')]),
            ...bodyFields(d.body),
            numF(d, 'tool', 'Tool clearance'),
            txtF(d, 'support', 'Retention / stay note'),
            row(
              previewBtn('door', d.id),
              del(rev.doors, i, () => {
                if (settings.activeDoor === d.id) settings.activeDoor = null;
              }),
            ),
          ),
        );
      }
      const addRemoval = (target: string, label: string) =>
        btn('Add ' + target + ' removal', () => {
          const r = newRemoval(target, label);
          addEntry(rev.removals, 16, r, 'rem-', 'removals', () => {
            settings.activeRemoval = r.id;
            settings.activeDoor = null;
          });
        });
      tab.append(
        h('h2', 'Equipment removal paths'),
        row(addRemoval('display', 'Display removal'), addRemoval('marquee', 'Marquee removal')),
      );
      const dirs = same<ExtractDir>(['front', 'rear', 'left', 'right', 'top']);
      for (const [i, r] of rev.removals.entries()) {
        tab.append(
          section(
            'rem-' + r.id,
            r.label + ' · ' + r.direction,
            txtF(r, 'label', 'Label', 60),
            grid(txtF(r, 'target', 'Target ID', 48), pickF(r, 'direction', 'Direction', dirs)),
            numF(r, 'distance', 'Travel distance'),
            txtF(r, 'connector', 'Connector access note'),
            row(
              previewBtn('removal', r.id),
              del(rev.removals, i, () => {
                if (settings.activeRemoval === r.id) settings.activeRemoval = null;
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
        row(toggle('Show support pads', 'support')),
        stats,
        findingsBox,
        h('h2', 'Restraint & masses'),
        grid(
          txtF(rev.restraint, 'method', 'Restraint method'),
          txtF(rev.restraint, 'location', 'Anchor location'),
        ),
        numF(rev.restraint, 'ratedLoad', 'Rated load (kg)', true),
        row(
          ...(
            [
              ['Play', 'play'],
              ['Removal', 'removal'],
              ['Service', 'service'],
            ] as const
          ).map(([l, k]) => checkF(rev.restraint, k, l)),
        ),
        grid(
          ...(
            [
              ['Cabinet', 'cabinet'],
              ['Controller', 'controller'],
              ['Other', 'other'],
            ] as const
          ).map(([l, k]) => numF(rev.masses, k, l + ' mass (kg)', true)),
        ),
        h('h2', 'Floor contact points'),
        row(
          ...entries(contactKinds).map(([k, label]) =>
            btn(label, () => addEntry(rev.contacts, 12, newContact(k), 'cnt-', 'support')),
          ),
        ),
      );
      for (const [i, c] of rev.contacts.entries()) {
        tab.append(
          section(
            'cnt-' + c.id,
            c.label + ' · ' + contactKinds[c.kind],
            txtF(c, 'label', 'Label', 60),
            pickF(c, 'kind', 'Kind', entries(contactKinds)),
            grid(
              numF(c, 'x', 'Center X'),
              numF(c, 'y', 'Center Y'),
              numF(c, 'width', 'Width'),
              numF(c, 'depth', 'Depth'),
              numF(c, 'height', 'Lift height'),
            ),
            checkF(c, 'locking', 'Locking / fixed restraint'),
            row(del(rev.contacts, i)),
          ),
        );
      }
    }

    if (current === 'transport') {
      tab.append(
        row(toggle('Show passage frame', 'transport')),
        findingsBox,
        h('h2', 'Stripped envelope (optional)'),
        grid(
          ...(['width', 'depth', 'height'] as const).map((k) =>
            numF(rev.strip, k, 'Stripped ' + k),
          ),
        ),
        txtF(rev.strip, 'removed', 'Removed parts'),
        h('h2', 'Doorways & passages'),
        row(
          btn('Add passage', () => {
            const p = newPassage();
            addEntry(rev.passages, 8, p, 'pas-', 'transport', () => (settings.passage = p.id));
          }),
        ),
      );
      for (const [i, p] of rev.passages.entries()) {
        tab.append(
          section(
            'pas-' + p.id,
            p.label + ' · ' + (p.stripped ? 'Stripped' : 'Assembled'),
            txtF(p, 'label', 'Label', 60),
            grid(
              numF(p, 'width', 'Opening width'),
              numF(p, 'height', 'Opening height'),
              numF(p, 'allowance', 'Allowance / side'),
            ),
            pickF(p, 'orientation', 'Orientation', entries(orientations)),
            checkF(p, 'stripped', 'Compare stripped envelope'),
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
              del(rev.passages, i, () => {
                if (settings.passage === p.id) settings.passage = null;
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
        entries(evidenceCategories),
        (c) => (draftCat = c),
        false,
      );
      const draft = (
        label: string,
        val: string,
        max: number,
        ph: string,
        set: (s: string) => void,
      ) => {
        const w = h('label', label),
          inp = Object.assign(h('input'), { maxLength: max, value: val, placeholder: ph });
        inp.oninput = () => set(inp.value);
        w.append(inp);
        return w;
      };
      tab.append(
        h('h2', 'Record physical observation'),
        catSel,
        draft(
          'Observed finding',
          draftSum,
          160,
          'e.g. Rear intake stayed unobstructed during 60 min test',
          (s) => (draftSum = s),
        ),
        draft(
          'Instrument / manual / date',
          draftSrc,
          120,
          'e.g. IR thermometer, prototype run 2026-12-21',
          (s) => (draftSrc = s),
        ),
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
            row(del(rev.evidence, i)),
          );
          tab.append(card);
        }
      }
    }

    if (tab.parentElement) tab.parentElement.scrollTop = scroll;
  }

  return { settings, render };
}
