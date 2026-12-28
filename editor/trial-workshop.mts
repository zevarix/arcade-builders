import type { TrialPlan, TrialStep } from './trial-model.mjs';
import type { Dock } from './dock-model.mjs';
import { measurements } from './plan-document.mjs';

// These are inspection prompts. No model dimension is an observed measurement.
export function slotChecks(dock: Dock, unit: TrialPlan['unit']): TrialStep[] {
  const m = measurements(unit).length;
  return dock.slots.flatMap((s, i) => {
    const code = 'slot-' + i + '-';
    const slot = 'Position ' + (i + 1) + ' · ' + s.label;
    const who = dock.slots.length > 1 ? 'Keep the other controller positions occupied. ' : '';
    return [
      {
        id: code + 'align',
        title: slot + ' · repeat seating',
        detail:
          who +
          'Compare repeated insertions for alignment, bearing, retention and play. Record cycle count, alignment spread and any rocking.',
      },
      {
        id: code + 'connect',
        title: slot + ' · release and cable access',
        detail:
          who +
          'Identify the connector and latch, tool reach, strain relief and cable slack throughout removal. Planned cable handling · ' +
          s.cable +
          '.',
      },
      {
        id: code + 'lift',
        title: slot + ' · full withdrawal',
        detail:
          who +
          'Record the tightest clearance, interference and any difference from the model. Planned path · ' +
          (s.path ? s.path.face + ' ' + m(s.path.distance) : 'unknown') +
          '.',
      },
    ];
  });
}
export function enclosureChecks(): TrialStep[] {
  return [
    {
      id: 'support',
      title: 'Support and pad compression',
      detail:
        'Record support locations, contact, unloaded and loaded pad thickness, and observed tilt under the agreed test conditions.',
    },
    {
      id: 'motion',
      title: 'Intermediate lid positions',
      detail:
        'Record release, intermediate travel, hold-open support, stops, pinch points, wire slack and closure retention separately from the endpoint dimensions.',
    },
    {
      id: 'service',
      title: 'Service without dismantling',
      detail:
        'Identify which connections, fasteners and controls were accessible with the actual tools. Record obstructions, exclusions and corrective work.',
    },
  ];
}
