import type { PanelPattern } from '../model.mjs';

export function diagonalBands(): PanelPattern {
  return {
    kind: 'bands',
    angle: 35,
    offset: 0,
    bands: [
      { color: '#12291b', width: 3.5, gap: 1.25, opacity: 0.7 },
      { color: '#e3fbdc', width: 0.45, gap: 1.5, opacity: 0.23 },
      { color: '#7cb48b', width: 1.25, gap: 2, opacity: 0.7 },
    ],
  };
}
