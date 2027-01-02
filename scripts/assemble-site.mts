import { cp, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { minify } from 'terser';
import { writeDiscovery } from './discovery.mts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const authoredStylesheets: readonly string[] = [
  'styles.css',
  'keycaps.css',
  'desktop.css',
  'studio-model.css',
  'enclosure.css',
  'cabinet.css',
  'outline-editor.css',
  'outline-workspace.css',
  'build.css',
  'ready.css',
  'assembly.css',
  'controller.css',
  'controller-live.css',
  'controller-hardware.css',
  'assembly-motion.css',
  'assembly-trace.css',
  'assembly-usb.css',
  'assembly-workshop.css',
  'assembly-fasteners.css',
  'assembly-inspect.css',
  'assembly-labels.css',
  'ready-first.css',
  'first-shopping.css',
  'qualification.css',
  'machining.css',
  'legends.css',
  'heritage.css',
  'accessories.css',
  'accessory-view.css',
  'trim.css',
  'forms.css',
  'motion.css',
  'stations.css',
  'artwork.css',
  'budget.css',
  'wiring.css',
  'wire-view.css',
  'auto-wire.css',
  'electronics.css',
  'surfaces.css',
  'equipment.css',
  'mount.css',
  'review.css',
  'palette-picker.css',
  'catalog.css',
  'encoder-studio.css',
  'procurement.css',
];
export const minifiedStylesheets: readonly string[] = [
  'forms.css',
  'stations.css',
  'outline-editor.css',
  'outline-workspace.css',
  'motion.css',
  'cabinet.css',
  'desktop.css',
  'ready.css',
  'budget.css',
  'assembly.css',
  'controller.css',
  'controller-live.css',
  'controller-hardware.css',
  'assembly-motion.css',
  'assembly-trace.css',
  'assembly-usb.css',
  'assembly-workshop.css',
  'assembly-fasteners.css',
  'assembly-inspect.css',
  'assembly-labels.css',
  'ready-first.css',
  'first-shopping.css',
  'qualification.css',
  'machining.css',
  'wiring.css',
  'wire-view.css',
  'auto-wire.css',
  'artwork.css',
  'catalog.css',
  'encoder-studio.css',
  'procurement.css',
];
const minifiedStylesheetSet = new Set(minifiedStylesheets);
const assets: readonly string[] = [
  '.nojekyll',
  'LICENSE',
  'vendor/themes.css',
  'vendor/mode-control.css',
  'vendor/themes.mjs',
  'vendor/THEMES-LICENSE',
  'vendor/THEMES-CREDITS.md',
  'vendor/emoji-17.0.json',
  'vendor/UNICODE-LICENSE.txt',
  'vendor/EMOJI-CREDITS.md',
  'vendor/pdf-lib.min.js',
  'vendor/PDF-LIB-LICENSE.md',
  'vendor/PDF-LIB-DEPENDENCY-LICENSES.md',
  'brand/web/logo-studio.webp',
  'brand/web/favicon.png',
  'brand/social-preview.jpg',
];

export function minifyStylesheet(css: string): string {
  // Strip formatting around complete declarations in editor stylesheets.
  return css
    .replace(/([;{}])\n[ \t]*/g, '$1')
    .replaceAll(';}', '}')
    .replaceAll(' {', '{');
}

export async function validateAuthoredStylesheets(
  stylesDir = resolve(root, 'styles'),
): Promise<void> {
  const listed = new Set(authoredStylesheets);
  if (listed.size !== authoredStylesheets.length)
    throw Error('Duplicate entries in authoredStylesheets.');
  if (minifiedStylesheetSet.size !== minifiedStylesheets.length)
    throw Error('Duplicate entries in minifiedStylesheets.');
  for (const name of authoredStylesheets) {
    if (!/^[a-z0-9-]+\.css$/.test(name)) throw Error('Invalid authored stylesheet name: ' + name);
  }
  for (const name of minifiedStylesheets) {
    if (!listed.has(name))
      throw Error('Minified stylesheet missing from authoredStylesheets: ' + name);
  }
  const entries = await readdir(stylesDir, { withFileTypes: true });
  const nonRegular = entries
    .filter((entry) => entry.name.endsWith('.css') && !entry.isFile())
    .map((entry) => entry.name)
    .sort();
  if (nonRegular.length > 0)
    throw Error('Non-regular stylesheet entries in styles/: ' + nonRegular.join(', '));
  const disk = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
    .map((entry) => entry.name)
    .sort();
  const diskSet = new Set(disk);
  const unlisted = disk.filter((name) => !listed.has(name));
  if (unlisted.length > 0) throw Error('Unlisted stylesheets in styles/: ' + unlisted.join(', '));
  const missing = authoredStylesheets.filter((name) => !diskSet.has(name));
  if (missing.length > 0) throw Error('Missing stylesheets in styles/: ' + missing.join(', '));
}

export async function emitStylesheets(
  output: string,
  stylesDir = resolve(root, 'styles'),
): Promise<void> {
  await validateAuthoredStylesheets(stylesDir);
  for (const stylesheet of authoredStylesheets) {
    const source = resolve(stylesDir, stylesheet);
    const destination = resolve(output, stylesheet);
    if (minifiedStylesheetSet.has(stylesheet)) {
      const css = await readFile(source, 'utf8');
      await writeFile(destination, minifyStylesheet(css));
    } else await cp(source, destination);
  }
}

export async function assembleSite(output: string): Promise<void> {
  if (!(await stat(resolve(root, 'handbook/dist/index.html'))).isFile())
    throw Error('Build handbook first');
  await validateAuthoredStylesheets();
  await mkdir(output, { recursive: false }); // Fail closed instead of reusing a stale deployment directory.
  // The Pages job builds the checked-out commit. Stamp only the published copy.
  const sha = process.env['GITHUB_SHA'];
  if (sha !== undefined && !/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid build commit.');
  const html = await readFile(resolve(root, 'index.html'), 'utf8');
  await writeFile(
    resolve(output, 'index.html'),
    sha ? html.replace('Local build', 'Build ' + sha.slice(0, 8)) : html,
  );
  await emitStylesheets(output);
  for (const asset of assets) {
    const destination = resolve(output, asset);
    await mkdir(dirname(destination), { recursive: true });
    await cp(resolve(root, asset), destination);
  }
  for (const module of [
    'app.mjs',
    'model.mjs',
    'exports.mjs',
    'layout-model.mjs',
    'group-copy-model.mjs',
    'edit-model.mjs',
    'decal-model.mjs',
    'svg-model.mjs',
  ])
    await copyModule('', module, module === 'layout-model.mjs');
  await mkdir(resolve(output, 'editor'));
  for (const module of [
    'appearance.mjs',
    'palette-picker.mjs',
    'canvas.mjs',
    'dom.mjs',
    'keycaps.mjs',
    'downloads.mjs',
    'export-workflow.mjs',
    'history.mjs',
    'hardware-dialog.mjs',
    'hardware-controls.mjs',
    'layout-dialog.mjs',
    'storage.mjs',
    'underside-dialog.mjs',
    'footprint-dialog.mjs',
    'panel-pattern-dialog.mjs',
    'panel-decal-dialog.mjs',
    'emoji-picker.mjs',
    'image-assets.mjs',
    'panel-image-dialog.mjs',
    'console-presets.mjs',
    'console-preset-dialog.mjs',
    'osc-layouts.mjs',
    'component-placement.mjs',
    'reset-dialog.mjs',
    'confirmation.mjs',
    'clearance-dialog.mjs',
    'shortcut-help.mjs',
    'selection-group-dialog.mjs',
    'viewport.mjs',
    'desktop.mjs',
    'desktop-layout.mjs',
    'desktop-menu.mjs',
    'select-menu.mjs',
    'desktop-inspector.mjs',
    'desktop-measure.mjs',
    'desktop-dom.mjs',
    'rulers.mjs',
    'transform-model.mjs',
    'transform-dialog.mjs',
    'print-dialog.mjs',
    'library-dialog.mjs',
    'library-model.mjs',
    'library-storage.mjs',
    'library-work.mjs',
    'pcb-profile.mjs',
    'pcb-editor.mjs',
    'electronics-model.mjs',
    'electronics-checks.mjs',
    'electronics-geometry.mjs',
    'electronics-routes.mjs',
    'electronics-budget.mjs',
    'electronics-project.mjs',
    'electronics-guide.mjs',
    'electronics-editor.mjs',
    'electronics-fields.mjs',
    'construction-stock.mjs',
    'build-studio.mjs',
    'build-privacy.mjs',
    'build-transfer.mjs',
    'build-revisions.mjs',
    'build-compare.mjs',
    'build-impact.mjs',
    'build-records.mjs',
    'build-ledger.mjs',
    'build-parts.mjs',
    'build-manual.mjs',
    'build-docs.mjs',
    'build-print-pack.mjs',
    'series-model.mjs',
    'series-geometry.mjs',
    'series-view.mjs',
    'series-cost.mjs',
    'series-fit.mjs',
    'series-editor.mjs',
    'series-preview.mjs',
    'series-installation.mjs',
    'series-inputs.mjs',
    'series-tables.mjs',
    'series-window.mjs',
    'woodworking-model.mjs',
    'woodworking-clearances.mjs',
    'woodworking-geometry.mjs',
    'woodworking-presets.mjs',
    'woodworking-editor.mjs',
    'woodworking-fields.mjs',
    'structure-model.mjs',
    'structure-editor.mjs',
    'structure-geometry.mjs',
    'construction-model.mjs',
    'construction-geometry.mjs',
    'construction-editor.mjs',
    'construction-output.mjs',
    'cabinet-controls.mjs',
    'cabinet-controls-dialog.mjs',
    'accessory-detail.mjs',
    'electronics-usb.mjs',
    'assembly-usb.mjs',
    'assembly-motion.mjs',
    'assembly-trace.mjs',
    'assembly-trace-model.mjs',
    'assembly-trace-figure.mjs',
    'assembly-stock.mjs',
    'assembly-kit.mjs',
    'assembly-fasteners.mjs',
    'assembly-fasteners-model.mjs',
    'assembly-inspect.mjs',
    'assembly-inspect-model.mjs',
    'assembly-labels.mjs',
    'assembly-labels-model.mjs',
    'controller-guide.mjs',
    'controller-hardware-input.mjs',
    'controller-hardware-model.mjs',
    'controller-hardware.mjs',
    'controller-live-model.mjs',
    'controller-live-panel.mjs',
    'controller-live.mjs',
    'controller-project.mjs',
    'controller-studio.mjs',
    'exploded-editor.mjs',
    'exploded-model.mjs',
    'exploded-view.mjs',
    'blank-replay.mjs',
    'machining-model.mjs',
    'machining-deck-schema.mjs',
    'machining-deck-model.mjs',
    'machining-deck-core.mjs',
    'machining-deck-checks.mjs',
    'machining-deck-plan.mjs',
    'machining-deck-drawing.mjs',
    'machining-deck-view.mjs',
    'machining-deck-dxf.mjs',
    'machining-deck-report.mjs',
    'machining-contact.mjs',
    'machining-cabinet.mjs',
    'machining-launch.mjs',
    'machining-guide.mjs',
    'machining-view.mjs',
    'machining-features.mjs',
    'machining-drawing.mjs',
    'qualification-checks.mjs',
    'qualification-view.mjs',
    'qualification-record.mjs',
    'qualification-trials.mjs',
    'qualification-fit.mjs',
    'qualification-stock.mjs',
    'qualification-guide.mjs',
    'ready-access.mjs',
    'ready-assemblies.mjs',
    'ready-cuts.mjs',
    'ready-materials.mjs',
    'ready-options.mjs',
    'ready-packet.mjs',
    'ready-part-fields.mjs',
    'ready-presence.mjs',
    'ready-storage.mjs',
    'ready-device.mjs',
    'first-shopping.mjs',
    'first-shopping-view.mjs',
    'first-discrepancies.mjs',
    'first-log.mjs',
    'first-compatibility.mjs',
    'first-review.mjs',
    'controller-host.mjs',
    'controller-host-model.mjs',
    'ready-prototype.mjs',
    'ready-prototype-model.mjs',
    'ready-evidence.mjs',
    'ready-first-build.mjs',
    'ready-carry.mjs',
    'ready-journey.mjs',
    'ready-fabrication-model.mjs',
    'ready-fabrication.mjs',
    'ready-hardware-plan.mjs',
    'ready-hardware.mjs',
    'ready-hardware-view.mjs',
    'ready-sample-model.mjs',
    'ready-sample-pdf.mjs',
    'ready-samples.mjs',
    'ready-editor.mjs',
    'ready-fasteners.mjs',
    'ready-joints.mjs',
    'ready-panels.mjs',
    'ready-presets.mjs',
    'ready-record.mjs',
    'ready-review.mjs',
    'ready-sequence-model.mjs',
    'ready-sequence.mjs',
    'ready-templates-model.mjs',
    'ready-templates-pdf.mjs',
    'ready-templates.mjs',
    'blank-editor.mjs',
    'blank-layout.mjs',
    'blank-sizes.mjs',
    'sample-check.mjs',
    'sample-editor.mjs',
    'cabinet-board-editor.mjs',
    'pocket-record.mjs',
    'pocket-record-model.mjs',
    'wire-harness.mjs',
    'art-fit.mjs',
    'modular-model.mjs',
    'modular-editor.mjs',
    'modular-copy.mjs',
    'heritage-model.mjs',
    'heritage-editor.mjs',
    'trial-model.mjs',
    'trial-cabinet.mjs',
    'trial-editor.mjs',
    'trial-workshop.mjs',
    'trial-evidence.mjs',
    'pcb-bench.mjs',
    'assembly-plan.mjs',
    'plan-document.mjs',
    'plan-layouts.mjs',
    'plan-views.mjs',
    'plan-preview.mjs',
    'enclosure-model.mjs',
    'enclosure-geometry.mjs',
    'enclosure-storage.mjs',
    'enclosure-fields.mjs',
    'enclosure-preview.mjs',
    'enclosure-dialog.mjs',
    'enclosure-inspector.mjs',
    'panel-surface.mjs',
    'dock-model.mjs',
    'dock-checks.mjs',
    'dock-fields.mjs',
    'dock-preview.mjs',
    'dock-dialog.mjs',
    'enclosure-input.mjs',
    'enclosure-layers.mjs',
    'enclosure-installed.mjs',
    'enclosure-service.mjs',
    'enclosure-service-editor.mjs',
    'enclosure-service-report.mjs',
    'enclosure-lid-view.mjs',
    'assembly-scene.mjs',
    'assembly-solids.mjs',
    'mount-model.mjs',
    'mount-fit.mjs',
    'mount-editor.mjs',
    'mount-view.mjs',
    'studio-model.mjs',
    'control-picking.mjs',
    'surface-editor.mjs',
    'surface-model.mjs',
    'surface-view.mjs',
    'equipment-model.mjs',
    'display-stand-model.mjs',
    'display-stand-geometry.mjs',
    'display-stand-checks.mjs',
    'display-stand-editor.mjs',
    'display-stand-view.mjs',
    'display-stand-plan.mjs',
    'equipment-checks.mjs',
    'equipment-geometry.mjs',
    'equipment-view.mjs',
    'equipment-editor.mjs',
    'review-model.mjs',
    'review-geometry.mjs',
    'review-checks.mjs',
    'review-view.mjs',
    'review-editor.mjs',
    'cabinet-model.mjs',
    'cabinet-geometry.mjs',
    'cabinet-history.mjs',
    'outline-editor.mjs',
    'outline-plan.mjs',
    'outline-tools.mjs',
    'outline-clearance.mjs',
    'outline-cost.mjs',
    'outline-math-curves.mjs',
    'outline-math-intersections.mjs',
    'outline-math.mjs',
    'outline-ops.mjs',
    'outline-solid-view.mjs',
    'outline-solids.mjs',
    'shell-spans.mjs',
    'outline-ui-gesture.mjs',
    'outline-ui-model.mjs',
    'outline-ui-panel.mjs',
    'outline-ui-scene.mjs',
    'outline-ui-session.mjs',

    'cabinet-view.mjs',
    'cabinet-detail.mjs',
    'legend-builder.mjs',
    'legend-controls.mjs',
    'legend-specialty.mjs',
    'legend-catalog.mjs',
    'legend-elements.mjs',
    'legend-shortlist.mjs',
    'legend-passage.mjs',
    'legend-gallery.mjs',
    'legend-preview.mjs',
    'accessory-model.mjs',
    'accessory-geometry.mjs',
    'accessory-checks.mjs',
    'accessory-view.mjs',
    'accessory-editor.mjs',
    'caster-set.mjs',
    'accessory-catalog.mjs',
    'accessory-plan.mjs',
    'form-outline.mjs',
    'form-points.mjs',
    'support-follow.mjs',
    'form-model.mjs',
    'form-editor.mjs',
    'form-geometry.mjs',
    'form-presets.mjs',
    'form-plan.mjs',
    'form-transport.mjs',
    'form-view.mjs',
    'motion-model.mjs',
    'motion-editor.mjs',
    'motion-geometry.mjs',
    'motion-path.mjs',
    'motion-view.mjs',
    'station-model.mjs',
    'station-editor.mjs',
    'station-geometry.mjs',
    'station-view.mjs',
    'station-control-view.mjs',
    'sheet-views.mjs',
    'sheet-plan.mjs',
    'sheet-build.mjs',
    'trim-model.mjs',
    'trim-editor.mjs',
    'trim-view.mjs',
    'trim-geometry.mjs',
    'cabinet-studio.mjs',
    'raised-controls.mjs',
    'model-camera.mjs',
    'enclosure-measurements.mjs',
    'enclosure-measurement-storage.mjs',
    'enclosure-measurement-editor.mjs',
    'enclosure-clamps.mjs',
    'enclosure-installation-editor.mjs',
    'enclosure-installation-report.mjs',
    'print-model.mjs',
    'dxf-model.mjs',
    'dxf-dialog.mjs',
    'panel-section-model.mjs',
    'panel-section-editor.mjs',
    'reference-fit.mjs',
    'reference-fit-model.mjs',
    'inspection-model.mjs',
    'inspection-editor.mjs',
    'deck-measurements.mjs',
    'deck-measurements-editor.mjs',
    'retainer-model.mjs',
    'download-dialogs.mjs',
    'print-pdf.mjs',
    'kit-catalog.mjs',
    'kit-model.mjs',
    'kit-fields.mjs',
    'cost-dialog.mjs',
    'cost-fields.mjs',
    'cost-items.mjs',
    'cost-model.mjs',
    'cost-output.mjs',
    'cost-studio.mjs',
    'auto-electronics-preview.mjs',
    'auto-electronics-routes.mjs',
    'auto-electronics.mjs',
    'auto-wire-estimates.mjs',
    'auto-wire-cost.mjs',
    'auto-wire-catalog.mjs',
    'auto-wire-harness.mjs',
    'auto-wire-model.mjs',
    'auto-wire-view.mjs',
    'wire-model.mjs',
    'wire-editor.mjs',
    'wire-presets.mjs',
    'wire-targets.mjs',
    'wire-checks.mjs',
    'wire-view.mjs',
    'wire-output.mjs',
    'wire-studio.mjs',
    'cost-view.mjs',
    'art-archive.mjs',
    'art-canvas.mjs',
    'art-layers.mjs',
    'art-masks.mjs',
    'art-model.mjs',
    'art-preview.mjs',
    'art-print-layout.mjs',
    'art-print-package.mjs',
    'art-print-ui.mjs',
    'art-print.mjs',
    'art-render.mjs',
    'art-sources.mjs',
    'art-state.mjs',
    'art-studio.mjs',
    'artwork-colors.mjs',
    'artwork-develop.mjs',
    'artwork-proof.mjs',
    'artwork-tiles.mjs',
    'panel-pattern-presets.mjs',
    'share-codec.mjs',
    'share-dialog.mjs',
    'archive.mjs',
    'archive-import.mjs',
    'group-duplicate.mjs',
    'recess-dialog.mjs',
    'pocket-tool.mjs',
    'plate-dialog.mjs',
    'mount-dialog.mjs',
    'panel-pocket-dialog.mjs',
    'connect-pockets-dialog.mjs',
    'pocket-connection.mjs',
    'corner-model.mjs',
    'corner-geometry.mjs',
    'corner-solver.mjs',
    'corner-plan.mjs',
    'corner-editor.mjs',
    'dock-config-model.mjs',
    'dock-swap-checks.mjs',
    'dock-restore.mjs',
    'dock-reconcile.mjs',
    'dock-swap-dialog.mjs',
    'catalog-browser.mjs',
    'fightstick-references.mjs',
    'encoder-profiles.mjs',
    'encoder-brook.mjs',
    'encoder-placement.mjs',
    'encoder-budget.mjs',
    'harness-matcher.mjs',
    'harness-reconcile.mjs',
    'encoder-trace.mjs',
    'encoder-studio.mjs',
    'procurement-model.mjs',
    'procurement-demand.mjs',
    'procurement-baskets.mjs',
    'procurement-preview.mjs',
    'procurement-output.mjs',
    'procurement-view.mjs',
  ]) {
    await copyModule(
      'editor',
      module,
      module === 'caster-set.mjs' ||
        module === 'print-model.mjs' ||
        module.startsWith('accessory-') ||
        /^(?:first|controller|assembly|auto|outline|ready|qualification|machining|build|series|woodworking|electronics|structure|construction|corner|dock|exploded|cabinet-controls|library|art|artwork|wire|blank|sample|equipment|display-stand|cabinet-board|cabinet-inspection|pocket|panel-pocket|trim|form|motion|station|sheet|legend|heritage|pcb|modular|trial|enclosure|panel-image|panel-pattern|plan|hardware|retainer|recess|panel-section|reference-fit|inspection|deck|dxf|catalog|fightstick|encoder|harness|procurement)-/.test(
          module,
        ) ||
        module === 'pocket-tool.mjs' ||
        module === 'support-follow.mjs' ||
        module.startsWith('cabinet-') ||
        module.startsWith('art-') ||
        module.startsWith('cost-') ||
        module.startsWith('kit-') ||
        module === 'studio-model.mjs' ||
        module === 'model-camera.mjs' ||
        module.startsWith('review-'),
    );
  }
  async function copyModule(folder: string, module: string, compact: boolean) {
    const source = resolve(root, '.build/editor', folder, module);
    const target = resolve(output, folder, module);
    // Compact editor modules without changing public names or import paths.
    const compactStudio =
      module.startsWith('desktop') ||
      module === 'confirmation.mjs' ||
      module === 'shell-spans.mjs' ||
      module === 'support-follow.mjs';
    if (
      compact ||
      compactStudio ||
      [
        'console-preset-dialog.mjs',
        'osc-layouts.mjs',
        'enclosure-dialog.mjs',
        'mount-editor.mjs',
        'cabinet-model.mjs',
        'cabinet-studio.mjs',
      ].includes(module)
    ) {
      const result = await minify(await readFile(source, 'utf8'), {
        module: true,
        // Compress studio controls, the lazy galleries, workshop tools and shared geometry.
        compress:
          compactStudio ||
          /^(?:first|controller|assembly|auto|outline|ready|qualification|machining|trial|modular|build|series|woodworking|electronics|accessory|caster|trim|structure|construction|corner|dock|exploded|form|station|sheet|motion|legend|wire|cost|art|artwork|blank|sample|cabinet|equipment|display-stand|pcb|retainer|pocket|panel-pocket|recess|heritage|hardware|supplier|american|brook|catalog|fightstick|encoder|harness|procurement)-/.test(
            module,
          )
            ? { passes: 2 }
            : false,
        mangle:
          compactStudio ||
          folder === 'hardware' ||
          module === 'studio-model.mjs' ||
          module === 'cost-items.mjs' ||
          module === 'caster-set.mjs' ||
          module === 'print-model.mjs' ||
          module.startsWith('accessory-') ||
          /^(?:first|controller|assembly|auto|outline|ready|qualification|machining|build|series|woodworking|electronics|structure|construction|corner|dock|exploded|cabinet-controls|library|art|artwork|wire|blank|sample|equipment|display-stand|cabinet-board|cabinet-inspection|pocket|panel-pocket|trim|form|motion|station|sheet|legend|heritage|pcb|modular|trial|enclosure|panel-image|panel-pattern|plan|hardware|retainer|recess|panel-section|reference-fit|inspection|deck|dxf|catalog|fightstick|encoder|harness|procurement)-/.test(
            module,
          ) ||
          module.startsWith('cabinet-') ||
          module === 'pocket-tool.mjs' ||
          module === 'support-follow.mjs' ||
          module.startsWith('review-'),
      });
      if (!result.code) throw Error('Empty assembled module: ' + module);
      await writeFile(target, result.code);
    } else await cp(source, target);
  }
  await mkdir(resolve(output, 'hardware'));
  for (const module of [
    'button-profiles.mjs',
    'catalog.mjs',
    'button-catalog.mjs',
    'seimitsu-evidence.mjs',
    'manufacturer-buttons.mjs',
    'ultimarc-buttons.mjs',
    'ultimarc-profiles.mjs',
    'baolian-evidence.mjs',
    'baolian-buttons.mjs',
    'crown-buttons.mjs',
    'osc-buttons.mjs',
    'osc-boards.mjs',
    'baolian-levers.mjs',
    'crown-levers.mjs',
    'ist-levers.mjs',
    'deck-catalog.mjs',
    'deck-profiles.mjs',
    'recess-advice.mjs',
    'fabrication-review.mjs',
    'planning-clearances.mjs',
    'supplier-schema.mjs',
    'american-parts.mjs',
    'brook-encoders.mjs',
    'supplier-offers.mjs',
    'supplier-catalog.mjs',
  ])
    await copyModule(
      'hardware',
      module,
      [
        'catalog.mjs',
        'deck-catalog.mjs',
        'deck-profiles.mjs',
        'button-profiles.mjs',
        'recess-advice.mjs',
        'button-catalog.mjs',
        'seimitsu-evidence.mjs',
        'manufacturer-buttons.mjs',
        'ultimarc-buttons.mjs',
        'ultimarc-profiles.mjs',
        'baolian-evidence.mjs',
        'baolian-buttons.mjs',
        'crown-buttons.mjs',
        'osc-buttons.mjs',
        'osc-boards.mjs',
        'baolian-levers.mjs',
        'crown-levers.mjs',
        'ist-levers.mjs',
        'supplier-schema.mjs',
        'american-parts.mjs',
        'brook-encoders.mjs',
        'supplier-offers.mjs',
        'supplier-catalog.mjs',
      ].includes(module),
    );
  await cp(resolve(root, 'handbook/dist'), resolve(output, 'docs'), { recursive: true });
  await cp(resolve(root, 'public/design.schema.json'), resolve(output, 'design.schema.json'));
  await cp(resolve(root, 'public/design-v2.schema.json'), resolve(output, 'design-v2.schema.json'));
  await cp(resolve(root, 'public/design-v3.schema.json'), resolve(output, 'design-v3.schema.json'));
  await cp(resolve(root, 'public/design-v4.schema.json'), resolve(output, 'design-v4.schema.json'));
  await cp(resolve(root, 'public/design-v5.schema.json'), resolve(output, 'design-v5.schema.json'));
  await cp(resolve(root, 'public/design-v6.schema.json'), resolve(output, 'design-v6.schema.json'));
  await cp(resolve(root, 'public/design-v7.schema.json'), resolve(output, 'design-v7.schema.json'));
  await cp(resolve(root, 'public/design-v8.schema.json'), resolve(output, 'design-v8.schema.json'));
  await cp(resolve(root, 'public/design-v9.schema.json'), resolve(output, 'design-v9.schema.json'));
  await cp(
    resolve(root, 'public/design-v10.schema.json'),
    resolve(output, 'design-v10.schema.json'),
  );
  await cp(
    resolve(root, 'public/design-v11.schema.json'),
    resolve(output, 'design-v11.schema.json'),
  );
  await cp(
    resolve(root, 'public/design-v12.schema.json'),
    resolve(output, 'design-v12.schema.json'),
  );
  await writeDiscovery(output);
  console.log('Assembled editor and handbook: ' + output);
}

function isMainEntry(entry: string | undefined): boolean {
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return import.meta.url === pathToFileURL(resolve(entry)).href;
  }
}

if (isMainEntry(process.argv[1])) {
  await assembleSite(resolve(process.argv[2] ?? '_site'));
}
