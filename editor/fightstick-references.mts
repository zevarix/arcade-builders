import {
  at,
  createGroup,
  createPart,
  normalizeDesign,
  round,
  starterFightStick,
} from '../model.mjs';
import type { ButtonLegend, Component, Design, PanelPattern } from '../model.mjs';
import { setPanelPattern } from '../edit-model.mjs';
import { groupLayoutSlots } from '../layout-model.mjs';
import { applyButtonProfile } from '../hardware/button-profiles.mjs';
import { createLeverlessStarter } from './console-presets.mjs';
import { diagonalBands } from './panel-pattern-presets.mjs';

const MM_PER_INCH = 25.4;
const mm = (value: number): number => round(value / MM_PER_INCH);
const text = (value: string): ButtonLegend => ({ kind: 'text', text: value, ink: 'auto' });
const icon = (id: string): ButtonLegend => ({ kind: 'icon', id, ink: 'auto' });

export type FightStickArchetypeId =
  | 'american-fight-stick'
  | 'japanese-fight-stick'
  | 'korean-fight-stick'
  | 'leverless-fight-stick'
  | 'hybrid-fight-stick';

export interface FightStickReference {
  readonly slug: FightStickArchetypeId;
  readonly title: string;
  readonly archetype: string;
  readonly description: string;
  readonly reusesExistingSlug?: string;
  readonly linkedVariantIds: readonly string[];
  readonly fitAssumptions: readonly string[];
  readonly build: () => Design;
}

interface ActionButtonSpec {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  readonly legend: ButtonLegend;
}

function placeActionGroup(
  specs: readonly ActionButtonSpec[],
  centerX: number,
  centerY: number,
  horizontalPitch: number,
  verticalPitch: number,
  rim: string,
): Component[] {
  const slots = groupLayoutSlots('curved', specs.length, horizontalPitch, verticalPitch);
  const meanX = slots.reduce((sum, point) => sum + point[0], 0) / slots.length;
  const meanY = slots.reduce((sum, point) => sum + point[1], 0) / slots.length;
  return specs.map((spec, index) => {
    const slot = at(slots, index);
    return {
      ...createPart(
        'button',
        spec.id,
        round(centerX + slot[0] - meanX),
        round(centerY + slot[1] - meanY),
        spec.label,
      ),
      color: spec.color,
      rim,
      legend: spec.legend,
    };
  });
}

function bandsPattern(background: string, bands: PanelPattern['bands']): PanelPattern {
  return {
    ...diagonalBands(),
    background,
    bands,
  };
}

// Original editable American long-stem reference (0.75 in panel, IL PSL-L / PSL-L/CV
// button profiles and Eurojoystick/2 shaft-opening assumptions). Not a commercial replica
// or qualified drilling template.
export function americanFightStick(): Design {
  const trim = '#17191c';
  const actionSpecs: readonly ActionButtonSpec[] = [
    { id: 'b1', label: 'Light Punch', color: '#bd252b', legend: text('LP') },
    { id: 'b2', label: 'Medium Punch', color: '#bd252b', legend: text('MP') },
    { id: 'b3', label: 'Heavy Punch', color: '#bd252b', legend: text('HP') },
    { id: 'b4', label: 'Light Kick', color: '#e09f24', legend: text('LK') },
    { id: 'b5', label: 'Medium Kick', color: '#e09f24', legend: text('MK') },
    { id: 'b6', label: 'Heavy Kick', color: '#e09f24', legend: text('HK') },
  ];
  const actions = placeActionGroup(actionSpecs, 11.4, 6.45, 1.55, 1.65, trim);
  const parts: Component[] = [
    {
      ...createPart('stick', 'stick', 4.1, 6.45, 'American bat-top lever'),
      hole: mm(35),
      color: '#bd252b',
      rim: trim,
    },
    ...actions,
    {
      ...createPart('auxiliary', 'coin', 11.2, 1.75, 'Coin'),
      color: '#f2f0e9',
      rim: trim,
      legend: icon('coin'),
    },
    {
      ...createPart('auxiliary', 'start', 13.2, 1.75, 'Start'),
      color: '#f2f0e9',
      rim: trim,
      legend: icon('player-one'),
    },
    {
      ...createPart('auxiliary', 'select', 15.2, 1.75, 'Select'),
      color: '#303840',
      rim: trim,
      legend: icon('select'),
    },
  ];
  let design = normalizeDesign({
    version: 1,
    title: 'American arcade fight stick reference',
    panel: {
      width: 18,
      depth: 12,
      thickness: 0.75,
      radius: 0.25,
      color: '#2d201d',
      trim,
    },
    parts,
    groups: [
      {
        id: 'action-buttons',
        label: 'Action buttons',
        members: actions.map((part) => part.id),
      },
    ],
  });
  for (const part of actions) design = applyButtonProfile(design, part.id, 'il-a0211');
  for (const auxId of ['coin', 'start', 'select'] as const)
    design = applyButtonProfile(design, auxId, 'il-a0213');
  return setPanelPattern(
    design,
    bandsPattern('#2d201d', [
      { color: '#bd252b', width: 1.5, gap: 0.35, opacity: 0.85 },
      { color: '#e09f24', width: 0.75, gap: 0.35, opacity: 0.88 },
      { color: '#f2f0e9', width: 0.35, gap: 11.5, opacity: 0.65 },
    ]),
  );
}

// Reuses starterFightStick() geometry, legends and neon bands directly, adapting panel
// thickness to 0.125 in (3.175 mm) and linking Sanwa OBSF-30 / OBSF-24 button profiles.
export function japaneseFightStick(): Design {
  const base = starterFightStick();
  const grouped = createGroup(base, 'action-buttons', 'Action buttons', [
    'b1',
    'b2',
    'b3',
    'b4',
    'b5',
    'b6',
  ]);
  const parts = grouped.parts.map((part) => {
    if (part.kind === 'stick') {
      return {
        ...part,
        label: 'Japanese ball-top lever',
        hole: mm(24),
      };
    }
    if (part.kind === 'auxiliary') {
      return {
        ...part,
        diameter: mm(27),
        hole: mm(24),
      };
    }
    return part;
  });
  let design = normalizeDesign({
    ...grouped,
    title: 'Japanese snap-in fight stick reference',
    panel: {
      ...grouped.panel,
      thickness: 0.125,
    },
    parts,
  });
  for (const actionId of ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'] as const)
    design = applyButtonProfile(design, actionId, 'sanwa-obsf-30');
  for (const auxId of ['coin', 'start'] as const)
    design = applyButtonProfile(design, auxId, 'sanwa-obsf-24');
  return design;
}

// Original editable Korean-lever fight stick reference pairing Crown SDB-203-30 buttons
// with Crown 309MJ / IST Alpha 49S .187" lever assumptions and explicit collar/thickness holds.
export function koreanFightStick(): Design {
  const trim = '#0f1622';
  const actionSpecs: readonly ActionButtonSpec[] = [
    { id: 'b1', label: 'Action 1', color: '#2b7fff', legend: text('1') },
    { id: 'b2', label: 'Action 2', color: '#2b7fff', legend: text('2') },
    { id: 'b3', label: 'Action 3', color: '#2b7fff', legend: text('3') },
    { id: 'b4', label: 'Action 4', color: '#2b7fff', legend: text('4') },
    { id: 'b5', label: 'Action 5', color: '#e63946', legend: text('5') },
    { id: 'b6', label: 'Action 6', color: '#e63946', legend: text('6') },
    { id: 'b7', label: 'Action 7', color: '#e63946', legend: text('7') },
    { id: 'b8', label: 'Action 8', color: '#e63946', legend: text('8') },
  ];
  const actions = placeActionGroup(actionSpecs, 11.15, 6.0, 1.45, 1.55, trim);
  const compactDiameter = mm(27);
  const compactHole = mm(24);
  const parts: Component[] = [
    {
      ...createPart('stick', 'stick', 3.9, 5.95, 'Korean grommet lever'),
      hole: mm(35),
      color: '#e63946',
      rim: trim,
    },
    ...actions,
    {
      ...createPart('auxiliary', 'start', 11.0, 1.6, 'Start'),
      diameter: compactDiameter,
      hole: compactHole,
      color: '#f2f0e9',
      rim: trim,
      legend: icon('player-one'),
    },
    {
      ...createPart('auxiliary', 'select', 12.75, 1.6, 'Select'),
      diameter: compactDiameter,
      hole: compactHole,
      color: '#303840',
      rim: trim,
      legend: icon('select'),
    },
    {
      ...createPart('auxiliary', 'home', 14.5, 1.6, 'Home'),
      diameter: compactDiameter,
      hole: compactHole,
      color: '#303840',
      rim: trim,
      legend: icon('home'),
    },
  ];
  let design = normalizeDesign({
    version: 1,
    title: 'Korean grommet-lever fight stick reference',
    panel: {
      width: 17,
      depth: 11,
      thickness: 0.125,
      radius: 0.25,
      color: '#182436',
      trim,
    },
    parts,
    groups: [
      {
        id: 'action-buttons',
        label: 'Action buttons',
        members: actions.map((part) => part.id),
      },
    ],
  });
  for (const part of actions) design = applyButtonProfile(design, part.id, 'crown-sdb-203-30');
  for (const auxId of ['start', 'select', 'home'] as const)
    design = applyButtonProfile(design, auxId, 'sanwa-obsf-24');
  return setPanelPattern(
    design,
    bandsPattern('#182436', [
      { color: '#2b7fff', width: 1.6, gap: 0.4, opacity: 0.82 },
      { color: '#e63946', width: 1.2, gap: 0.4, opacity: 0.86 },
      { color: '#d9e6f5', width: 0.45, gap: 11.2, opacity: 0.65 },
    ]),
  );
}

// Reuses createLeverlessStarter() from console-presets.mts so Directions (three 24 mm
// movement buttons + 30 mm thumb jump) and Actions (eight 24 mm buttons) remain separate
// groups while linking Sanwa OBSF-24 / OBSF-30 snap-in profiles on a 0.125 in panel.
export function leverlessFightStick(): Design {
  const starter = createLeverlessStarter({ players: 1, count: 8, arrangement: 'compact' });
  let design = normalizeDesign({
    ...starter,
    title: 'Leverless fight stick reference',
    panel: {
      ...starter.panel,
      thickness: 0.125,
      color: '#1f262e',
      trim: '#11161c',
    },
  });
  for (const part of design.parts) {
    if (part.id === 'p1-up') {
      design = applyButtonProfile(design, part.id, 'sanwa-obsf-30');
    } else if (part.kind === 'button' || part.kind === 'auxiliary') {
      design = applyButtonProfile(design, part.id, 'sanwa-obsf-24');
    }
  }
  return setPanelPattern(
    design,
    bandsPattern('#1f262e', [
      { color: '#13a89e', width: 1.4, gap: 0.35, opacity: 0.82 },
      { color: '#e65c4f', width: 0.9, gap: 0.35, opacity: 0.86 },
      { color: '#d6e2ea', width: 0.35, gap: 10.8, opacity: 0.6 },
    ]),
  );
}

// Original editable hybrid fight stick combining .110" 30 mm Qanba Gravity KS action buttons
// (30.2 mm measured opening inside 30.0-30.5 mm), .110" 24 mm Sanwa system buttons, and
// .187" Industrias Lorenzo PSL-L long-stem Start/Coin buttons on a 0.125 in overlap panel.
export function hybridFightStick(): Design {
  const trim = '#14181c';
  const actionSpecs: readonly ActionButtonSpec[] = [
    { id: 'b1', label: 'Light Punch', color: '#2a9d8f', legend: text('LP') },
    { id: 'b2', label: 'Medium Punch', color: '#2a9d8f', legend: text('MP') },
    { id: 'b3', label: 'Heavy Punch', color: '#2a9d8f', legend: text('HP') },
    { id: 'b4', label: 'Shoulder L1', color: '#264653', legend: text('L1') },
    { id: 'b5', label: 'Light Kick', color: '#e76f51', legend: text('LK') },
    { id: 'b6', label: 'Medium Kick', color: '#e76f51', legend: text('MK') },
    { id: 'b7', label: 'Heavy Kick', color: '#e76f51', legend: text('HK') },
    { id: 'b8', label: 'Shoulder L2', color: '#264653', legend: text('L2') },
  ];
  const actions = placeActionGroup(actionSpecs, 11.55, 6.25, 1.48, 1.56, trim);
  const compactDiameter = mm(27);
  const compactHole = mm(24);
  const parts: Component[] = [
    {
      ...createPart('stick', 'stick', 4.0, 6.2, 'Swappable lever bay'),
      hole: 1.125,
      color: '#f4a261',
      rim: trim,
    },
    ...actions,
    {
      ...createPart('auxiliary', 'start', 9.8, 1.75, 'Start (IL PSL-L)'),
      color: '#f2f0e9',
      rim: trim,
      legend: icon('player-one'),
    },
    {
      ...createPart('auxiliary', 'coin', 11.7, 1.75, 'Coin (IL PSL-L)'),
      color: '#e9c46a',
      rim: trim,
      legend: icon('coin'),
    },
    {
      ...createPart('auxiliary', 'select', 13.7, 1.75, 'Select (24 mm)'),
      diameter: compactDiameter,
      hole: compactHole,
      color: '#303840',
      rim: trim,
      legend: icon('select'),
    },
    {
      ...createPart('auxiliary', 'home', 15.3, 1.75, 'Home (24 mm)'),
      diameter: compactDiameter,
      hole: compactHole,
      color: '#303840',
      rim: trim,
      legend: icon('home'),
    },
  ];
  let design = normalizeDesign({
    version: 1,
    title: 'Hybrid fight stick reference',
    panel: {
      width: 18,
      depth: 11.5,
      thickness: 0.125,
      radius: 0.25,
      color: '#20262b',
      trim,
    },
    parts,
    groups: [
      {
        id: 'action-buttons',
        label: 'Action buttons',
        members: actions.map((part) => part.id),
      },
    ],
  });
  for (const part of actions)
    design = applyButtonProfile(design, part.id, 'qanba-gravity-ks-30', 30.2);
  for (const americanAux of ['start', 'coin'] as const)
    design = applyButtonProfile(design, americanAux, 'il-a0211');
  for (const compactAux of ['select', 'home'] as const)
    design = applyButtonProfile(design, compactAux, 'sanwa-obsf-24');
  return setPanelPattern(
    design,
    bandsPattern('#20262b', [
      { color: '#2a9d8f', width: 1.5, gap: 0.35, opacity: 0.82 },
      { color: '#e9c46a', width: 0.7, gap: 0.35, opacity: 0.85 },
      { color: '#e76f51', width: 1.1, gap: 11.6, opacity: 0.84 },
    ]),
  );
}

export const FIGHT_STICK_REFERENCES: readonly FightStickReference[] = Object.freeze([
  Object.freeze({
    slug: 'american-fight-stick',
    title: 'American arcade fight stick reference',
    archetype: 'American arcade (long-stem .187")',
    description:
      '18 × 12 × 0.75 in · 10 controls · Industrias Lorenzo PSL-L concave actions, PSL-L/CV convex auxiliaries, 35 mm illustrative lever opening and editable warm bands.',
    linkedVariantIds: Object.freeze([
      'il-psl-l-d44x-187',
      'il-psl-lcv-d44x-187',
      'il-eurojoystick-2-d44x-187',
      'cherry-d44x-187',
      'suzohapp-competition-convex-58-9610-l',
      'suzohapp-competition-50-6070-160',
      'fa-usa-wire-bundle',
      'brook-gen5-full',
    ]),
    fitAssumptions: Object.freeze([
      '0.75 in (19.05 mm) wood or composite panel sits inside the Industrias Lorenzo PSL-L (A0211) and PSL-L/CV (A0213) documented 1–25 mm mounting range; thin snap-in buttons do not seat without recessed pockets.',
      'IL M28 buttons use a 28.5 mm nominal opening, distinct from Suzo-Happ 1-1/8 in (28.575 mm) and unbranded "Happ-style" listings; measure actual hardware before drilling.',
      'Cherry/ZF D44X pushbutton microswitches (cherry-d44x-187, ZF terminal code R1) use .187" (4.8 mm) tabs; verify stamped housing codes so .250" (ZF V1/V3) switches are not mixed onto a .187" harness.',
      'The 35 mm lever opening reflects the IL A03442 central shaft callout and is not a qualified drilling template: IL A03442 PDF p. 2 right half-span conflicts with overall hole spacing, and Suzo-Happ Competition/Super share 3.00 × 2.60 in spacing without certifying hole coordinates.',
      'Discrete .187" American harnesses (such as FA-USA-WIRE-BUNDLE) require stripping 2–3 mm bare wire ends into Brook screw terminal blocks; a 20-pin .110" harness alone will not crimp onto .187" switches.',
      'Independent editable design concept — not an exact replica of any commercial arcade cabinet or stick.',
    ]),
    build: americanFightStick,
  }),
  Object.freeze({
    slug: 'japanese-fight-stick',
    title: 'Japanese snap-in fight stick reference',
    archetype: 'Japanese snap-in (.110" thin panel)',
    description:
      '18 × 12 × 0.125 in · 9 controls · reuses the neon fight-stick starter layout with Sanwa OBSF-30 actions, OBSF-24 auxiliaries and thin-panel snap-in assumptions.',
    reusesExistingSlug: 'fight-stick',
    linkedVariantIds: Object.freeze([
      'sanwa-obsf-30-110',
      'sanwa-obsf-24-110',
      'sanwa-jlf-tp-8yt-5pin',
      'seimitsu-ps-14-g-110',
      'seimitsu-ls-32-01-5pin',
      'fa-ufb20pin-harness',
      'brook-gen5-full',
    ]),
    fitAssumptions: Object.freeze([
      'Reuses starterFightStick() 18 × 12 in coordinates, six-button action group, legends and neon bands from examples/fight-stick.json while reducing panel thickness to 0.125 in (3.175 mm) and linking Sanwa OBSF-30 / OBSF-24 button profiles.',
      'Sanwa OBSF-30 (30 ± 0.1 mm) and OBSF-24 (24 ± 0.1 mm) publish a 3.9 mm maximum panel thickness with unstated minimum thickness and flange diameters; confirm clip seating and flange clearance on your physical metal or acrylic stack.',
      'Alternative Seimitsu PS-14-G snap-ins specify 1.2–3.0 mm panels (34.5 mm flange); 0.125 in (3.175 mm) exceeds 3.0 mm by 0.175 mm, so adjust panel thickness or switch to threaded PS-14-GN / PS-14-DN if substituting Seimitsu.',
      'Sanwa JLF-TP-8YT (85 × 40 mm flat installation span, 5-pin JST PH TP-MA switch PCB, ball top excluded) and Seimitsu LS-32-01 SS (91.6 × 59 mm plate, 45.5 mm connector tip reach) are not qualified drilling templates; verify bolt slots and 5-pin pin-1 orientation on the actual lever.',
      'Standard 20-pin .110" harnesses (FA-UFB20PIN-HARNESS) connect directly to .110" buttons and 5-pin JST PH levers; check whether a separate 4-pin L3/R3/Touchpad harness is required.',
      'Independent editable layout — not a commercial replica or qualified machining template.',
    ]),
    build: japaneseFightStick,
  }),
  Object.freeze({
    slug: 'korean-fight-stick',
    title: 'Korean grommet-lever fight stick reference',
    archetype: 'Korean lever (.187" lever + 30 mm buttons)',
    description:
      '17 × 11 × 0.125 in · 12 controls · Crown SDB-203-30 action buttons, 24 mm auxiliaries, 35 mm illustrative lever opening and Korean collar/harness assumptions.',
    linkedVariantIds: Object.freeze([
      'crown-sdb-203-30-110',
      'crown-309mj-187',
      'ist-alpha-49s-187',
      'sanwa-obsf-24-110',
      'fa-187-to-5pin-lever-adapter',
      'fa-ufb20pin-harness',
      'brook-gen5-full',
    ]),
    fitAssumptions: Object.freeze([
      'Crown SDB-203-30mm Cherry drawings state 10 mm maximum panel thickness in English and 16 mm in Korean without assigning either limit to the threaded nut or push-in clips; supported panel thickness remains unknown and requires scrap verification.',
      'IST Alpha 49S specifies a 35 mm minimum panel opening and 95 × 65 mm multi-bracket (37 mm body height with 2–3 mm stated variation excluding grip and neck); Crown CWL-309MJ lists a 97 × 65 mm plate and 4.90 mm low-collar height above plate with NO documented panel opening diameter.',
      'Both Crown CWL-309MJ and IST Alpha 49S expose four individual .187" lever microswitches rather than a native 5-pin JST PH header; mating to a 20-pin 5-pin harness requires a lever-only .187"-to-5-pin conversion harness (fa-187-to-5pin-lever-adapter) and pin-order continuity verification.',
      'Thick wood panels (such as 0.75 in / 19.05 mm) can block Korean lever collar clearance and shorten usable shaft height unless recessed or top-mounted; verify grommet tension, collar bore and wired .187" bend clearance physically.',
      'Independent editable layout — not a replica of any commercial Korean fight stick or a qualified machining template.',
    ]),
    build: koreanFightStick,
  }),
  Object.freeze({
    slug: 'leverless-fight-stick',
    title: 'Leverless fight stick reference',
    archetype: 'Leverless (24 mm directions/actions + 30 mm thumb jump)',
    description:
      '16 × 9 × 0.125 in · 14 controls · separate Directions and Actions groups with Sanwa OBSF-24 and 30 mm OBSF-30 thumb jump on an editable thin-panel layout.',
    linkedVariantIds: Object.freeze([
      'sanwa-obsf-24-110',
      'sanwa-obsf-30-110',
      'qanba-gravity-ks-30-110',
      'brook-gen5-full',
      'brook-fighting-board-cable',
    ]),
    fitAssumptions: Object.freeze([
      'Reuses createLeverlessStarter() conventions from editor/console-presets.mts with independent Directions (p1-directions: three 24 mm movement buttons + 30 mm thumb Up/Jump) and Actions (p1-actions: eight 24 mm buttons) groups so editing actions never shifts directions.',
      '0.125 in (3.175 mm) panel sits at or below the Sanwa OBSF-24 / OBSF-30 3.9 mm maximum thickness (minimum thickness and flange diameters remain unstated); Qanba Gravity KS 30 (1–5 mm panel, 30.0–30.5 mm opening) is linked as an alternative 30 mm mechanical thumb-jump variant.',
      '20-pin harnesses terminating in a 5-pin JST PH joystick plug (such as brook-fighting-board-cable) do not directly mate to four discrete .110" directional buttons; plan a 5-pin-to-leverless directional breakout or wire directional leads into screw terminals.',
      'Verify SOCD cleaning behavior (such as Left+Right=Neutral and Up+Down priority) in encoder firmware and on target consoles before tournament use.',
      'Independent editable proportions — not transcribed from any commercial all-button product and not a qualified drilling template.',
    ]),
    build: leverlessFightStick,
  }),
  Object.freeze({
    slug: 'hybrid-fight-stick',
    title: 'Hybrid fight stick reference',
    archetype: 'Hybrid (.110" 30 mm/24 mm + .187" American long-stem auxiliaries)',
    description:
      '18 × 11.5 × 0.125 in · 13 controls · Qanba Gravity KS 30 actions (30.2 mm measured opening), Sanwa OBSF-24 compact auxiliaries and IL PSL-L concave Start/Coin.',
    linkedVariantIds: Object.freeze([
      'qanba-gravity-ks-30-110',
      'il-psl-l-d44x-187',
      'sanwa-obsf-24-110',
      'sanwa-jlf-tp-8yt-5pin',
      'fa-usa-wire-bundle',
      'fa-ufb20pin-harness',
      'brook-gen5x-full',
    ]),
    fitAssumptions: Object.freeze([
      'Mixes .110" mechanical 30 mm action buttons (qanba-gravity-ks-30-110 at 30.2 mm inside the 30.0–30.5 mm range) and .110" 24 mm system buttons (sanwa-obsf-24-110) with .187" Industrias Lorenzo PSL-L concave Start/Coin buttons (il-psl-l-d44x-187, 28.5 mm hole).',
      'Panel thickness trade-off: 0.125 in (3.175 mm) falls inside the overlap of Qanba Gravity KS (1–5 mm), Sanwa OBSF-24 (≤ 3.9 mm) and IL PSL-L (1–25 mm). A 0.75 in (19.05 mm) wood deck would require measured underside recess pockets for the thin-panel buttons and nut/clip verification.',
      'Mixed-terminal wiring trade-off: a 20-pin .110" harness alone cannot mate to .187" Cherry D44X tabs on the IL auxiliaries. Plan either a mixed .187"/.110" discrete wire bundle (fa-usa-wire-bundle) into Brook screw terminals or a 20-pin .110" harness supplemented with dedicated .187" leads.',
      'Long-stem IL PSL-L assemblies extend far deeper below the panel (~68 mm illustrated overall length before terminals) than compact 30 mm buttons (~28.3 mm); verify enclosure depth under the rear auxiliary row independently of the action bay.',
      'Swappable lever opening (1.125 in illustrative) must be matched to the actual lever chosen (24 mm Japanese dust washer vs 35 mm IL Eurojoystick/2 or IST Alpha 49S) before cutting.',
      'Independent editable concept — not a commercial replica or qualified drilling template.',
    ]),
    build: hybridFightStick,
  }),
]);

export function getFightStickReference(slug: string): FightStickReference | undefined {
  return FIGHT_STICK_REFERENCES.find((reference) => reference.slug === slug);
}
