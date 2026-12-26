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

export function pinstripe(): PanelPattern {
  return {
    kind: 'bands',
    angle: 0,
    offset: 0,
    background: '#102c42',
    bands: [
      { color: '#f6cb73', width: 0.125, gap: 0.125, opacity: 1 },
      { color: '#e7eff2', width: 0.125, gap: 1.25, opacity: 0.6 },
    ],
  };
}
export function brushed(): PanelPattern {
  return {
    kind: 'bands',
    angle: 90,
    offset: 0,
    background: '#31434a',
    bands: [
      { color: '#b8d6db', width: 0.25, gap: 0, opacity: 0.2 },
      { color: '#000000', width: 0.125, gap: 0.125, opacity: 0.15 },
      { color: '#aecbd0', width: 0.125, gap: 0.25, opacity: 0.22 },
    ],
  };
}
