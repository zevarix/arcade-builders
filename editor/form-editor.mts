import { checkItem, familyEditor, supportGrid } from './series-editor.mjs';
import { labeledField } from './desktop-dom.mjs';
import { shown, units } from './dom.mjs';
import { formName, wallMounted, pinballPlayfield } from './series-model.mjs';
import { forms, kinds, isForm, blankForm } from './form-model.mjs';
import { descriptions, rollingLabel, type StarterKind } from './form-presets.mjs';
import { formReview } from './form-geometry.mjs';
import { stationEditor } from './station-editor.mjs';
import { motionEditor } from './motion-editor.mjs';
import type { Cabinet } from './cabinet-model.mjs';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', id = '') {
  const n = document.createElement(tag);
  n.textContent = text;
  if (id) n.id = 'cab-' + id;
  return n;
}
function button(id: string, text: string, fn: () => void) {
  const b = node('button', text, id);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function picker(id: string, title: string) {
  const select = node('select', '', id);
  for (const kind of kinds) select.add(new Option(forms[kind], kind));
  return { select, label: labeledField(title, select) };
}
export function starter() {
  const { label, select } = picker('starter', 'Cabinet form');
  select.add(new Option(rollingLabel, 'rolling'), 1);
  const kind = (): StarterKind => {
    const v = select.value;
    return v === 'rolling' || isForm(v) ? v : 'upright';
  };
  const note = node('p', descriptions[kind()], 'starter-note');
  note.setAttribute('aria-live', 'polite');
  select.onchange = () => {
    note.textContent = descriptions[kind()];
  };
  select.setAttribute('aria-describedby', note.id);
  label.className = 'cab-starter';
  return { label, note, kind };
}
interface Actions {
  commit: (c: Cabinet) => void;
  say: (m: string, problem?: boolean) => void;
  draw: () => void;
  question: (title: string, detail: string, label: string, apply: () => void) => void;
  assembly: (trigger: HTMLButtonElement) => void;
  construction: (trigger: HTMLButtonElement) => void;
  blanks: (trigger: HTMLButtonElement) => void;
  plan: (trigger?: HTMLButtonElement) => void;
}
export function formEditor(host: HTMLElement, h: Actions) {
  const size = node('div', '', 'dimensions');
  size.append(...host.childNodes);
  const players = node('div', '', 'players'),
    motion = node('div', '', 'motion');
  const section = node('div', '', 'layout-sections');
  section.role = 'toolbar';
  section.setAttribute('aria-label', 'Shell tools');
  const bar = node('div', '', 'plan-bar');
  const summary = node('p', '', 'form-summary');
  const sheet = button('sheet', 'Export plan', () => h.plan());
  sheet.title = 'Print sheets and save editable cabinet';
  const trial = button('trial', 'Record trial', () => h.plan(trial));
  const blanks = button('blanks', 'Sheet layout', () => h.blanks(blanks));
  const assembly = button('assembly', 'Assembly Studio', () => h.assembly(assembly));
  const construction = button('construction', 'Joinery & cuts', () => h.construction(construction));
  bar.append(summary, sheet, construction, blanks, assembly, trial);
  host.append(bar, section, size, players, motion);
  let latest: Cabinet | undefined;
  const st = stationEditor(players, h),
    mv = motionEditor(motion, h);
  function show(panel: HTMLElement) {
    for (const [tab, b] of tabs) {
      const on = tab === panel;
      tab.hidden = !on;
      b.tabIndex = on ? 0 : -1;
      b.setAttribute('aria-pressed', String(on));
    }
    if (latest) h.draw();
  }
  const tabs = new Map<HTMLElement, HTMLButtonElement>();
  for (const [panel, key, name] of [
    [size, 'size', 'Size'],
    [players, 'players', 'Players'],
    [motion, 'motion', 'Motion'],
  ] as const) {
    const b = button('show-' + key, name, () => show(panel));
    b.setAttribute('aria-controls', panel.id);
    b.onkeydown = (e) => {
      const rows = [...tabs.keys()];
      const i = rows.indexOf(panel);
      const at =
        e.key === 'ArrowLeft'
          ? (i + rows.length - 1) % rows.length
          : e.key === 'ArrowRight'
            ? (i + 1) % rows.length
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? rows.length - 1
                : -1;
      const next = rows[at];
      if (!next) return;
      e.preventDefault();
      show(next);
      tabs.get(next)?.focus();
    };
    section.append(b);
    tabs.set(panel, b);
  }
  show(size);
  const data = node('details', '', 'support');
  const title = node('summary', 'Support and clearance');
  const intro = node('p', 'Changing form keeps dimensions. File → New cabinet loads a starter.');
  const { label, select } = picker('form', 'Form');
  select.add(new Option('Wall mounted', 'wall'));
  select.onchange = () => {
    const kind = select.value;
    if (!latest || (kind !== 'wall' && !isForm(kind))) return;
    h.commit({
      ...latest,
      schemaVersion: latest.schemaVersion >= 7 ? latest.schemaVersion : 7,
      form: { ...(latest.form ?? blankForm(kind)), kind },
    });
  };
  const { grid, fill, hint } = supportGrid(h);
  const checks = node('ul', '', 'form-checks');
  data.append(title, label, intro, hint, grid, checks);
  size.prepend(data);
  const family = familyEditor(size, h);
  function render(c: Cabinet) {
    if (latest?.id !== c.id)
      data.open = c.form?.kind === 'case' || c.form?.kind === 'bartop' || wallMounted(c);
    latest = c;
    const f = c.form ?? blankForm('upright');
    select.value = wallMounted(c) ? 'wall' : f.kind;
    // A fixed installation supplies the family, independent of shell shape.
    label.hidden = intro.hidden =
      c.installation?.kind === 'wall' || c.installation?.kind === 'pedestal' || pinballPlayfield(c);
    fill(c);
    const { frontHeight, checks: rows } = formReview(c, units());
    summary.textContent =
      formName(c) +
      ' · Ledge ' +
      (frontHeight === null ? 'unknown' : shown(frontHeight) + ' ' + units() + ' above floor');
    title.textContent = 'Support and clearance · ' + units();
    checks.replaceChildren(
      ...rows.map((r) => {
        const li = checkItem(
          (r.level === 'conflict' ? 'Conflict · ' : r.level === 'unknown' ? 'Unknown · ' : '') +
            r.message,
        );
        li.dataset['level'] = r.level;
        return li;
      }),
    );
    family(c);
    st.render(c);
    mv.render(c);
  }
  return {
    render,
    reset: () => show(size),
    view: {
      player: st.selected,
      players: () => !host.hidden && !players.hidden,
      motion: () => !host.hidden && !motion.hidden,
      fraction: () => (!host.hidden && !motion.hidden ? mv.fraction() : 1),
    },
  };
}
