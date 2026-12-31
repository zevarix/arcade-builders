import type { Cabinet } from './cabinet-model.mjs';
import { standRouteWaypoints } from './display-stand-checks.mjs';
import type { Electronics, Lead } from './electronics-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import { axes, names } from './electronics-geometry.mjs';
import { routeInfo, type routeScene } from './electronics-routes.mjs';

type Scene = ReturnType<typeof routeScene>;

// Try a straight centerline, then doglegs in the six directions around the
// blocking group. Every candidate uses the same checks as Trace, including
// local coordinates for inclined braces. The search is deliberately bounded.
// The offset is a search step, never a clearance or bend-radius specification.
export function suggestRoute(
  c: Cabinet,
  plan: Electronics,
  lead: Lead,
  scene: Scene,
  slack: number | null,
): Lead | { reason: string; blocked: boolean } {
  const direct = routeInfo(c, plan, lead, scene);
  const [a, b] = direct.points;
  if (!a || !b || !direct.distance)
    return {
      reason: 'Enter both distinct port locations before estimating cable.',
      blocked: false,
    };
  if (!scene.shell.profile.length || scene.shell.width === null)
    return { reason: 'Complete the shell outline before routing.', blocked: !!direct.hits.size };
  if (scene.missing.length)
    return {
      reason: 'Complete the missing envelopes for ' + names(scene.missing) + '.',
      blocked: !!direct.hits.size || direct.findings.some((f) => f.level === 'note'),
    };
  const inside = (r: typeof direct) => !r.hits.size && !r.findings.some((f) => f.level === 'note');
  if (inside(direct)) return { ...lead, slack };

  const from = plan.devices.find((d) => d.id === lead.from);
  const to = plan.devices.find((d) => d.id === lead.to);
  const standPlan = lead.kind === 'air' ? null : standRouteWaypoints(c, from?.part, to?.part, a, b);
  if (standPlan) {
    const validStand = (r: typeof direct) =>
      !r.hits.size &&
      !r.findings.some((f) => f.level === 'note' && f.message.includes('Path leaves the shell'));
    let standBest: Lead | undefined;
    let standDist = Infinity;
    const tryStand = (extra: Point3[]) => {
      const bends = standPlan.reverse
        ? [...extra, ...standPlan.waypoints]
        : [...standPlan.waypoints, ...extra];
      const attempt = {
        ...lead,
        points: bends.map((p, i) => ({ ...p, label: 'Stand route ' + (i + 1) })),
        slack,
      };
      const r = routeInfo(c, plan, attempt, scene);
      if (r.distance && r.distance < standDist && validStand(r)) {
        standBest = attempt;
        standDist = r.distance;
      }
      return r;
    };
    const base = tryStand([]);
    if (!standBest) {
      const sHits = [...base.hits];
      const { anchor, target } = standPlan;
      for (const axis of axes) {
        if (anchor[axis] !== target[axis]) {
          tryStand([{ ...anchor, [axis]: target[axis] }]);
          tryStand([{ ...target, [axis]: anchor[axis] }]);
        }
        if (!sHits.length) continue;
        const low = Math.min(...sHits.map((h) => h.box.min[axis]));
        const high = Math.max(...sHits.map((h) => h.box.max[axis]));
        for (const lane of [low - 0.5, high + 0.5]) {
          if (Math.abs(lane) > 10000) continue;
          const p1 = { ...anchor, [axis]: lane },
            p2 = { ...target, [axis]: lane };
          if (axes.every((k) => p1[k] === p2[k])) continue;
          tryStand(standPlan.reverse ? [p2, p1] : [p1, p2]);
        }
      }
    }
    if (standBest) return standBest;
  }

  const hits = [...direct.hits];
  let best: Lead | undefined;
  let distance = Infinity;
  function tryPath(bends: Point3[]) {
    const points = bends.map((p, i) => ({ ...p, label: 'Proposed bend ' + (i + 1) }));
    const attempt = { ...lead, points, slack };
    const r = routeInfo(c, plan, attempt, scene);
    if (r.distance && r.distance < distance && inside(r)) {
      best = attempt;
      distance = r.distance;
    }
  }
  for (const axis of axes) {
    if (a[axis] !== b[axis]) {
      tryPath([{ ...a, [axis]: b[axis] }]);
      tryPath([{ ...b, [axis]: a[axis] }]);
    }
    if (!hits.length) continue;
    const low = Math.min(...hits.map((h) => h.box.min[axis]));
    const high = Math.max(...hits.map((h) => h.box.max[axis]));
    for (const lane of [low - 0.5, high + 0.5]) {
      if (Math.abs(lane) > 10000) continue;
      const start = { ...a, [axis]: lane };
      const end = { ...b, [axis]: lane };
      if (axes.every((k) => start[k] === end[k])) continue;
      tryPath([start, end]);
    }
  }
  return (
    best ?? {
      blocked: true,
      reason: hits.length
        ? 'Add a manual route around ' + names(hits.map((h) => h.label)) + '.'
        : 'Route leaves the shell. Check the opening and add manual waypoints.',
    }
  );
}
