import { panelImageGeometry, type Design } from '../model.mjs';
import { resolveImage } from './image-assets.mjs';
import { panelFinish } from './canvas.mjs';
import { el } from './dom.mjs';
import { raisedControls } from './raised-controls.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
export function panelSurface(design: Design, finish: number, prefix: string) {
  const art = panelFinish(design, false, prefix);
  const ref = design.panelImage;
  if (ref) {
    const layer = el('g', { 'clip-path': 'url(#' + prefix + 'panel-clip)' });
    art.finish.append(layer);
    void resolveImage(ref)
      .then((data) => {
        if (data) layer.append(el('image', { ...panelImageGeometry(ref), href: data }));
      })
      .catch(() => layer.remove());
  }
  art.addDecals();
  const controls = raisedControls(design.parts, finish, prefix);
  return {
    bounds: controls.bounds,
    project(panel: (x: number, y: number, h: number) => Point3, scale: number) {
      const raised = controls.draw(panel, scale);
      if (!raised.front) return { raised, face: null };
      const o = panel(0, 0, finish),
        x = panel(1, 0, finish),
        y = panel(0, 1, finish);
      const matrix = [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y];
      if (Math.abs((x.x - o.x) * (y.y - o.y) - (y.x - o.x) * (x.y - o.y)) > 1e-8) {
        art.finish.setAttribute('transform', 'matrix(' + matrix.join(' ') + ')');
        return { raised, face: art };
      }
      return { raised, face: null };
    },
    paint(group: SVGGElement, panel: (x: number, y: number, h: number) => Point3, scale: number) {
      const { raised, face } = this.project(panel, scale);
      if (face) group.append(face.defs, face.finish);
      if (raised.front) group.append(raised.controls);
      else group.prepend(raised.controls);
    },
  };
}
