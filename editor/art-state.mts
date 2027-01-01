import type { Design } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { artDevelopment, type ArtFace, type ArtHeldFace, type ArtSeamLink } from './art-masks.mjs';
import { evaluateArtProofs, type ArtProofReport } from './artwork-proof.mjs';
import {
  emptyArtwork,
  layerLimit,
  newLayer,
  validateLayer,
  type ArtLayer,
  type ArtProject,
  type ArtDocument,
} from './art-model.mjs';
import { ArtSources, type ArtSource } from './art-sources.mjs';

interface Revision {
  artwork: ArtDocument;
  selection: string;
}

export class ArtState {
  project: ArtProject;
  sources: ArtSources;
  faces: ArtFace[] = [];
  held: ArtHeldFace[] = [];
  seams: ArtSeamLink[] = [];
  selected = '';
  selection = '';
  proportional = true;
  openings = true;
  guides = true;
  proofOverlay = false;
  undo: Revision[] = [];
  redo: Revision[] = [];
  urls = new Map<string, string>();
  saved: ArtProject | undefined;
  constructor(project: ArtProject, sources = new ArtSources()) {
    this.project = project;
    this.sources = sources;
    this.geometry(project.design, project.cabinet);
  }
  geometry(design: Design, cabinet?: Cabinet) {
    if (this.project.design !== design || this.project.cabinet !== cabinet)
      this.project = {
        version: 1,
        design,
        ...(cabinet ? { cabinet } : {}),
        ...(cabinet && this.project.cabinet === cabinet && this.project.workshop
          ? { workshop: this.project.workshop }
          : {}),
        ...(cabinet && this.project.inactiveWorkshops
          ? { inactiveWorkshops: this.project.inactiveWorkshops }
          : {}),
        ...(this.project.records ? { records: this.project.records } : {}),
        ...(this.project.wiring ? { wiring: this.project.wiring } : {}),
        ...(this.project.budget ? { budget: this.project.budget } : {}),
        artwork: this.art,
      };
    const dev = artDevelopment(design, cabinet);
    this.faces = dev.faces;
    this.held = dev.held;
    this.seams = dev.seams;
    this.selected =
      this.face?.id ?? this.faces.find((f) => f.id === 'marquee')?.id ?? this.faces[0]?.id ?? '';
  }
  get art() {
    return this.project.artwork;
  }
  get face() {
    return this.faces.find((f) => f.id === this.selected);
  }
  private proofCache?: {
    faces: readonly ArtFace[];
    artwork: ArtDocument;
    cabinet: Cabinet | undefined;
    report: ArtProofReport;
  };
  get proofReport() {
    const { faces, art, project } = this;
    const cached = this.proofCache;
    if (cached?.faces === faces && cached.artwork === art && cached.cabinet === project.cabinet) {
      return cached.report;
    }
    const report = evaluateArtProofs(faces, art, project.cabinet);
    this.proofCache = { faces, artwork: art, cabinet: project.cabinet, report };
    return report;
  }
  faceName(id: string) {
    return (
      this.faces.find((f) => f.id === id)?.name ??
      (id.startsWith('controller-') ? 'Unavailable controller' : 'Unavailable surface')
    );
  }
  get layer() {
    return this.art.layers.find((l) => l.id === this.selection);
  }
  get dormant() {
    return [
      ...new Set(
        this.art.layers
          .flatMap((l) => l.faces)
          .filter((id) => !this.faces.some((f) => f.id === id)),
      ),
    ];
  }
  choose(id: string, layer?: string) {
    this.selected = id;
    this.selection =
      layer ??
      (this.layer?.faces.includes(id)
        ? this.selection
        : ([...this.art.layers].reverse().find((l) => l.faces.includes(id) && !l.hidden)?.id ??
          ''));
  }
  frame() {
    const {
      project,
      faces,
      seams,
      selected,
      layer,
      urls,
      proportional,
      openings,
      guides,
      proofOverlay,
    } = this;
    const staleFaces = new Set(this.proofReport.stale.map((row) => row.faceId));
    return {
      project,
      faces,
      seams,
      selected,
      layer,
      urls,
      proportional,
      openings,
      guides,
      proofOverlay,
      staleFaces,
    };
  }
  remember(): Revision {
    return { artwork: this.art, selection: this.selection };
  }
  change(artwork: ArtDocument, selection = this.selection) {
    if (artwork.layers.length > layerLimit)
      throw Error('A project holds up to ' + layerLimit + ' artwork layers.');
    if (JSON.stringify(artwork) === JSON.stringify(this.art)) return;
    this.undo.push(this.remember());
    if (this.undo.length > 80) this.undo.shift();
    this.redo.length = 0;
    this.restore({ artwork, selection });
  }
  private restore(next: Revision) {
    this.project = { ...this.project, artwork: next.artwork };
    this.selection = next.selection;
    const id = this.layer?.faces.find((id) => this.faces.some((f) => f.id === id));
    if (id && !this.layer?.faces.includes(this.selected)) this.selected = id;
  }
  travel(back: boolean) {
    const next = (back ? this.undo : this.redo).pop();
    if (!next) return;
    (back ? this.redo : this.undo).push(this.remember());
    this.restore(next);
  }
  edit(next: ArtLayer) {
    const layer = validateLayer(next);
    const before = this.layer;
    if (layer.id !== before?.id) return;
    if (before.locked && layer.locked) throw Error('Unlock this layer to edit it.');
    this.change({ ...this.art, layers: this.art.layers.map((l) => (l === before ? layer : l)) });
  }
  insert(rows: ArtLayer[]) {
    const selected = rows.at(-1);
    if (!selected) return;
    this.change(
      { ...this.art, layers: [...this.art.layers, ...rows.map(validateLayer)] },
      selected.id,
    );
  }
  preview(ref: ArtSource) {
    if (this.urls.has(ref.id)) return;
    const src = this.sources.preview(ref);
    if (!src) return;
    const bytes = Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    this.urls.set(ref.id, URL.createObjectURL(new Blob([bytes], { type: 'image/png' })));
  }
  release() {
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
  }
  async migrate() {
    const { design, cabinet } = this.project;
    const rows = await this.sources.legacy(design, cabinet);
    const imported = new Set(this.art.imported ?? []);
    const layers = [...this.art.layers];
    for (const face of this.faces) {
      const panel = face.controller?.panelImage;
      const ref = rows.find((r) =>
        panel ? r.ref.id === panel.id : r.face === face.id && face.id !== 'controller',
      )?.ref;
      if (!ref) continue;
      const marker = face.id + ':' + ref.id;
      if (imported.has(marker)) continue;
      const layer = newLayer('image', [face], ref);
      if (panel) {
        layer.width = panel.width;
        layer.height = (panel.width * ref.pixelHeight) / ref.pixelWidth;
        layer.x = panel.x - face.width / 2;
        layer.y = panel.y - face.height / 2;
        layer.angle = panel.angle;
        layer.opacity = panel.opacity;
      }
      imported.add(marker);
      let position = 0;
      for (const [i, existing] of layers.entries()) {
        if (
          existing.source &&
          existing.faces.includes(face.id) &&
          imported.has(face.id + ':' + existing.source.id)
        )
          position = i + 1;
      }
      layers.splice(position, 0, validateLayer(layer));
    }
    if (layers.length > layerLimit || imported.size > 256)
      throw Error('Artwork limit reached. Back up the project and remove unused layers.');
    if (layers.length !== this.art.layers.length) {
      const artwork = { ...this.art, layers, imported: [...imported] };
      // The first migration is the starting document. For a later change of build,
      // bring the newly discovered layers into the same undo history as any import.
      if (this.undo.length || this.redo.length || this.art.layers.length) this.change(artwork);
      else this.project = { ...this.project, artwork };
      // Undo can remove imported layers. Remember that those originals were
      // already considered so re-entering Artwork cannot clear Redo.
      for (const revision of this.undo)
        revision.artwork = { ...revision.artwork, imported: artwork.imported };
    }
    for (const { source } of layers) if (source) this.preview(source);
    this.choose(this.selected);
  }
}
export const fromController = (design: Design): ArtProject => ({
  version: 1,
  design,
  artwork: emptyArtwork(),
});
