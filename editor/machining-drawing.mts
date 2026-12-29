import {
  mountingPath,
  plateProjection,
  projectedMounts,
  recessCenter,
  type Design,
} from '../model.mjs';
import { buildDxfPackage } from './dxf-model.mjs';
import { panelSection } from './panel-section-model.mjs';

// Both drawings use only canonical, finite numeric geometry. Never interpolate
// IDs, labels or other free-form content into the markup.
export function machiningDrawing(design: Design, partId?: string): string {
  const { width: w, depth: h, radius } = design.panel;
  const s = w / 550;
  const body = [
    '<rect width="' +
      w +
      '" height="' +
      h +
      '" rx="' +
      radius +
      '" fill="#e3e9ef" stroke="#465970"/>',
  ];
  const blind = ' fill="#ffce7c" stroke="#99530a"';
  for (const p of design.pockets ?? [])
    body.push(
      '<rect x="' +
        (p.x - p.width / 2) +
        '" y="' +
        (p.y - p.height / 2) +
        '" width="' +
        p.width +
        '" height="' +
        p.height +
        '" rx="' +
        p.radius +
        '"' +
        blind +
        '/>',
    );
  for (const p of design.parts)
    if (p.recess) {
      const c = recessCenter(p);
      body.push(
        '<circle cx="' +
          c.x +
          '" cy="' +
          c.y +
          '" r="' +
          p.recess.diameter / 2 +
          '"' +
          blind +
          '/>',
      );
    }
  for (const p of plateProjection(design).plates) {
    body.push(
      '<polygon points="' +
        p.points.map((pair) => pair.join(',')).join(' ') +
        '" fill="none" stroke="#1c5cac" stroke-dasharray="' +
        3 * s +
        ' ' +
        2 * s +
        '"/>',
    );
  }
  for (const m of projectedMounts(design)) {
    const path = mountingPath(m);
    body.push(
      (path
        ? '<path d="' + path + '"'
        : '<circle cx="' + m.x + '" cy="' + m.y + '" r="' + m.hole.diameter / 2 + '"') +
        (m.hole.kind === 'through'
          ? ' fill="#fff" stroke="#334155"'
          : ' fill="#c4b5fd" stroke="#5b21b6"') +
        '/>',
    );
  }
  for (const [i, p] of design.parts.entries()) {
    const r = (p.hole ?? p.diameter) / 2;
    if (p.id === partId)
      body.push(
        '<circle cx="' +
          p.x +
          '" cy="' +
          p.y +
          '" r="' +
          (r + 3 * s) +
          '" fill="none" stroke="#036953" stroke-width="' +
          3 * s +
          '"/>',
      );
    const size = Math.min(22 * s, r * (i >= 99 ? 0.8 : i >= 9 ? 1 : 1.35));
    body.push(
      '<circle cx="' +
        p.x +
        '" cy="' +
        p.y +
        '" r="' +
        r +
        '" stroke="#344b64" ' +
        (p.hole === null
          ? 'fill="none" stroke-dasharray="' + 2 * s + ' ' + 2 * s + '"'
          : 'fill="#fff"') +
        '/>',
      '<text x="' +
        p.x +
        '" y="' +
        (p.y + size * 0.35) +
        '" stroke="none" fill="#153655" font-size="' +
        size +
        '">' +
        (i + 1) +
        '</text>',
    );
  }
  body.push(
    '<text x="' +
      w / 2 +
      '" y="' +
      (h + 21 * s) +
      '" font-size="' +
      17 * s +
      '" stroke="none" fill="#223d59">PLAYER EDGE</text>',
  );
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Panel viewed from above. The player edge is at the bottom. Numbers match the control order." viewBox="' +
    [-6 * s, -6 * s, w + 12 * s, h + 30 * s].join(' ') +
    '" style="background:#f8fafc" text-anchor="middle" font-family="sans-serif" font-weight="bold" stroke-width="' +
    1.3 * s +
    '">' +
    body.join('') +
    '</svg>'
  );
}

// Reuse the exact analytic section used by DXF review. CAD Y runs toward
// the rear, whereas the editor uses increasing Y toward the player.
export function sectionDrawing(design: Design, y: number) {
  const { schedule } = buildDxfPackage(design, 'in');
  const { width, depth, thickness } = schedule.panel;
  const { bands, outline } = panelSection(schedule, 'x', depth - y);
  const x = (n: number) => (n / width) * 540 + 5;
  const top = 5;
  const base = 52;
  const paths = bands
    .filter((b) => b.remaining > 0)
    .map(
      (b) =>
        '<rect x="' +
        x(b.start) +
        '" y="' +
        top +
        '" width="' +
        (x(b.end) - x(b.start)) +
        '" height="' +
        ((base - top) * b.remaining) / thickness +
        '" fill="#a2b6ce"/>',
    );
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Cross section from the player edge. Blue is remaining material. Thickness exaggerated." viewBox="0 0 550 57" style="background:#f8fafc"><rect x="' +
    x(outline.start) +
    '" y="' +
    top +
    '" width="' +
    (x(outline.end) - x(outline.start)) +
    '" height="' +
    (base - top) +
    '" fill="#ffce7c"/>' +
    paths.join('') +
    bands
      .filter((b) => b.remaining === 0)
      .map(
        (b) =>
          '<rect x="' +
          x(b.start) +
          '" y="' +
          top +
          '" width="' +
          (x(b.end) - x(b.start)) +
          '" height="' +
          (base - top) +
          '" fill="#fff"/>',
      )
      .join('') +
    '</svg>'
  );
}
