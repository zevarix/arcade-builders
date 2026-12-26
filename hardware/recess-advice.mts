import type { Design, Component } from '../model.mjs';
import { mountingThickness, machiningProjection } from '../model.mjs';
import {
  getButtonProfile,
  profileName,
  matchesButtonDimensions,
  pocketRetainerConflict,
} from './button-profiles.mjs';
import { getDeckOption } from './deck-profiles.mjs';

const MM = 25.4;
const mm = (v: number): string => String(Math.round(v * 10000) / 10000) + ' mm';
export interface RecessAdvice {
  partId: string;
  marker: string;
  message: string;
}

export function recessAdvisories(design: Design): RecessAdvice[] {
  const projection = machiningProjection(design);
  const out: RecessAdvice[] = [];
  const add = (p: Component, marker: string, message: string): void => {
    out.push({
      partId: p.id,
      marker,
      message: p.label + ' (center ' + mm(p.x * MM) + ', ' + mm(p.y * MM) + '): ' + message,
    });
  };
  for (const p of design.parts) {
    if (!p.hardwareProfileId && !p.deckReference) continue;
    const button = getButtonProfile(p.hardwareProfileId);
    const deck = getDeckOption(p);
    const name = button
      ? profileName(button)
      : deck
        ? deck.profile.manufacturer + ' ' + deck.profile.model
        : 'Unknown reference';
    const local = mountingThickness(design, p, projection);
    if (local === null) {
      add(
        p,
        '?',
        name +
          ': planned mounting or recess operations conflict; local thickness comparison withheld. Resolve the interference before considering another reduction.',
      );
      continue;
    }
    const seatWarning = pocketRetainerConflict(p, projection);
    if (seatWarning) {
      add(p, '!', name + ' · ' + seatWarning + ' Check seating before using local thickness.');
      continue;
    }
    const thickness = local * MM;
    const range = button?.panelThicknessMm;
    if (range) {
      if (range.max !== null && thickness > range.max + 1e-7) {
        const changed = !matchesButtonDimensions(p, button);
        add(
          p,
          'R ' + mm(thickness - range.max),
          name +
            (local < design.panel.thickness ? ': planned local material ' : ': full panel ') +
            mm(thickness) +
            '; documented maximum ' +
            mm(range.max) +
            (local < design.panel.thickness
              ? '. Minimum additional reduction by arithmetic: '
              : '. Minimum local reduction by arithmetic: ') +
            mm(thickness - range.max) +
            '. ' +
            (range.min === null
              ? 'Minimum mounting thickness unknown. '
              : 'Listed minimum ' + mm(range.min) + '. ') +
            (changed ? 'Saved geometry differs from reference. Confirm actual part. ' : '') +
            'Forstner bit for a measured round pocket, or router for a measured larger/shaped pocket. Pocket dimensions and remaining material strength are unverified; no cut generated.',
        );
      } else if (range.min !== null && thickness < range.min - 1e-7) {
        add(
          p,
          '!',
          name +
            ': panel is below the documented minimum ' +
            mm(range.min) +
            '. Do not reduce thickness further.',
        );
      }
    } else if (deck?.profile.kind === 'trackball') {
      const max = deck.profile.maxPanelThickness;
      const inLimit = max.inches * MM;
      if (thickness > Math.min(inLimit, max.mm) + 1e-7) {
        add(
          p,
          '?',
          name +
            ': published maximums ' +
            mm(max.mm) +
            ' and ' +
            max.inches +
            ' in (' +
            mm(inLimit) +
            ') differ. Excess by listed metric basis ' +
            mm(Math.max(0, thickness - max.mm)) +
            '; inch basis ' +
            mm(Math.max(0, thickness - inLimit)) +
            '. Confirm actual stack and trim before choosing a reduction or tool. Pocket size and fit unverified.',
        );
      }
    } else {
      add(
        p,
        '?',
        name +
          ': allowable mounting thickness unknown. No numeric recess or tool size recommended.',
      );
    }
  }
  return out;
}
