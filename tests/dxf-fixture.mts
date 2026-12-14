import { createPart, defaultDesign, normalizeDesign } from '../.build/editor/model.mjs';
import type { Design } from '../.build/editor/model.mjs';
export function dxfExample(): Design {
  const base = defaultDesign();
  const a = {
    ...createPart('button', 'a', 3, 4, 'Measured A'),
    recess: { diameter: 2, depth: 0.25, offset: { x: 0.125, y: 0.125 } },
    mounts: [
      {
        kind: 'through' as const,
        diameter: 0.25,
        offsetX: 3,
        offsetY: -1,
        slot: { length: 1.5, angle: 30 },
      },
      { kind: 'blind' as const, diameter: 0.2, offsetX: 0, offsetY: 3, depth: 0.125 },
    ],
    underside: { width: 2, depth: 1, offsetX: 0, offsetY: 0, height: null },
    plate: { width: 2, depth: 1.5, offsetX: 0.125, offsetY: 0, angle: 35, thickness: 0.1 },
  };
  const b = {
    ...createPart('button', 'b', 10, 8, 'Measured B'),
    mounts: [{ kind: 'through' as const, diameter: 0.25, offsetX: 2, offsetY: 1 }],
  };
  return normalizeDesign({
    ...base,
    version: 11,
    panel: { ...base.panel, width: 18, depth: 12, radius: 0.75, thickness: 0.75 },
    parts: [a, b, createPart('spinner', 'c', 15, 4, 'Unknown bore')],
    groups: [{ id: 'group-b', label: 'Group B', members: ['b'] }],
    pockets: [
      {
        id: 'pocket-b',
        label: 'Blind group pocket',
        groupId: 'group-b',
        x: 10.125,
        y: 8,
        width: 3,
        height: 2,
        radius: 0.25,
        depth: 0.25,
      },
    ],
    clearances: { surfaceGap: 0.125, surfaceEdge: null, undersideGap: null, undersideEdge: null },
    panelPattern: {
      kind: 'bands',
      angle: 0,
      offset: 0,
      bands: [{ color: '#123456', width: 1, gap: 1, opacity: 1 }],
    },
  });
}
