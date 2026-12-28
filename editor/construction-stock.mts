import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { names, type Face } from './surface-model.mjs';

export function stockSchedule(c: Cabinet) {
  const { height, depth, profile, inside } = inspectShell(c.shell);
  // Segments follow the same perimeter and face IDs as Artwork. Report
  // nominal panel spans even where a real cover or insert will be fitted.
  const sides = (['left', 'right'] as const).map((key) => ({
    key,
    label: names[key],
    width: depth,
    span: height,
    thickness: c.shell[key],
  }));
  const perimeter: Face[] = [
    'base',
    'front',
    ...(c.shell.returns ?? []).map(() => 'front' as const),
    'deck',
    'display',
    'underside',
    'marquee',
    'top',
    'back',
  ];
  return [
    ...sides,
    ...perimeter.map((key, i) => {
      const a = profile[i],
        b = profile[(i + 1) % perimeter.length];
      return {
        key,
        label: key === 'front' && i > 1 ? 'Front return ' + (i - 1) : names[key],
        width: inside,
        span: a && b ? Math.hypot(a.y - b.y, a.z - b.z) : null,
        thickness: key === 'front' && i > 1 ? null : (c.construction?.stock[key] ?? null),
      };
    }),
  ];
}
