import type { Design } from '../model.mjs';
import type { ArtProject } from './art-model.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { sourceOf } from './dock-model.mjs';
import { dormantDockPrefixes } from './dock-restore.mjs';
import { accessoryFaces, type Accessory } from './accessory-model.mjs';
import { accessoryGeometry } from './accessory-geometry.mjs';
import type { WirePanel, WireTarget } from './wire-model.mjs';

type Contact = Pick<
  WireTarget,
  'hardware' | 'part' | 'name' | 'x' | 'y' | 'diameter' | 'station' | 'role'
>;
type Light = 'off' | 'addressed' | 'solid';
function add(
  panel: WirePanel,
  { role: assignment, ...control }: Contact,
  kind: string,
  light: Light = 'off',
  owner = panel.id,
  mechanisms: number | null = null,
  multiStick = false,
) {
  const unknownMechanisms = kind === 'coin' && mechanisms === null;
  const pair = kind === 'coin' && mechanisms === 2;
  const switchRole = ['button', 'auxiliary', 'aux', 'flipper', 'nudge', 'launch'].includes(kind)
    ? (assignment ?? control.name)
    : '';
  const addTarget = (
    role: string,
    label: string,
    targetKind: WireTarget['kind'],
    optional = false,
    actionRole = switchRole,
  ) => {
    panel.targets.push({
      ...control,
      panel: panel.id,
      id: [owner, control.part, role].join(':'),
      kind: targetKind,
      label,
      ...(targetKind === 'signal' && actionRole ? { role: actionRole } : {}),
      ...(optional ? { optional: true } : {}),
      ...(unknownMechanisms && targetKind === 'signal' ? { unknownMechanisms } : {}),
    });
  };
  if (kind === 'wheel' || kind === 'pedal') {
    addTarget('external', kind === 'pedal' ? 'Pedal interface' : 'External interface', 'external');
    return;
  }
  if (kind === 'stick' || kind === 'fourWay') {
    const clean = assignment?.trim() ?? '';
    const prefix =
      multiStick && clean && !/^(direction|stick|joystick|4-way)$/i.test(clean) ? clean + ' ' : '';
    for (const direction of ['Up', 'Down', 'Right', 'Left'])
      addTarget(
        direction.toLowerCase(),
        direction,
        'signal',
        false,
        prefix ? prefix + direction : '',
      );
  } else if (kind === 'coin') {
    // Existing door leads keep their identities. The extra prefix pairs the
    // second signal with its own return for tracing and encoder checks.
    if (mechanisms !== 0)
      addTarget(
        'input',
        pair ? 'Coin switch 1' : unknownMechanisms ? 'Coin switch (count unknown)' : 'Coin switch',
        'signal',
      );
    if (pair) addTarget('mechanism-2:input', 'Coin switch 2', 'signal');
  } else if (kind !== 'led' && kind !== 'strip') {
    const label = kind === 'trackball' || kind === 'spinner' ? 'Interface' : 'Signal';
    addTarget('input', label, 'signal');
  }
  addTarget('ground', pair ? 'Ground 1' : 'Ground', 'ground');
  if (pair) addTarget('mechanism-2:ground', 'Ground 2', 'ground');
  addTarget('lighting', 'Lighting', 'lighting', light !== 'addressed');
  addTarget('power', 'Power', 'power', light === 'off');
}

function controller(id: string, name: string, d: Design, lights?: Accessory[]): WirePanel {
  const panel: WirePanel = { id, name, width: d.panel.width, depth: d.panel.depth, targets: [] };
  const multiStick = d.parts.filter((p) => p.kind === 'stick').length > 1;
  for (const p of d.parts) {
    const linked = lights?.filter(
      (l) => l.kind === 'led' && l.face === 'deck' && l.control === p.id,
    );
    const light = linked?.some((l) => l.lighting === 'addressed')
      ? 'addressed'
      : linked?.some((l) => l.lighting === 'solid')
        ? 'solid'
        : 'off';
    // The decorated starter keeps generic Button N names. Suggest its face
    // roles for review, while preserving the physical terminal and name.
    const assignment =
      p.legend?.kind === 'text' && /^Button [1-8]$/i.test(p.label) ? p.legend.text : p.label;
    add(
      panel,
      {
        hardware: JSON.stringify([
          p.kind,
          p.hardwareProfileId,
          p.deckReference?.profileId,
          p.deckReference?.optionId,
        ]),
        part: p.id,
        name: p.label,
        x: p.x,
        y: p.y,
        diameter: p.diameter,
        role: assignment,
      },
      p.kind,
      light,
      undefined,
      undefined,
      multiStick,
    );
  }
  return panel;
}
function playerPanel(c: Cabinet, layout: NonNullable<Cabinet['players']>): WirePanel {
  const panel: WirePanel = {
    id: 'players:' + c.id,
    name: 'Cabinet · Player deck',
    width: layout.width,
    depth: layout.depth,
    targets: [],
  };
  for (const p of layout.stations) {
    const multiStick = p.controls.filter((q) => q.kind === 'stick').length > 1;
    for (const q of p.controls) {
      let x = null,
        y = null;
      // Same clockwise station transforms as the measured surface. Stay in
      // true panel inches, independent of the shell's viewing pitch.
      if (p.x !== null && p.up !== null && p.angle !== null && q.x !== null && q.up !== null) {
        const a = (p.angle * Math.PI) / 180;
        x = p.x + Math.cos(a) * q.x - Math.sin(a) * q.up;
        y = p.up + Math.sin(a) * q.x + Math.cos(a) * q.up;
      }
      add(
        panel,
        {
          hardware: q.kind,
          part: q.id,
          name: p.label + ' · ' + q.label,
          x,
          y,
          diameter: q.diameter,
          station: { id: p.id, name: p.label },
          role: q.assignment.trim() || q.label,
        },
        q.kind,
        'off',
        panel.id,
        null,
        multiStick,
      );
    }
  }
  return panel;
}

function cabinetParts(c: Cabinet) {
  const panels = new Map<string, WirePanel>();
  const shell = inspectShell(c.shell);
  // Accessory IDs are unique across the cabinet. A face change moves the
  // terminals to a different drawing while the existing leads follow them.
  const owner = 'parts:' + c.id;
  for (const p of c.accessories ?? []) {
    if (p.kind === 'coin' && p.mechanisms === 0 && p.lighting === 'off') continue;
    const lighting = p.kind === 'led' || p.kind === 'strip';
    if (lighting) {
      if (p.lighting === 'off') continue;
      if (
        p.kind === 'led' &&
        p.face === 'deck' &&
        !c.mount &&
        c.source?.design.parts.some((q) => q.id === p.control)
      )
        continue;
    } else if (
      ![
        'coin',
        'pedal',
        'flipper',
        'nudge',
        'launch',
        'fourWay',
        'aux',
        'trackball',
        'spinner',
      ].includes(p.kind)
    )
      continue;
    const plane = p.face;
    const side = plane === 'left' || plane === 'right';
    const horizontal = plane === 'deck' || plane === 'base' || plane === 'top' || plane === 'floor';
    const width = side ? shell.depth : shell.width;
    const span =
      plane === 'floor' && p.up !== null && p.height !== null
        ? p.up + p.height / 2
        : side
          ? shell.height
          : (accessoryGeometry(c, p)?.span ?? null);
    const id = owner + ':' + plane;
    const panel: WirePanel = panels.get(id) ?? {
      id,
      name: 'Cabinet · ' + accessoryFaces[plane],
      width,
      depth: span,
      targets: [],
    };
    if (plane === 'floor' && span !== null) panel.depth = Math.max(panel.depth ?? 0, span);
    else panel.depth ??= span;
    const y = horizontal ? p.up : p.up === null || span === null ? null : span - p.up;
    add(
      panel,
      {
        hardware: p.kind,
        part: p.id,
        name: p.label,
        x: p.x,
        y,
        diameter: p.diameter ?? p.width,
      },
      p.kind,
      p.lighting,
      owner,
      p.mechanisms,
    );
    panels.set(id, panel);
  }
  return [...panels.values()];
}

// Repeated drops of the same pinned design use the identity of the *slot*.
// Names, order, panel coordinates and finish changes never choose a new input.
export function wirePanels(project: ArtProject): WirePanel[] {
  return [
    controller('controller', 'Controller', project.design),
    ...(project.cabinet ? cabinetPanels(project.cabinet) : []),
  ];
}
export { dormantDockPrefixes };
export function cabinetPanels(c: Cabinet): WirePanel[] {
  const panels: WirePanel[] = [];
  if (c.players) panels.push(playerPanel(c, c.players));
  const source = c.mount?.source;
  if (source?.kind === 'arcade-builders-dock') {
    const dormant = dormantDockPrefixes(c);
    for (const slot of source.slots) {
      const enclosure = sourceOf(source, slot);
      const panel = controller(
        ['dock', c.id, source.id, slot.id, enclosure.id].join(':'),
        'Dock · ' + slot.label,
        enclosure.source.design,
      );
      panel.removalCable = slot.cable;
      panel.removalTravel = slot.path?.distance ?? null;
      if (dormant.length) panel.dormantPrefixes = dormant;
      panels.push(panel);
    }
  } else if (source)
    panels.push(
      controller(
        ['mount', c.id, source.id].join(':'),
        'Mount · ' + source.label,
        source.source.design,
      ),
    );
  else if (c.source)
    panels.push(
      controller(
        'snapshot:' + c.id,
        'Cabinet · Controller snapshot',
        c.source.design,
        c.accessories,
      ),
    );
  panels.push(...cabinetParts(c));
  return panels;
}
