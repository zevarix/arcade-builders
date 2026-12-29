import { cableText } from './electronics-usb.mjs';
import { $, errorMessage, loadStyles, setDialogBusy, showDialog } from './dom.mjs';
import { autoElectronicsPreview } from './auto-electronics-preview.mjs';
import { fieldGrid, labeledField, glyph, studioIcons } from './desktop-dom.mjs';
import { download } from './downloads.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Wiring } from './wire-model.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import {
  deviceKinds,
  leadKinds,
  emptyElectronics,
  newDevice,
  newLead,
  type Device,
  type Lead,
  type Finding,
  type Electronics,
} from './electronics-model.mjs';
import { bar, button, node, recordForm, select } from './electronics-fields.mjs';
import {
  branches,
  limits,
  measure,
  railText,
  electronicsGuide,
  endpoint,
} from './electronics-guide.mjs';
import {
  draftPlan,
  connected,
  wireFor,
  focusFor,
  references,
  inspectElectronics,
  replaceRecord,
  removeRecord,
  withElectronics,
  type Trace,
} from './electronics-project.mjs';
import { powerSummary } from './electronics-checks.mjs';
import { routeInfo, routeSvg } from './electronics-routes.mjs';
import { locate, attachments } from './electronics-geometry.mjs';

const tabs = {
  trace: 'Trace',
  devices: 'Devices',
  leads: 'Connections',
  checks: 'Checks',
} as const;
type Tab = keyof typeof tabs;
let css: Promise<void> | undefined;

export async function openElectronics(
  c: Cabinet,
  unit: Unit,
  trigger: HTMLButtonElement,
  commit: ((c: Cabinet) => void) | null,
  wiring?: Wiring,
  trace?: Trace,
  onTrace?: (t: Trace) => void,
) {
  await (css ??= loadStyles('./electronics.css').catch((err: unknown) => {
    css = undefined;
    throw err;
  }));
  if (document.getElementById('el-dialog') || !trigger.isConnected) return;
  const dialog = node('dialog', '', 'dialog'),
    title = node('h1', 'Electronics Studio', 'title');
  dialog.setAttribute('aria-labelledby', title.id);
  const body = node('div', '', 'body');
  body.className = 'dialog-body';
  const nav = bar();
  nav.id = 'el-nav';
  const message = node('p', '', 'message');
  message.role = 'status';
  const content = node('div', '', 'content');
  const save = button(
    'Save guide',
    () => {
      void exportGuide();
    },
    'guide',
  );
  const header = bar(node('strong', c.label + (commit ? '' : ' · Inspect only')), save);
  body.append(header, nav, message, content, node('p', limits, 'limits'));
  dialog.append(title, body);
  const measurement = measurements(unit).length;
  let doc = c,
    plan = c.electronics ?? emptyElectronics();
  const refs = references(c, wiring);
  let tab: Tab = 'trace',
    filter = '',
    busy = false,
    editing = false;
  let findings = inspectElectronics(c, plan, wiring);
  let selection = trace ? focusFor(plan, trace) : (plan.devices[0]?.id ?? plan.leads[0]?.id ?? '');
  const device = () => plan.devices.find((d) => d.id === selection);
  const lead = () => plan.leads.find((l) => l.id === selection);
  for (const name of ['trace', 'devices', 'leads', 'checks'] as const) {
    const b = button(
      tabs[name],
      () => {
        tab = name;
        filter = '';
        if (tab === 'devices' && !device()) selection = plan.devices[0]?.id ?? '';
        if (tab === 'leads' && !lead()) selection = plan.leads[0]?.id ?? '';
        render();
      },
      'tab-' + name,
    );
    nav.append(b);
  }
  function note(text = '') {
    message.textContent = text;
  }
  function apply(next: Electronics, id: string) {
    if (!commit) return;
    const changed = withElectronics(doc, next);
    commit(changed);
    doc = changed;
    plan = changed.electronics ?? emptyElectronics();
    findings = inspectElectronics(doc, plan, wiring);
    selection = id;
    filter = '';
    editing = false;
    render('Updated in Cabinet. Save the cabinet to keep this revision.');
    body.scrollTop = 0;
  }
  function form(item: Device | Lead) {
    editing = true;
    note();
    lock(true);
    const isLead = 'from' in item;
    const editor = recordForm(
      structuredClone(item),
      plan,
      refs,
      unit,
      (next) => {
        tab = isLead ? 'leads' : 'devices';
        apply(replaceRecord(plan, next), next.id);
        dialog.querySelector<HTMLElement>('#el-edit')?.focus();
      },
      cancel,
    );
    content.replaceChildren(node('h2', isLead ? 'Connection details' : 'Device details'), editor);
    body.scrollTop = 0;
    editor.querySelector<HTMLElement>('select:enabled,input')?.focus();
  }
  function cancel() {
    const preview = !!dialog.querySelector('#el-auto-preview');
    editing = false;
    render(preview ? 'Proposals discarded.' : 'Edit cancelled.');
    dialog.querySelector<HTMLElement>(preview ? '#el-auto' : 'button[aria-pressed=true]')?.focus();
  }
  function previewWiring() {
    const preview = autoElectronicsPreview(
      doc,
      plan,
      wiring,
      unit,
      (next, id) => {
        tab = 'trace';
        apply(next, id);
        focusRecord();
      },
      cancel,
    );
    editing = true;
    note();
    lock(true);
    content.replaceChildren(preview);
    body.scrollTop = 0;
    preview.querySelector('h2')?.focus();
  }
  function lock(disabled: boolean) {
    for (const b of nav.querySelectorAll('button')) b.disabled = disabled;
    save.disabled = disabled || (!plan.devices.length && !plan.leads.length);
  }
  function addDevice() {
    form(newDevice('load'));
  }
  function addLead() {
    form(newLead('power', device()?.id));
  }
  function actions() {
    const items = bar();
    if (commit) {
      items.append(button('Add device', addDevice, 'add-device'));
      if (plan.devices.length) {
        const auto = button('Auto wiring', previewWiring, 'auto');
        auto.prepend(glyph(studioIcons.wiring));
        items.append(button('Add connection', addLead, 'add-lead'), auto);
      }
    }
    return items;
  }
  async function exportGuide() {
    if (busy) return;
    busy = true;
    lock(true);
    setDialogBusy(dialog, true);
    content.inert = true;
    try {
      const { doc: clean, digest } = await cabinetSnapshot(doc);
      download(
        electronicsGuide(clean, unit, digest, wiring),
        'text/html',
        'electronics-guide.html',
      );
      note('Saved an offline guide with the current measurements and checks.');
    } catch (err) {
      note(errorMessage(err));
    } finally {
      busy = false;
      lock(false);
      setDialogBusy(dialog, false);
      content.inert = false;
      save.focus();
    }
  }
  function showFindings(parent: HTMLElement, rows: Finding[]) {
    const list = node('ul');
    list.className = 'el-notes';
    for (const f of rows) {
      const item = node('li');
      const key = f.lead ?? f.device;
      item.append(node('strong', f.level + ' · '), document.createTextNode(f.message));
      if (key && tab === 'checks') {
        const b = button('Inspect', () => {
          tab = 'trace';
          selection = key;
          filter = '';
          render();
          focusRecord();
        });
        b.setAttribute('aria-label', 'Inspect · ' + f.message);
        item.append(b);
      }
      list.append(item);
    }
    if (list.childElementCount) parent.append(list);
  }
  function focusRecord() {
    dialog.querySelector<HTMLElement>('#el-detail h2')?.focus();
  }
  function drawDetail() {
    const panel = node('section', '', 'detail');
    const d = device(),
      l = lead();
    if (!d && !l) {
      panel.append(
        node('h2', 'Select a device or connection'),
        node(
          'p',
          'Follow a path through the cabinet. Select a connection to see its endpoints and route.',
        ),
      );
      return panel;
    }
    const item = d ?? l;
    if (!item) return panel;
    const heading = node('h2', item.label);
    heading.tabIndex = -1;
    panel.append(heading);
    const tools = bar();
    if (commit) {
      tools.append(button('Edit', () => form(item), 'edit'));
      const remove = button(
        'Remove',
        () => {
          try {
            const next = removeRecord(plan, item.id);
            apply(next, (l ? next.leads[0] : next.devices[0])?.id ?? '');
            dialog.querySelector<HTMLElement>('button[aria-pressed=true]')?.focus();
          } catch (e) {
            note(errorMessage(e));
          }
        },
        'remove',
      );
      tools.append(remove);
    }
    const dest = wireFor(plan, selection);
    if (onTrace && dest)
      tools.append(
        button(
          'Show in Wiring',
          () => {
            dialog.close();
            onTrace(dest);
          },
          'wiring',
        ),
      );
    panel.append(tools);
    if (d) {
      const kind = deviceKinds[d.kind],
        pos = locate(d, attachments(doc));
      panel.append(
        node(
          'p',
          kind +
            ' · ' +
            (d.part ? (refs.parts.get(d.part) ?? 'Missing reference') : 'Separate device'),
        ),
      );
      if (d.kind !== 'vent' && d.kind !== 'filter') {
        panel.append(
          node(
            'p',
            'Input ' +
              measure(d.inputV, 'V') +
              ' · ' +
              d.quantity +
              ' × ' +
              measure(d.amps, 'A') +
              ' · ' +
              measure(d.watts, 'W') +
              ' each',
          ),
        );
      }
      const rail = powerSummary(plan).find((r) => r.device.id === d.id);
      if (rail)
        panel.append(
          node('h3', 'Subtotal / limit'),
          node('p', railText(rail)),
          node('p', rail.loads.map((q) => q.label).join(' · ') || 'No loads recorded'),
        );
      if (d.length !== null)
        panel.append(
          node(
            'p',
            'Segment length ' +
              measurement(d.length) +
              ' · Total ' +
              measurement(d.quantity * d.length),
          ),
        );
      if (d.channels !== null) panel.append(node('p', 'Channels · ' + d.channels));
      panel.append(
        node('p', 'Evidence · ' + d.evidence + ' · ' + (d.source || 'Reference missing')),
        node(
          'p',
          'Port X / Y / Z · ' +
            (pos.at ? measurements(unit).point(pos.at) : 'Unknown') +
            ' · Free space ' +
            measurement(d.clearance),
        ),
      );
      const paths = plan.leads.filter((t) => t.from === d.id || t.to === d.id);
      if (paths.length) {
        const row = bar();
        for (const p of paths)
          row.append(
            button(
              (p.from === d.id ? 'To ' : 'From ') +
                endpoint(plan, p.from === d.id ? p.to : p.from, '') +
                ' · ' +
                p.label,
              () => {
                selection = p.id;
                filter = '';
                tab = 'trace';
                render();
                focusRecord();
              },
            ),
          );
        panel.append(node('h3', 'Attached paths'), row);
      }
    }
    if (l) {
      const r = routeInfo(doc, plan, l);
      const diagram = new DOMParser().parseFromString(
        routeSvg(doc, plan, l),
        'image/svg+xml',
      ).documentElement;
      panel.append(
        node(
          'p',
          leadKinds[l.kind] +
            ' · ' +
            endpoint(plan, l.from, l.fromPort) +
            ' → ' +
            endpoint(plan, l.to, l.toPort),
        ),
        diagram,
      );
      panel.append(node('p', 'Route ' + measurement(r.distance)));
      if (l.kind !== 'air') {
        panel.append(
          node(
            'p',
            'Service loop ' + measurement(l.slack) + ' · Estimate ' + measurement(r.estimate),
          ),
          node(
            'p',
            'Measured cut ' + measurement(l.cut) + ' · Difference ' + measurement(r.remaining),
          ),
        );
        if (cableText(l)) panel.append(node('p', cableText(l)));
        if (l.connector || l.harness)
          panel.append(node('p', [l.harness, l.connector].filter(Boolean).join(' · ')));
        if (l.link)
          panel.append(node('p', 'Wiring · ' + (refs.links.get(l.link) ?? 'Missing lead')));
      }
      for (const [i, p] of l.points.entries())
        panel.append(
          node(
            'p',
            (p.label || 'Waypoint ' + (i + 1)) +
              ' · ' +
              [p.x, p.y, p.z].map(measurement).join(' / '),
          ),
        );
    }
    showFindings(
      panel,
      findings.filter((f) => (f.lead ?? f.device) === selection),
    );
    return panel;
  }
  function traceMap() {
    const map = node('div', '', 'map');
    const ids = connected(plan, selection);
    const rows = branches(plan, filter);
    function entry(row: Device | Lead, kind: 'device' | 'lead') {
      const active = selection === row.id;
      const b = button(row.label, () => {
        const scroll = map.scrollTop;
        selection = row.id;
        render();
        const replacement = dialog.querySelector('#el-map');
        if (replacement) replacement.scrollTop = scroll;
        if (dialog.clientWidth < 690) focusRecord();
        else
          replacement
            ?.querySelector<HTMLButtonElement>('.selected')
            ?.focus({ preventScroll: true });
      });
      b.setAttribute('data-' + kind, row.id);
      b.setAttribute('aria-pressed', String(active));
      b.className = active ? 'selected' : ids.has(row.id) ? 'linked' : '';
      return b;
    }
    for (const { lead: l, device: d, depth } of rows) {
      const row = node('div');
      row.className = 'el-branch';
      row.style.setProperty('--depth', String(Math.min(depth, 5)));
      if (l) {
        const b = entry(l, 'lead');
        b.prepend(
          node('small', leadKinds[l.kind] + ' · ' + endpoint(plan, l.from, l.fromPort) + ' → '),
        );
        if (l.connector || l.toPort)
          b.append(node('small', ' · ' + [l.connector, l.toPort].filter(Boolean).join(' · ')));
        row.append(b);
      }
      if (d) {
        const b = entry(d, 'device');
        b.prepend(node('small', deviceKinds[d.kind]));
        row.append(b);
      } else row.append(node('span', 'Open end'));
      map.append(row);
    }
    if (!rows.length) map.append(node('p', 'No paths of this type yet.'));
    return map;
  }
  function render(msg = '') {
    lock(false);
    note(msg);
    body.scrollTop = 0;
    for (const b of nav.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.id === 'el-tab-' + tab));
    const count = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's');
    const summary = node(
      'p',
      [
        count(plan.devices.length, 'device'),
        count(plan.leads.length, 'connection'),
        count(findings.filter((f) => f.level === 'conflict').length, 'conflict'),
        findings.filter((f) => f.level === 'unknown').length + ' unknown',
      ].join(' · '),
    );
    content.replaceChildren(summary);
    if (tab === 'checks' && (plan.devices.length || plan.leads.length || !commit)) {
      if (!plan.devices.length) {
        content.append(
          node('p', 'No devices to check. Open the editable plan to draft from the cabinet.'),
        );
        return;
      }
      for (const r of powerSummary(plan))
        content.append(node('h3', r.device.label + ' · subtotal / limit'), node('p', railText(r)));
      if (!findings.length)
        content.append(
          node('p', 'No modeled conflict reported. Check remaining measurements on the hardware.'),
        );
      showFindings(content, findings);
      return;
    }
    if (!plan.devices.length && !plan.leads.length && commit) {
      const start = button(
        'Draft from cabinet',
        () => {
          try {
            const p = draftPlan(doc, wiring);
            tab = 'trace';
            apply(p, p.devices[0]?.id ?? '');
            note(
              'Proposed paths only. Verify each connection, including which encoder goes to each player.',
            );
          } catch (e) {
            note(errorMessage(e));
          }
        },
        'draft',
      );
      start.className = 'primary';
      content.append(
        node('h2', 'Start a connection plan'),
        node(
          'p',
          'Draft a proposed power branch and USB hub with installed parts and dock positions. Ratings, port assignments and measurements stay blank. Or add one device at a time.',
        ),
        bar(start, button('Add device', addDevice, 'add-device')),
      );
      return;
    }
    const selectors = fieldGrid();
    if (tab !== 'leads') {
      const list = select(
        'device',
        [['', 'Choose device'], ...plan.devices.map((d): [string, string] => [d.id, d.label])],
        device()?.id ?? '',
      );
      list.onchange = () => pick(list);
      selectors.append(labeledField('Device', list));
    }
    if (tab !== 'devices') {
      const list = select(
        'lead',
        [['', 'Choose connection'], ...plan.leads.map((l): [string, string] => [l.id, l.label])],
        lead()?.id ?? '',
      );
      list.onchange = () => pick(list);
      selectors.append(labeledField('Connection', list));
    }
    function pick(s: HTMLSelectElement) {
      selection = s.value;
      filter = '';
      render();
      dialog.querySelector<HTMLElement>('#' + s.id)?.focus();
    }
    content.append(selectors, actions());
    if (tab === 'trace') {
      const grid = node('div', '', 'grid'),
        left = node('section');
      const kind = select('filter', [['', 'All paths'], ...Object.entries(leadKinds)], filter);
      kind.onchange = () => {
        filter = kind.value;
        const first = branches(plan, filter)[0];
        selection = first?.lead?.id ?? first?.device?.id ?? '';
        render();
        dialog.querySelector<HTMLElement>('#el-filter')?.focus();
      };
      left.append(labeledField('Diagram', kind), traceMap());
      grid.append(left, drawDetail());
      content.append(grid);
    } else content.append(drawDetail());
  }
  dialog.oncancel = (e) => {
    if (busy || editing) e.preventDefault();
    if (editing) cancel();
  };
  dialog.onclose = () => {
    dialog.remove();
    if (trigger.isConnected && document.activeElement === document.body) trigger.focus();
  };
  $('workspace').append(dialog);
  render(
    trace && !selection
      ? 'No matching path yet. Link the control, encoder or Wiring lead in Cabinet.'
      : '',
  );
  showDialog(dialog);
}
