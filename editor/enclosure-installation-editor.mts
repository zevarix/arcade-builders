import { boardEditor, boardChecks } from './pcb-editor.mjs';
import { assemblyMap, boardVolumes } from './pcb-profile.mjs';
import { analyzeInstalledGeometry, occupiedRoles, emptyRoles } from './enclosure-installed.mjs';
import type { InstalledPlan, InstalledReport, Volume, Support } from './enclosure-installed.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import { validateMeasuredEnclosure } from './enclosure-measurements.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { installationSummary, showInstallationDetail } from './enclosure-installation-report.mjs';

const roleNames: Record<Volume['role'], string> = {
  'installed-part': 'Installed part',
  'fixed-obstruction': 'Fixed obstruction',
  protrusion: 'Protrusion',
  'other-occupied': 'Other hardware',
  'control-travel': 'Control travel',
  'connector-access': 'Connector access',
  'cable-bend': 'Cable bend',
  service: 'Service space',
  'other-clearance': 'Other clearance',
};

export function createInstallationEditor(
  unit: 'in' | 'mm',
  changed: () => void,
  removeItem: () => void,
) {
  const scale = unit === 'mm' ? 25.4 : 1;
  const root = document.createElement('fieldset');
  root.className = 'enclosure-fields enclosure-stack';
  const title = document.createElement('legend');
  title.textContent = 'Hardware, clearance and supports';
  root.append(title);
  const prefix = 'enclosure-install-';
  function section(parent: HTMLElement) {
    const group = document.createElement('div');
    group.className = 'fields wide';
    parent.append(group);
    return group;
  }
  function hint(parent: HTMLElement, text: string) {
    const p = document.createElement('p');
    p.className = 'group-hint wide';
    p.textContent = text;
    parent.append(p);
    return p;
  }
  function field<K extends 'select' | 'input'>(
    parent: HTMLElement,
    id: string,
    text: string,
    tag: K,
  ) {
    const label = document.createElement('label'),
      input = document.createElement(tag),
      caption = document.createTextNode(text);
    if (tag === 'select' || id === 'name' || id === 'allowance') label.className = 'wide';
    input.id = prefix + id;
    label.append(caption, input);
    parent.append(label);
    return { input, caption };
  }
  function select(parent: HTMLElement, id: string, text: string, options: Record<string, string>) {
    const { input } = field(parent, id, text, 'select');
    for (const [key, name] of Object.entries(options)) input.add(new Option(name, key));
    return input;
  }
  function distance(parent: HTMLElement, id: string, text: string) {
    const { input, caption } = field(parent, id, text, 'input');
    input.type = 'number';
    input.step = 'any';
    let raw: number | null = null;
    const display = (n: number) => String(Number((n * scale).toPrecision(12)));
    function label(value: string) {
      caption.data = value + ' (' + unit + ')';
    }
    label(text);
    function read() {
      if (!Number.isFinite(input.valueAsNumber))
        throw Error('Enter a measurement for ' + caption.data + '.');
      return raw !== null && input.value === display(raw) ? raw : input.valueAsNumber / scale;
    }
    return {
      label,
      input,
      read,
      set(n?: number | null) {
        raw = n ?? null;
        input.value = raw === null ? '' : display(raw);
      },
      optional: () => (input.value === '' && !input.validity.badInput ? null : read()),
    };
  }
  const summary = document.createElement('strong');
  summary.id = prefix + 'summary';
  root.append(summary);
  const info = hint(root, '');
  const picker = section(root);
  const item = select(picker, 'item', 'Installation item', {});
  const settings = section(root);
  const allowance = distance(settings, 'allowance', 'Minimum gap and interior inset');
  hint(
    settings,
    'Leave blank if unknown. Zero allows touching bounds. Two clearances can share space.',
  );
  const detail = document.createElement('ul');
  detail.className = 'enclosure-checks';
  detail.id = prefix + 'detail';
  root.append(detail);
  const pcb = boardEditor(unit, distance, () => {
    stale();
    changed();
  });
  root.append(pcb.root);
  const form = section(root);
  const name = field(form, 'name', 'Item name', 'input').input;
  name.maxLength = 80;
  const volume = section(form);
  const role = select(volume, 'role', 'Space required', {});
  for (const [label, roles] of [
    ['Occupied', occupiedRoles],
    ['Keep empty', emptyRoles],
  ] as const) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const value of roles) group.append(new Option(roleNames[value], value));
    role.add(group);
  }
  const meaning = hint(volume, '');
  const support = section(form);
  const kind = select(support, 'kind', 'Support type', {
    'hard-contact': 'Rigid contact',
    pad: 'Soft or removable pad',
    nonstructural: 'Nonstructural item',
  });
  const state = select(form, 'state', 'Evidence', {
    unknown: 'Unknown',
    absent: 'Explicitly absent',
    measured: 'Measured',
  });

  const box = section(form);
  const frame = select(box, 'frame', 'Coordinate system', {
    'assembly-box': 'Assembly axes',
    'panel-prism': 'Panel axes',
  });
  const location = select(box, 'location', 'Usable interior', {
    inside: 'Check inside case',
    unrestricted: 'Skip containment',
  });
  const direction = hint(box, '');
  const x = distance(box, 'x', 'Left X'),
    y = distance(box, 'y', 'Rear Y'),
    z = distance(box, 'z', 'Bottom Z');
  const width = distance(box, 'width', 'Width'),
    depth = distance(box, 'depth', 'Depth'),
    height = distance(box, 'height', 'Height');

  const rigid = section(form);
  const purpose = select(rigid, 'function', 'Contact function', {
    'load-bearing': 'Load-bearing support',
    locator: 'Locator',
  });
  const axis = select(rigid, 'axis', 'Face normal', {
    z: 'Z · horizontal face',
    x: 'X · side face',
    y: 'Y · front or rear face',
  });
  function face(id: string, heading: string) {
    const group = section(rigid);
    hint(group, heading + ' · Start at the minimum coordinates.');
    const plane = distance(group, id + '-plane', 'Plane'),
      u = distance(group, id + '-u', 'Start'),
      v = distance(group, id + '-v', 'Start'),
      w = distance(group, id + '-width', 'Span'),
      d = distance(group, id + '-depth', 'Span');
    return {
      label(normal: string, a: string, b: string) {
        plane.label(normal + ' plane');
        u.label('Start ' + a);
        v.label('Start ' + b);
        w.label(a + ' span');
        d.label(b + ' span');
      },
      set(f?: Extract<Support, { kind: 'hard-contact'; state: 'measured' }>['datum']) {
        plane.set(f?.plane);
        u.set(f?.u);
        v.set(f?.v);
        w.set(f?.width);
        d.set(f?.depth);
      },
      read: () => ({
        plane: plane.read(),
        u: u.read(),
        v: v.read(),
        width: w.read(),
        depth: d.read(),
      }),
    };
  }
  const datum = face('datum', 'Datum face'),
    mating = face('mating', 'Mating face');
  const pad = section(form);
  const presence = select(pad, 'presence', 'Pad presence', {
    unknown: 'Unknown',
    installed: 'Installed',
    removed: 'Removed',
  });
  hint(pad, 'Leave unmeasured values blank. Pads do not establish a rigid support.');
  const thickness = distance(pad, 'thickness', 'Free thickness'),
    compression = distance(pad, 'compression', 'Compression');
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.id = prefix + 'remove';
  remove.textContent = 'Remove item';
  remove.addEventListener('click', removeItem);
  root.append(remove);
  let plan: InstalledPlan | null = null,
    report: InstalledReport | null = null,
    readOnly = false,
    selectedId = '';
  function update() {
    const isVolume = item.value === '+volume' || !!plan?.volumes.some((v) => v.id === item.value);
    meaning.textContent = occupiedRoles.some((r) => r === role.value)
      ? 'Occupied space · Measure the outer bounds of the part.'
      : 'Keep empty · Measure the space this action needs.';
    const measured = state.value === 'measured';
    form.hidden = !item.value;
    volume.hidden = !isVolume;
    support.hidden = isVolume;
    box.hidden = !isVolume || !measured;
    rigid.hidden = isVolume || !measured || kind.value !== 'hard-contact';
    pad.hidden = isVolume || !measured || kind.value !== 'pad';
    compression.input.disabled = presence.value !== 'installed';
    const panel = frame.value === 'panel-prism';
    z.label(panel ? 'Below slab top' : 'Bottom Z');
    direction.textContent = panel
      ? 'From the panel’s rear left, measure X right and Y toward the player. Offset and height follow the downward panel normal.'
      : 'From the assembly datum, measure X right, Y toward the player and Z up. Enter the minimum corner and three spans.';
    const normal = axis.value.toUpperCase();
    for (const side of [datum, mating])
      side.label(normal, normal === 'X' ? 'Y' : 'X', normal === 'Z' ? 'Y' : 'Z');
  }

  function choose() {
    const board = plan?.boards?.find((b) => b.id === item.value);
    pcb.root.hidden = true;
    if (item.value === '+pcb' || board) {
      form.hidden = true;
      selectedId = board?.id ?? '';
      remove.hidden = readOnly || !board;
      remove.disabled = false;
      pcb.show(board, readOnly);
      detail.replaceChildren();
      if (board && report) boardChecks(detail, report, board);
      return;
    }
    const v = plan?.volumes.find((entry) => entry.id === item.value);
    const s = plan?.supports.find((entry) => entry.id === item.value);
    const entry = v ?? s;
    selectedId = entry?.id ?? '';
    name.value = entry?.label ?? '';
    state.value = entry?.state ?? 'unknown';
    role.value = v?.role ?? 'installed-part';
    const measured = v?.state === 'measured' ? v : null;
    const g = measured?.geometry;
    frame.value = g?.kind ?? 'assembly-box';
    location.value = measured?.location ?? 'inside';
    x.set(g?.x);
    y.set(g?.y);
    z.set(g?.kind === 'panel-prism' ? g.belowTop : g?.z);
    width.set(g?.width);
    depth.set(g?.depth);
    height.set(g?.height);
    kind.value = s?.kind ?? 'hard-contact';
    const hard = s?.kind === 'hard-contact' && s.state === 'measured' ? s : null;
    purpose.value = hard?.role ?? 'load-bearing';
    axis.value = hard?.axis ?? 'z';
    datum.set(hard?.datum);
    mating.set(hard?.mating);
    const foot = s?.kind === 'pad' && s.state === 'measured' ? s : null;
    presence.value = foot?.presence ?? 'unknown';
    thickness.set(foot?.thickness);
    compression.set(foot?.compression);
    update();
    remove.hidden = readOnly || !entry;
    remove.disabled = false;
    showInstallationDetail(detail, report, selectedId, unit);
    for (const input of form.querySelectorAll('input,select')) {
      if (input instanceof HTMLInputElement || input instanceof HTMLSelectElement)
        input.disabled =
          readOnly || (input === compression.input && presence.value !== 'installed');
    }
  }
  item.addEventListener('change', choose);
  function stale() {
    item.disabled = true;
    remove.disabled = true;
    detail.replaceChildren();
    summary.textContent = 'Preview changes to update installation checks.';
  }
  function change() {
    if (pcb.root.hidden) update();
    stale();
    changed();
  }
  for (const group of [form, settings]) group.addEventListener('input', change);
  function record(id: string) {
    const label = name.value.trim();
    if (!label) throw Error('Enter a name for this installation item.');
    const base = { id, label, state: state.value };
    if (!volume.hidden) {
      const data = {
        ...base,
        role: role.value,
        purpose: occupiedRoles.some((value) => value === role.value)
          ? 'occupied'
          : 'required-empty',
      };
      if (state.value !== 'measured') return data;
      const geometry = {
        kind: frame.value,
        x: x.read(),
        y: y.read(),
        ...(frame.value === 'panel-prism' ? { belowTop: z.read() } : { z: z.read() }),
        width: width.read(),
        depth: depth.read(),
        height: height.read(),
      };
      return { ...data, geometry, location: location.value };
    }
    const data = { ...base, kind: kind.value };
    if (!rigid.hidden)
      return {
        ...data,
        role: purpose.value,
        axis: axis.value,
        datum: datum.read(),
        mating: mating.read(),
      };
    if (!pad.hidden) {
      const free = thickness.optional(),
        squeeze = presence.value === 'installed' ? compression.optional() : null;
      if (squeeze !== null && (free === null || squeeze < 0 || squeeze > free))
        throw Error('Pad compression must be between zero and the measured free thickness.');
      return { ...data, presence: presence.value, thickness: free, compression: squeeze };
    }
    return data;
  }
  return {
    root,
    stale,
    summary: () => summary.textContent ?? '',
    render(doc: MeasuredEnclosure, base: EnclosureDocument): InstalledReport['volumes'] {
      plan = doc.measurements.installation;
      report = plan ? analyzeInstalledGeometry(base, plan) : null;
      readOnly = !!doc.measurements.service;
      info.textContent = readOnly
        ? 'To revise hardware, use Clear lid measurements under Lid travel and service. This removes motion and assignments. Undo restores them.'
        : 'Measure layers and clamps first. To edit them later, remove installation items and clear the gap. Use the same datum throughout — ' +
          doc.datumLabel +
          '.';
      const result = installationSummary(report);
      summary.textContent = result.text;
      allowance.set(plan?.allowance);
      allowance.input.disabled = readOnly;
      item.disabled = false;
      item.replaceChildren(new Option('Overview', ''));
      if (!readOnly)
        item.append(
          new Option('Add part or clearance', '+volume'),
          new Option('Add support or pad', '+support'),
          new Option('Add RP2040 board', '+pcb'),
        );
      const owners = assemblyMap(plan?.boards);
      for (const b of plan?.boards ?? []) {
        const conflict = boardVolumes(b).some((v) => result.conflicts.has(v.id));
        item.add(new Option((conflict ? 'Conflict · ' : '') + 'Board · ' + b.label, b.id));
        if (selectedId === b.id) item.value = b.id;
      }
      for (const entry of [...(plan?.volumes ?? []), ...(plan?.supports ?? [])]) {
        if (owners.has(entry.id)) continue;
        const group =
          'purpose' in entry ? (entry.purpose === 'occupied' ? 'Part' : 'Clearance') : 'Support';
        item.add(
          new Option(
            (result.conflicts.has(entry.id) ? 'Conflict · ' : '') + group + ' · ' + entry.label,
            entry.id,
          ),
        );
        if (entry.id === selectedId) item.value = entry.id;
      }
      choose();
      return report?.volumes.map((v) => ({ ...v, conflict: result.conflicts.has(v.id) })) ?? [];
    },
    async preview(doc: MeasuredEnclosure, discard = false) {
      if (readOnly) throw Error('Service measurements depend on this installation.');
      const gap = allowance.optional();
      const owners = assemblyMap(plan?.boards);
      const boards = [...(plan?.boards ?? [])];
      const volumes: unknown[] = (plan?.volumes ?? []).filter(
          (v) => pcb.root.hidden || owners.get(v.id) !== selectedId,
        ),
        supports: unknown[] = [...(plan?.supports ?? [])];
      let id = selectedId;
      if (!pcb.root.hidden) {
        const old = boards.findIndex((b) => b.id === id);
        if (old >= 0) boards.splice(old, 1);
        if (!discard) {
          id = id || crypto.randomUUID();
          const board = pcb.read(id);
          boards.splice(old < 0 ? boards.length : old, 0, board);
          volumes.push(...boardVolumes(board));
        } else id = '';
      } else if (item.value) {
        const target = volume.hidden ? supports : volumes;
        const index =
          (volume.hidden ? plan?.supports : plan?.volumes)?.findIndex((entry) => entry.id === id) ??
          -1;
        if (discard) {
          if (index < 0) throw Error('Select an installation item to remove.');
          target.splice(index, 1);
          id = '';
        } else {
          id = id || crypto.randomUUID();
          const entry = record(id);
          if (index < 0) target.push(entry);
          else target[index] = entry;
        }
      }
      const installation =
        gap === null && !volumes.length && !supports.length
          ? null
          : {
              enclosureId: doc.id,
              sourceSha256: doc.source.sha256,
              datumLabel: doc.datumLabel,
              allowance: gap,
              volumes,
              ...(boards.length ? { boards } : {}),
              supports,
            };
      const next = await validateMeasuredEnclosure({
        ...doc,
        measurements: { ...doc.measurements, installation },
      });
      selectedId = id;
      return next;
    },
  };
}
