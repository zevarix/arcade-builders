import { inspectShell, type Cabinet, type Station } from './cabinet-model.mjs';
import { Geo, signedArea } from './outline-math.mjs';

export interface ShellSpan {
  start: Station;
  end: Station;
  // Conceptual closure between this straight panel and the next one.
  // This is not a conventional flat sheet or a qualified bent panel.
  transition: Station[];
  changed: boolean;
}

export const spanLength = (a: Station, b: Station) => Math.hypot(a.y - b.y, a.z - b.z);
const same = (a: Station, b: Station) => spanLength(a, b) < 1e-7;

// The station identity is a mounting datum, not the finished corner.
// Only propagate when every original straight edge still has a unique,
// ordered surviving span. Free-form outlines need a separate panel design.
export function shellSpans(profile: Station[], sheet: Station[] = profile): ShellSpan[] | null {
  const nominal = profile.flatMap((start, i) => {
    const end = profile[(i + 1) % profile.length];
    return end ? [{ start, end, transition: [], changed: false }] : [];
  });
  if (sheet === profile || !profile.length) return nominal;
  function along(p: Station, a: Station, b: Station) {
    const dy = b.y - a.y,
      dz = b.z - a.z,
      length = spanLength(a, b);
    const t = ((p.y - a.y) * dy + (p.z - a.z) * dz) / length;
    return (
      t >= -1e-7 &&
      t <= length + 1e-7 &&
      Math.abs((p.y - a.y) * dz - (p.z - a.z) * dy) / length < 1e-7
    );
  }
  const segments = sheet.flatMap((start, i) => {
    const end = sheet[(i + 1) % sheet.length];
    if (!end) return [];
    const index = nominal.findIndex(
      (row) =>
        along(start, row.start, row.end) &&
        along(end, row.start, row.end) &&
        spanLength(row.start, end) > spanLength(row.start, start),
    );
    return [{ start, end, index }];
  });
  const first = segments.findIndex((s) => s.index === 0);
  if (first < 0) return null;
  const ordered = segments.slice(first).concat(segments.slice(0, first));
  let cursor = 0;
  const result: ShellSpan[] = [];
  for (const [i, row] of nominal.entries()) {
    const first = ordered[cursor];
    if (first?.index !== i) return null;
    let end = first.end;
    cursor++;
    while (ordered[cursor]?.index === i) {
      const next = ordered[cursor];
      if (!next) return null;
      end = next.end;
      cursor++;
    }
    const transition = [end];
    while (ordered[cursor]?.index === -1) {
      const next = ordered[cursor];
      if (!next) return null;
      transition.push(next.end);
      cursor++;
    }
    result.push({
      start: first.start,
      end,
      transition: transition.length > 1 ? transition : [],
      changed: !same(first.start, row.start) || !same(end, row.end),
    });
  }
  return cursor === ordered.length ? result : null;
}

export function cabinetSpans(c: Cabinet) {
  const { profile } = inspectShell(c.shell);
  const path = c.geometry?.custom.includes('side') ? c.geometry.side : undefined;
  if (!path) return shellSpans(profile);
  const sheet = Geo.flatten(path, 0.008).map(({ x, y }) => ({ y: x, z: y }));
  return shellSpans(profile, signedArea(path) < 0 ? sheet.reverse() : sheet);
}
