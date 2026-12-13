import type { PanelPattern } from '../model.mjs';

export function diagonalBands(): PanelPattern {
  return {
    kind: 'bands',
    background: '#2cba4f',
    angle: 41,
    offset: 3.5,
    bands: [
      { color: '#7cb48b', width: 1.8, gap: 1.3, opacity: 0.7 },
      { color: '#12291b', width: 3.1, gap: 0.9, opacity: 0.7 },
      { color: '#e3fbdc', width: 1.1, gap: 12.4, opacity: 0.23 },
    ],
  };
}
