import { Geo, outlineLimit } from './outline-math.mjs';
import { units } from './dom.mjs';
import {
  active,
  adjustArm,
  distance,
  editAnchors,
  point,
  primary,
  translate,
  vec,
  type Arm,
  type Point,
  type Snapshot,
} from './outline-ui-model.mjs';
import { size } from './outline-ui-scene.mjs';
import { type Mode, type OutlineSession } from './outline-ui-session.mjs';

interface Drag {
  type: 'move' | 'curve' | 'pen' | 'arm' | 'pan';
  before: Snapshot;
  start: Point;
  last: Point;
  id: number;
  moved: boolean;
  toggle: boolean;
  arm: Arm;
}
function modeOf(key: string): Mode | undefined {
  switch (key) {
    case 'a':
      return 'select';
    case 'm':
      return 'multi';
    case 'p':
      return 'pen';
    case '+':
    case '=':
      return 'add';
    case '-':
      return 'remove';
    case 'c':
      return 'curve';
    case 'r':
      return 'measure';
    case 'h':
      return 'pan';
    default:
      return undefined;
  }
}
function hit(e: MouseEvent) {
  const el = e.target instanceof Element ? e.target.closest('[data-anchor]') : null;
  return el ? Number(el.getAttribute('data-anchor')) : -1;
}
export function bindGestures(session: OutlineSession, dialog: HTMLDialogElement) {
  const { scene, overlay } = session,
    { svg } = scene;
  let drag: Drag | undefined;
  function snap(p: Point, skip: number[]) {
    const round = (v: number) => (session.snap ? Math.round(v / session.snap) * session.snap : v);
    const result: Point = { x: round(p.x), y: round(p.y) };
    overlay.alignment = {};
    if (overlay.guides) {
      const source = session.state.draft?.points ?? session.points;
      for (const axis of ['x', 'y'] as const) {
        let d = 4 / scene.scale;
        for (const [i, q] of source.entries()) {
          if (skip.includes(i)) continue;
          const off = Math.abs(p[axis] - q[axis]);
          if (off < d) {
            result[axis] = q[axis];
            overlay.alignment[axis] = q[axis];
            d = off;
          }
        }
      }
    }
    return result;
  }
  function nearest(e: MouseEvent) {
    const at = Geo.nearest(session.points, scene.world(scene.local(e)));
    return at.d * scene.scale <= (e instanceof PointerEvent && e.pointerType === 'touch' ? 23 : 14)
      ? at
      : null;
  }
  function end() {
    drag = undefined;
    session.dragging = false;
    overlay.alignment = {};
    overlay.hover = null;
    svg.classList.remove('ol-moving');
  }
  function abort() {
    if (!drag) return;
    session.state = drag.before;
    end();
    session.show('Gesture canceled.');
  }
  function begin(e: PointerEvent, type: Drag['type'], toggle = false, arm: Arm = 'o') {
    const start = scene.local(e);
    svg.setPointerCapture(e.pointerId);
    drag = {
      type,
      start,
      last: start,
      toggle,
      id: e.pointerId,
      moved: false,
      before: structuredClone(session.state),
      arm,
    };
    session.dragging = true;
    svg.classList.add('ol-moving');
  }
  svg.onpointerdown = (e) => {
    if (drag || e.button > 1) return;
    e.preventDefault();
    svg.focus({ preventScroll: true });
    const { state, mode } = session,
      i = hit(e),
      pos = scene.world(scene.local(e));
    if (mode === 'pan' || e.button === 1) {
      begin(e, 'pan');
      return;
    }
    if (mode === 'pen') {
      overlay.hover = null;
      if (state.draft && i === 0) {
        session.close();
        return;
      }
      const ps = state.draft?.points ?? [];
      if (ps.length >= outlineLimit) {
        session.show('Close this path before adding more points.', true);
        return;
      }
      const p = snap(pos, []),
        last = ps.at(-1);
      if (last && distance(p, last) < 1e-7) {
        session.show('Place this point farther from the previous anchor.', true);
        return;
      }
      begin(e, 'pen');
      session.mirror = false;
      state.draft ??= { operation: session.operation, points: [] };
      state.draft.points.push(p);
      session.show();
      return;
    }
    if (mode === 'measure') {
      const p = session.points[i] ?? snap(pos, []);
      const [a, b] = overlay.measure;
      if (!a || b) {
        overlay.measure = [p];
        session.show('Choose a second position.');
      } else {
        overlay.measure = [a, p];
        session.show(
          'Distance ' +
            size(distance(a, p)) +
            ' · X ' +
            size(p.x - a.x) +
            ' · Y ' +
            size(p.y - a.y),
        );
      }
      return;
    }
    if (mode === 'add') {
      const edge = nearest(e);
      if (edge) session.add(edge.index, edge.t);
      else session.show('Tap closer to the perimeter.', true);
      return;
    }
    const arm = e.target instanceof Element ? e.target.getAttribute('data-arm') : null;
    if (arm === 'i' || arm === 'o') {
      begin(e, 'arm', false, arm);
      return;
    }
    if (i < 0) return;
    const multiple = e.shiftKey || mode === 'multi',
      already = state.selected.includes(i);
    if (mode === 'remove') {
      state.selected = [i];
      session.remove();
      return;
    }
    if (mode === 'curve') {
      state.selected = [i];
      begin(e, 'curve');
      session.show();
      return;
    }
    if (!already && !multiple) state.selected = [i];
    else state.selected = [...state.selected.filter((k) => k !== i), i];
    begin(e, 'move', already && multiple && state.selected.length > 1);
    session.show();
  };
  svg.ondblclick = (e) => {
    if (drag || session.mode !== 'select' || hit(e) >= 0) return;
    const edge = nearest(e);
    if (edge) session.add(edge.index, edge.t);
  };
  svg.onpointermove = (e) => {
    const at = scene.local(e),
      q = scene.world(at);
    if (!drag) {
      if (session.mode === 'add') overlay.hover = nearest(e);
      else if (session.state.draft && session.mode === 'pen' && e.pointerType !== 'touch')
        overlay.hover = hit(e) === 0 ? point(session.state.draft.points, 0) : snap(q, []);
      else return;
      scene.paint(session.state, overlay);
      return;
    }
    const gesture = drag;
    if (gesture.id !== e.pointerId) return;
    if (!gesture.moved && distance(at, gesture.start) < 2) return;
    gesture.moved = true;
    if (gesture.type === 'pan') {
      scene.pan(at.x - gesture.last.x, at.y - gesture.last.y);
      gesture.last = at;
      scene.paint(session.state, overlay);
      return;
    }
    const { before, arm, type } = gesture;
    const k = primary(before);
    if (type === 'pen') {
      const last = session.state.draft?.points.at(-1);
      if (last) adjustArm(last, 'o', vec(q, last), false);
      scene.paint(session.state, overlay);
      return;
    }
    const next = structuredClone(before),
      ps = active(next),
      p = point(ps, k);
    if (type === 'move') {
      const [dx, dy] = vec(q, scene.world(gesture.start));
      const v = snap({ x: p.x + dx, y: p.y + dy }, next.selected);
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) {
          v.y = p.y;
          delete overlay.alignment.y;
        } else {
          v.x = p.x;
          delete overlay.alignment.x;
        }
      }
      translate(ps, next.selected, session.mirror, { x: v.x - p.x, y: v.y - p.y });
    } else {
      const [dx, dy] = vec(q, p),
        a = (Math.round((Math.atan2(dy, dx) * 4) / Math.PI) * Math.PI) / 4,
        d = Math.hypot(dx, dy);
      editAnchors(
        ps,
        [k],
        session.mirror,
        (r) =>
          adjustArm(r, arm, e.shiftKey ? [Math.cos(a) * d, Math.sin(a) * d] : [dx, dy], e.altKey),
        arm,
      );
    }
    session.state = next;
    session.show('X ' + size(p.x) + ' · Y ' + size(p.y));
  };
  svg.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const { before, type, moved, toggle } = drag;
    end();
    if (type === 'pan') {
      session.show();
      return;
    }
    if (type === 'pen') {
      session.commit(before, 'Pen point ' + (session.state.draft?.points.length ?? 1));
      return;
    }
    if (!moved) {
      if (type === 'curve') {
        const p = session.current;
        session.smooth(!p.i && !p.o);
        return;
      }
      if (toggle) session.state.selected.pop();
      else if (type === 'move' && session.mode === 'select' && !e.shiftKey)
        session.state.selected = [primary(session.state)];
      session.show();
      return;
    }
    session.commit(before, type === 'move' ? 'Move anchors' : 'Adjust tangent');
  };
  svg.onpointercancel = abort;
  svg.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) abort();
  };
  svg.onpointerleave = () => {
    if (!drag) {
      overlay.hover = null;
      overlay.alignment = {};
      scene.paint(session.state, overlay);
    }
  };
  svg.addEventListener(
    'wheel',
    (e) => {
      if (drag) return;
      e.preventDefault();
      scene.magnify(Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.002), scene.local(e));
      session.show();
    },
    { passive: false },
  );
  // A Pen action can hide the button just activated, and numeric fields
  // blur on Enter. Keep shortcuts available when focus falls back to body.
  const keys = new AbortController();
  dialog.addEventListener('close', () => keys.abort(), { once: true });
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        !dialog.open ||
        e.isComposing ||
        e.defaultPrevented ||
        (e.target !== document.body && e.target instanceof Node && !dialog.contains(e.target))
      )
        return;
      const key = e.key.toLowerCase(),
        cmd = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        if (drag || session.state.draft || session.mode !== 'select') {
          e.preventDefault();
          if (drag) abort();
          else if (session.state.draft) session.abandon();
          else session.tool('select');
        }
        return;
      }
      if (
        (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (drag) return;
      if (cmd) {
        if (key === 'z' || key === 'y') {
          e.preventDefault();
          session.travel(key === 'y' || e.shiftKey ? 1 : -1);
        }
        if (key === 'a' && !session.state.draft) {
          e.preventDefault();
          session.state.selected = session.points.map((_, i) => i);
          session.tool('multi');
        }
        return;
      }
      if (e.altKey) return;
      if (session.state.draft) {
        if (key === 'enter' && e.target === svg) {
          e.preventDefault();
          session.close();
        }
        if (key === 'backspace') {
          e.preventDefault();
          session.travel(-1);
        }
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        session.remove();
        return;
      }
      if (key.startsWith('arrow')) {
        e.preventDefault();
        const step =
          (session.snap || (units() === 'in' ? 1 / 16 : 1 / 25.4)) * (e.shiftKey ? 4 : 1);
        const up = session.state.layer === 'side' ? 1 : -1;
        session.move({
          x: key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0,
          y: key === 'arrowup' ? up * step : key === 'arrowdown' ? -up * step : 0,
        });
        return;
      }
      if (key === 'f') {
        scene.fit(session.state);
        session.show();
        return;
      }
      const t = modeOf(key);
      if (t) {
        e.preventDefault();
        session.tool(t);
      }
    },
    { signal: keys.signal },
  );
  return abort;
}
