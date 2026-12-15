import { analyzeServiceAccess, bindingRoles, canSupportLid } from './enclosure-service.mjs';
import type { Binding } from './enclosure-service.mjs';
import { validateMeasuredEnclosure } from './enclosure-measurements.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import type { EnclosureGeometry } from './enclosure-geometry.mjs';
import { createServiceReport } from './enclosure-service-report.mjs';
import { createLidView } from './enclosure-lid-view.mjs';

const roles: Record<Binding['role'], string> = {
  attached: 'Moves with lid',
  fixed: 'Fixed to case',
  'moving-leaf': 'Lid hinge leaf',
  'fixed-leaf': 'Case hinge leaf',
  'moving-latch': 'Lid latch',
  'fixed-latch': 'Case latch',
  'moving-keeper': 'Lid keeper',
  'fixed-keeper': 'Case keeper',
  release: 'Release while closed',
  service: 'Service while open',
  'moving-clearance': 'Moves with lid',
  'fixed-clearance': 'Stays in place',
};
const answers = { unknown: 'Unknown', yes: 'Yes', no: 'No' };
export function createServiceEditor(unit: 'in' | 'mm', changed: () => void, onClear: () => void) {
  const prefix = 'enclosure-service-';
  const root = document.createElement('fieldset');
  root.className = 'enclosure-fields enclosure-stack';
  const legend = document.createElement('legend');
  legend.textContent = 'Lid travel and service';
  root.append(legend);
  const info = document.createElement('p');
  info.className = 'group-hint';
  root.append(info);
  function section(parent: HTMLElement) {
    const el = document.createElement('div');
    el.className = 'fields wide';
    parent.append(el);
    return el;
  }
  function label(
    parent: HTMLElement,
    text: string,
    input: HTMLInputElement | HTMLSelectElement,
    key: string,
  ) {
    const wrapper = document.createElement('label');
    if (input instanceof HTMLSelectElement) wrapper.className = 'wide';
    input.id = prefix + key;
    wrapper.append(text, input);
    parent.append(wrapper);
  }
  function select(parent: HTMLElement, key: string, text: string, options: Record<string, string>) {
    const el = document.createElement('select');
    label(parent, text, el, key);
    for (const [value, title] of Object.entries(options)) el.add(new Option(title, value));
    return el;
  }
  function number(parent: HTMLElement, key: string, text: string, angle = false) {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    label(parent, text + ' (' + (angle ? '°' : unit) + ')', input, key);
    const factor = !angle && unit === 'mm' ? 25.4 : 1;
    const display = (n: number) => String(Number((n * factor).toPrecision(12)));
    let raw: number | null = null;
    function read() {
      if (!Number.isFinite(input.valueAsNumber)) throw Error('Enter ' + text.toLowerCase() + '.');
      return raw !== null && input.value === display(raw) ? raw : input.valueAsNumber / factor;
    }
    return {
      set(n?: number | null) {
        raw = n ?? null;
        input.value = raw === null ? '' : display(raw);
      },
      read,
      optional: () => (input.value === '' && !input.validity.badInput ? null : read()),
    };
  }
  const form = section(root);
  const motion = select(form, 'motion', 'Measured motion', {});
  const hinge = section(form);
  const py = number(hinge, 'pivotY', 'Pivot Y'),
    pz = number(hinge, 'pivotZ', 'Pivot Z');
  const open = number(hinge, 'openDegrees', 'Opening angle', true),
    stop = number(hinge, 'stopDegrees', 'Stop limit', true);
  const translation = section(form);
  const dx = number(translation, 'dx', 'Move X'),
    dy = number(translation, 'dy', 'Move Y'),
    dz = number(translation, 'dz', 'Lift Z');
  const assignments = section(form);
  const assignmentsHint = document.createElement('p');
  assignmentsHint.className = 'group-hint wide';
  assignmentsHint.textContent =
    'Assign every item. A closed support must be a rigid load-bearing contact. Include extra layers and moving hardware as measured volumes.';
  const rows = section(assignments);
  assignments.prepend(assignmentsHint);
  const latch = select(form, 'latchEngaged', 'Latch engages when closed', answers);
  const holdGroup = section(form);
  const hold = select(holdGroup, 'holdOpen', 'How the lid stays open', {
    unknown: 'Unknown',
    none: 'No support',
    stay: 'Lid stay',
    controlled: 'Controlled access',
  });
  const pinch = select(form, 'pinchReview', 'Pinch points', {
    unknown: 'Unknown',
    reviewed: 'Reviewed',
    hazard: 'Hazard found',
  });
  const cable = select(form, 'cable', 'Cable during travel', {
    unknown: 'Unknown',
    absent: 'No cable',
    disconnected: 'Disconnect first',
    connected: 'Stays connected',
  });
  const wire = section(form);
  const slack = number(wire, 'availableSlack', 'Available slack'),
    need = number(wire, 'requiredSlack', 'Required slack');
  const bend = number(wire, 'minimumBend', 'Min. bend radius'),
    route = number(wire, 'routedBend', 'Routed radius');
  const strain = select(wire, 'strainRelief', 'Strain relief', answers);
  const controls = document.createElement('div');
  controls.className = 'actions';
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.id = prefix + 'clear';
  clear.textContent = 'Clear lid measurements';
  clear.addEventListener('click', onClear);
  const view = createLidView(unit);
  const report = createServiceReport(unit, (first, second, at, label) =>
    view.inspect(first, second, at, label),
  );
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.textContent = 'View in 3D';
  jump.addEventListener('click', () => view.focus());
  controls.append(jump, clear);
  root.append(controls);
  const preview = document.createElement('div');
  preview.className = 'enclosure-lid-review';
  preview.append(view.root, report.root);
  const selects = new Map<string, HTMLSelectElement>(),
    checks = new Map<string, HTMLInputElement>();
  function update() {
    hinge.hidden = motion.value !== 'continuous' && motion.value !== 'discrete';
    translation.hidden = motion.value !== 'translation';
    wire.hidden = cable.value !== 'connected';
  }
  function stale() {
    preview.hidden = true;
    clear.disabled = true;
    jump.disabled = true;
  }
  form.addEventListener('input', () => {
    update();
    stale();
    changed();
  });
  function readMotion() {
    if (!hinge.hidden) {
      const degrees = open.read();
      if (Math.abs(degrees) < 0.0001 || Math.abs(degrees) > 180)
        throw Error('Enter a nonzero opening angle from −180° to 180°.');
      return {
        kind: 'hinge',
        style: motion.value,
        axis: 'x',
        pivotY: py.read(),
        pivotZ: pz.read(),
        openDegrees: degrees,
        stopDegrees: stop.optional(),
      };
    }
    if (!translation.hidden) {
      const x = dx.read(),
        y = dy.read(),
        z = dz.read();
      if (Math.hypot(x, y, z) < 0.0001) throw Error('Enter a nonzero removal distance.');
      return { kind: 'translation', dx: x, dy: y, dz: z };
    }
    return null;
  }
  function readService() {
    const bindings = Array.from(selects, ([id, input]) => {
      if (!input.value) throw Error('Assign each installation item to its role before previewing.');
      return { id, role: input.value };
    });
    const closedSupportIds = Array.from(checks)
      .filter(([, input]) => input.checked)
      .map(([id]) => id);
    const connection = wire.hidden
      ? { state: cable.value }
      : {
          state: 'connected',
          availableSlack: slack.optional(),
          requiredSlack: need.optional(),
          minimumBend: bend.optional(),
          routedBend: route.optional(),
          strainRelief: strain.value,
        };
    return {
      bindings,
      closedSupportIds,
      motion: readMotion(),
      latchEngaged: latch.value,
      holdOpen: hold.value,
      pinchReview: pinch.value,
      cable: connection,
    };
  }
  return {
    root,
    preview,
    stale,
    summary: report.summary,
    render(doc: MeasuredEnclosure, base: EnclosureDocument, g: EnclosureGeometry) {
      const { service, installation } = doc.measurements;
      const hinged = doc.accessStrategy === 'hinged-top',
        removable = doc.accessStrategy === 'removable-top';
      form.hidden = !hinged && !removable;
      holdGroup.hidden = !hinged;
      info.textContent = hinged
        ? 'Measure the X-axis pivot from the assembly datum. Positive angles raise the front about a rear hinge. Enter the stop as a positive limit.'
        : removable
          ? 'Measure one straight movement from the closed position. X runs right, Y toward the player and Z up. Enter zero for each unchanged axis.'
          : 'Choose Hinged top or Removable top under Service access and preview the case before adding hardware.';
      motion.replaceChildren(new Option('Unknown', ''));
      if (hinged)
        motion.append(
          new Option('Continuous hinge', 'continuous'),
          new Option('Discrete hinges', 'discrete'),
        );
      if (removable) motion.add(new Option('Straight removal', 'translation'));
      const m = service?.motion;
      const h = m?.kind === 'hinge' ? m : null,
        t = m?.kind === 'translation' ? m : null;
      motion.value = h?.style ?? t?.kind ?? '';
      py.set(h?.pivotY);
      pz.set(h?.pivotZ);
      open.set(h?.openDegrees);
      stop.set(h?.stopDegrees);
      dx.set(t?.dx);
      dy.set(t?.dy);
      dz.set(t?.dz);
      rows.replaceChildren();
      selects.clear();
      checks.clear();
      const saved = new Map(service?.bindings.map((b) => [b.id, b.role]));
      for (const v of installation?.volumes ?? []) {
        const input = select(rows, 'role-' + selects.size, v.label, { '': 'Choose role' });
        for (const role of bindingRoles(base, v)) input.add(new Option(roles[role], role));
        input.value = saved.get(v.id) ?? '';
        selects.set(v.id, input);
      }
      for (const s of installation?.supports.filter(canSupportLid) ?? []) {
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = prefix + 'support-' + checks.size;
        input.checked = service?.closedSupportIds.includes(s.id) ?? false;
        const wrapper = document.createElement('label');
        wrapper.className = 'wide lid-contact';
        wrapper.append(input, 'Supports closed lid · ' + s.label);
        rows.append(wrapper);
        checks.set(s.id, input);
      }
      assignments.hidden = !selects.size && !checks.size;
      latch.value = service?.latchEngaged ?? 'unknown';
      hold.value = service?.holdOpen ?? 'unknown';
      pinch.value = service?.pinchReview ?? 'unknown';
      const c = service?.cable;
      cable.value = c?.state ?? 'unknown';
      const connected = c?.state === 'connected' ? c : null;
      slack.set(connected?.availableSlack);
      need.set(connected?.requiredSlack);
      bend.set(connected?.minimumBend);
      route.set(connected?.routedBend);
      strain.value = connected?.strainRelief ?? 'unknown';
      clear.hidden = !service;
      clear.disabled = false;
      jump.disabled = false;
      preview.hidden = false;
      update();
      const analysis =
        installation && service ? analyzeServiceAccess(base, { ...service, installation }) : null;
      view.render(base, g, installation, analysis);
      report.render(analysis);
    },
    async apply(doc: MeasuredEnclosure, reset = false) {
      const current = doc.measurements.installation;
      const installation = reset
        ? current?.volumes.length || current?.supports.length || current?.allowance != null
          ? current
          : null
        : (current ?? {
            enclosureId: doc.id,
            sourceSha256: doc.source.sha256,
            datumLabel: doc.datumLabel,
            allowance: null,
            volumes: [],
            supports: [],
          });
      return validateMeasuredEnclosure({
        ...doc,
        measurements: { ...doc.measurements, installation, service: reset ? null : readService() },
      });
    },
  };
}
