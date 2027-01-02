import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

// Uncompressed file budgets are deterministic, unlike wall-clock timing on shared CI.
const initialAssets = [
  'index.html',
  'styles.css',
  'keycaps.css',
  'app.mjs',
  'model.mjs',
  'decal-model.mjs',
  'editor/appearance.mjs',
  'editor/canvas.mjs',
  'editor/dom.mjs',
  'editor/keycaps.mjs',
  'editor/downloads.mjs',
  'editor/component-placement.mjs',
  'editor/history.mjs',
  'editor/hardware-controls.mjs',
  'hardware/button-profiles.mjs',
  'hardware/deck-catalog.mjs',
  'hardware/deck-profiles.mjs',
  'hardware/recess-advice.mjs',
  'hardware/button-catalog.mjs',
  'hardware/seimitsu-evidence.mjs',
  'hardware/manufacturer-buttons.mjs',
  'hardware/ultimarc-buttons.mjs',
  'hardware/baolian-evidence.mjs',
  'hardware/baolian-buttons.mjs',
  'hardware/crown-buttons.mjs',
  'hardware/osc-buttons.mjs',
  'hardware/osc-boards.mjs',
  'editor/storage.mjs',
  'editor/underside-dialog.mjs',
  'vendor/themes.css',
  'vendor/mode-control.css',
  'vendor/themes.mjs',
  'brand/web/logo-studio.webp',
  'brand/web/favicon.png',
];
export async function checkAssetBudget(output: string): Promise<void> {
  let initial = 0;
  for (const path of initialAssets) initial += (await stat(join(output, path))).size;
  const picker =
    (await stat(join(output, 'editor/palette-picker.mjs'))).size +
    (await stat(join(output, 'palette-picker.css'))).size;
  const footprintDialog = (await stat(join(output, 'editor/footprint-dialog.mjs'))).size;
  const artworkColors = (await stat(join(output, 'editor/artwork-colors.mjs'))).size;
  let legendsBytes = (await stat(join(output, 'legends.css'))).size;
  let kitBytes = 0;
  let wiringStudio =
    (await stat(join(output, 'wiring.css'))).size +
    (await stat(join(output, 'wire-view.css'))).size;
  let controllerStudio = 0;
  for (const name of ['controller', 'controller-live', 'controller-hardware'])
    controllerStudio += (await stat(join(output, name + '.css'))).size;
  let autoWiring = (await stat(join(output, 'auto-wire.css'))).size;
  let electronicsStudio = (await stat(join(output, 'electronics.css'))).size;
  let budgetStudio =
    (await stat(join(output, 'editor/modular-model.mjs'))).size +
    (await stat(join(output, 'budget.css'))).size;
  let artworkStudio = (await stat(join(output, 'artwork.css'))).size;
  let geometryStudio =
    (await stat(join(output, 'outline-editor.css'))).size +
    (await stat(join(output, 'outline-workspace.css'))).size;
  for (const name of await readdir(join(output, 'editor'))) {
    if (/^(?:outline-.+|cabinet-geometry|cabinet-history)\.mjs$/.test(name))
      geometryStudio += (await stat(join(output, 'editor', name))).size;
    if (/^legend-.*\.mjs$/.test(name))
      legendsBytes += (await stat(join(output, 'editor', name))).size;
    if (/^art-.*\.mjs$/.test(name))
      artworkStudio += (await stat(join(output, 'editor', name))).size;
    if (/^kit-.*\.mjs$/.test(name)) kitBytes += (await stat(join(output, 'editor', name))).size;
    if (/^controller-.*\.mjs$/.test(name))
      controllerStudio += (await stat(join(output, 'editor', name))).size;
    if (/^auto-.*\.mjs$/.test(name)) autoWiring += (await stat(join(output, 'editor', name))).size;
    if (/^electronics-.*\.mjs$/.test(name))
      electronicsStudio += (await stat(join(output, 'editor', name))).size;
    if (/^wire-.*\.mjs$/.test(name))
      wiringStudio += (await stat(join(output, 'editor', name))).size;
    if (/^cost-.*\.mjs$/.test(name))
      budgetStudio += (await stat(join(output, 'editor', name))).size;
  }
  const imageAssets = (await stat(join(output, 'editor/image-assets.mjs'))).size;
  const imageDialog = (await stat(join(output, 'editor/panel-image-dialog.mjs'))).size;
  const libraryWorkflow =
    (await stat(join(output, 'editor/library-dialog.mjs'))).size +
    (await stat(join(output, 'editor/library-model.mjs'))).size +
    (await stat(join(output, 'editor/library-storage.mjs'))).size +
    (await stat(join(output, 'editor/library-work.mjs'))).size;
  const inspector =
    (await stat(join(output, 'editor/enclosure-inspector.mjs'))).size +
    (await stat(join(output, 'enclosure.css'))).size;
  const enclosureWorkflow = (
    await Promise.all(
      [
        'enclosure-model',
        'enclosure-geometry',
        'enclosure-storage',
        'enclosure-fields',
        'enclosure-preview',
        'enclosure-dialog',
      ].map(async (name) => (await stat(join(output, 'editor', name + '.mjs'))).size),
    )
  ).reduce((sum, bytes) => sum + bytes, 0);
  // The planner and 3D view share the measurement modules. Track their cost separately.
  const measuredEnclosure = (
    await Promise.all(
      [
        'enclosure-input',
        'enclosure-layers',
        'enclosure-installed',
        'pcb-profile',
        'enclosure-service',
        'enclosure-measurements',
        'enclosure-measurement-storage',
        'enclosure-measurement-editor',
      ].map(async (name) => (await stat(join(output, 'editor', name + '.mjs'))).size),
    )
  ).reduce((sum, bytes) => sum + bytes, 0);
  const planBytes = (
    await Promise.all(
      ['assembly-plan', 'plan-document', 'plan-layouts', 'plan-views', 'plan-preview'].map(
        async (name) => (await stat(join(output, 'editor', name + '.mjs'))).size,
      ),
    )
  ).reduce((sum, bytes) => sum + bytes, 0);
  const dockEditor = (
    await Promise.all(
      ['model', 'checks', 'dialog', 'fields', 'preview'].map(
        async (name) => (await stat(join(output, 'editor', 'dock-' + name + '.mjs'))).size,
      ),
    )
  ).reduce((sum, bytes) => sum + bytes, 0);
  const dockConfigs = (await stat(join(output, 'editor/dock-config-model.mjs'))).size;
  const dockSwap =
    (await stat(join(output, 'editor/dock-swap-checks.mjs'))).size +
    (await stat(join(output, 'editor/dock-swap-dialog.mjs'))).size;
  const dockRestore = (await stat(join(output, 'editor/dock-restore.mjs'))).size;
  const dockChangeover = (await stat(join(output, 'editor/dock-reconcile.mjs'))).size;
  const serviceEditor =
    (await stat(join(output, 'editor/enclosure-service-editor.mjs'))).size +
    (await stat(join(output, 'editor/enclosure-service-report.mjs'))).size +
    (await stat(join(output, 'editor/enclosure-lid-view.mjs'))).size;
  const sharedScene = (await stat(join(output, 'editor', 'assembly-scene.mjs'))).size;
  // The solid builder is shared by the controller and cabinet. Include it in
  // the startup total and budget it separately from the service UI.
  const sharedSolids = (await stat(join(output, 'editor', 'assembly-solids.mjs'))).size;
  const mount = (
    await Promise.all(
      [
        'mount.css',
        'editor/panel-surface.mjs',
        ...['model', 'fit', 'editor', 'view'].map((s) => 'editor/mount-' + s + '.mjs'),
      ].map(async (file) => (await stat(join(output, file))).size),
    )
  ).reduce((a, b) => a + b, 0);
  const raisedControls = (await stat(join(output, 'editor', 'raised-controls.mjs'))).size;
  const displayStand = (await stat(join(output, 'editor/display-stand-editor.mjs'))).size;
  const displayStandPlan = (await stat(join(output, 'editor/display-stand-plan.mjs'))).size;
  const equipment = (
    await Promise.all(
      [
        'equipment.css',
        'editor/cabinet-board-editor.mjs',
        'editor/display-stand-model.mjs',
        'editor/display-stand-geometry.mjs',
        ...['model', 'view', 'geometry', 'checks', 'editor'].map(
          (s) => 'editor/equipment-' + s + '.mjs',
        ),
      ].map(async (file) => (await stat(join(output, file))).size),
    )
  ).reduce((a, b) => a + b, 0);
  const review = (
    await Promise.all(
      [
        'review.css',
        ...['model', 'geometry', 'checks', 'view', 'editor'].map(
          (s) => 'editor/review-' + s + '.mjs',
        ),
      ].map(async (file) => (await stat(join(output, file))).size),
    )
  ).reduce((a, b) => a + b, 0);
  const surfaces = (
    await Promise.all(
      [
        'surfaces.css',
        // Shared perimeter-derived surface geometry is loaded by the cabinet.
        'editor/shell-spans.mjs',
        ...['model', 'view', 'editor'].map((s) => 'editor/surface-' + s + '.mjs'),
      ].map(async (file) => (await stat(join(output, file))).size),
    )
  ).reduce((a, b) => a + b, 0);
  const parts = (
    await Promise.all(
      [
        'accessories.css',
        'accessory-view.css',
        'editor/caster-set.mjs',
        'trim.css',
        ...['model', 'view', 'geometry', 'checks', 'catalog', 'editor', 'plan'].map(
          (s) => 'editor/accessory-' + s + '.mjs',
        ),
        ...['model', 'view', 'geometry', 'editor'].map((s) => 'editor/trim-' + s + '.mjs'),
      ].map(async (file) => (await stat(join(output, file))).size),
    )
  ).reduce((a, b) => a + b, 0);
  const forms = (
    await Promise.all(
      [
        'forms.css',
        'motion.css',
        'stations.css',
        'editor/form-model.mjs',
        'editor/form-editor.mjs',
        'editor/form-geometry.mjs',
        'editor/form-presets.mjs',
        'editor/form-plan.mjs',
        'editor/form-transport.mjs',
        'editor/form-view.mjs',
        'editor/motion-model.mjs',
        'editor/motion-editor.mjs',
        'editor/motion-geometry.mjs',
        'editor/motion-path.mjs',
        'editor/motion-view.mjs',
        'editor/station-model.mjs',
        'editor/station-editor.mjs',
        'editor/station-geometry.mjs',
        'editor/station-view.mjs',
        'editor/station-control-view.mjs',
        'editor/sheet-views.mjs',
        'editor/sheet-plan.mjs',
        'editor/sheet-build.mjs',
      ].map(async (file) => (await stat(join(output, file))).size),
    )
  ).reduce((sum, size) => sum + size, 0);
  const cabinet = (
    await Promise.all(
      [
        'cabinet.css',
        'editor/cabinet-model.mjs',
        'editor/form-outline.mjs',
        'editor/form-points.mjs',
        'editor/support-follow.mjs',
        'editor/cabinet-view.mjs',
        'editor/cabinet-studio.mjs',
        'editor/confirmation.mjs',
      ].map(async (file) => (await stat(join(output, file))).size),
    )
  ).reduce((total, n) => total + n, 0);
  const picking = (await stat(join(output, 'editor/control-picking.mjs'))).size;
  const studioModel =
    (await stat(join(output, 'editor', 'studio-model.mjs'))).size +
    (await stat(join(output, 'editor', 'model-camera.mjs'))).size +
    (await stat(join(output, 'studio-model.css'))).size;
  // The default 3D view also loads the shared assembly calculations. Count
  // them once here, independently of the limits on the optional planners.
  const startupModel =
    studioModel +
    sharedScene +
    sharedSolids +
    picking +
    raisedControls +
    (
      await Promise.all(
        [
          'enclosure-measurement-storage',
          'enclosure-storage',
          'enclosure-measurements',
          'enclosure-model',
          'enclosure-installed',
          'pcb-profile',
          'enclosure-geometry',
          'enclosure-input',
          'enclosure-layers',
          'enclosure-service',
        ].map(async (name) => (await stat(join(output, 'editor', name + '.mjs'))).size),
      )
    ).reduce((total, n) => total + n, 0);
  const installationEditor =
    (await stat(join(output, 'editor/pcb-editor.mjs'))).size +
    (await stat(join(output, 'editor/enclosure-installation-editor.mjs'))).size +
    (await stat(join(output, 'editor/enclosure-installation-report.mjs'))).size;
  const room = (
    await Promise.all(
      [
        'heritage.css',
        'editor/heritage-editor.mjs',
        'editor/heritage-model.mjs',
        'editor/modular-copy.mjs',
        'editor/modular-editor.mjs',
        'editor/modular-model.mjs',
        'editor/trial-model.mjs',
        'editor/trial-cabinet.mjs',
        'editor/trial-editor.mjs',
      ].map(async (file) => (await stat(join(output, file))).size),
    )
  ).reduce((a, b) => a + b, 0);
  assert.ok(room <= 48 * 1024, 'Build Room dialogs exceed 48 KiB');
  const clampEditor = (await stat(join(output, 'editor/enclosure-clamps.mjs'))).size;
  const downloadDialogs = (await stat(join(output, 'editor/download-dialogs.mjs'))).size;
  const sections =
    (await stat(join(output, 'editor/panel-section-model.mjs'))).size +
    (await stat(join(output, 'editor/panel-section-editor.mjs'))).size;
  const references =
    (await stat(join(output, 'editor/reference-fit-model.mjs'))).size +
    (await stat(join(output, 'editor/reference-fit.mjs'))).size;
  assert.ok(sections <= 16 * 1024, 'Panel sections exceed 16 KiB');
  assert.ok(references <= 16 * 1024, 'Cabinet reference checks exceed 16 KiB');
  const inspection =
    (await stat(join(output, 'editor/inspection-editor.mjs'))).size +
    (await stat(join(output, 'editor/inspection-model.mjs'))).size;
  assert.ok(inspection <= 16 * 1024, 'CAD measurement review exceeds 16 KiB');
  const dxfWorkflow =
    (await stat(join(output, 'editor/dxf-model.mjs'))).size +
    (await stat(join(output, 'editor/dxf-dialog.mjs'))).size;
  const printWorkflow =
    (await stat(join(output, 'editor/print-model.mjs'))).size +
    (await stat(join(output, 'editor/print-pdf.mjs'))).size +
    (await stat(join(output, 'editor/print-dialog.mjs'))).size;
  const transformModel = (await stat(join(output, 'editor/transform-model.mjs'))).size;
  const transformDialog = (await stat(join(output, 'editor/transform-dialog.mjs'))).size;
  const viewport =
    (await stat(join(output, 'editor/viewport.mjs'))).size +
    (await stat(join(output, 'editor/rulers.mjs'))).size;
  const desktop = (
    await Promise.all(
      [
        'desktop.css',
        ...[
          'desktop',
          'desktop-layout',
          'desktop-inspector',
          'desktop-measure',
          'desktop-menu',
          'select-menu',
          'desktop-dom',
        ].map((name) => 'editor/' + name + '.mjs'),
      ].map(async (path) => (await stat(join(output, path))).size),
    )
  ).reduce((total, size) => total + size, 0);
  const selectionGroup = (await stat(join(output, 'editor/selection-group-dialog.mjs'))).size;
  const editModel = (await stat(join(output, 'edit-model.mjs'))).size;
  const placement = (await stat(join(output, 'editor/component-placement.mjs'))).size;
  const resetDialog =
    (await stat(join(output, 'editor/reset-dialog.mjs'))).size +
    (await stat(join(output, 'editor/confirmation.mjs'))).size;
  const consolePresets = (await stat(join(output, 'editor/console-presets.mjs'))).size;
  const consoleDialog = (await stat(join(output, 'editor/console-preset-dialog.mjs'))).size;
  const oscLayouts = (await stat(join(output, 'editor/osc-layouts.mjs'))).size;
  const archiveImport = (await stat(join(output, 'editor/archive-import.mjs'))).size;
  const emojiPicker = (await stat(join(output, 'editor/emoji-picker.mjs'))).size;
  const emojiCatalog = (await stat(join(output, 'vendor/emoji-17.0.json'))).size;
  const decalDialog =
    (await stat(join(output, 'editor/panel-decal-dialog.mjs'))).size + artworkColors;
  const patternDialog =
    artworkColors +
    (await stat(join(output, 'editor/panel-pattern-dialog.mjs'))).size +
    (await stat(join(output, 'editor/panel-pattern-presets.mjs'))).size;
  const pdf = (await stat(join(output, 'vendor/pdf-lib.min.js'))).size;
  const exports = (await stat(join(output, 'exports.mjs'))).size;
  const exportWorkflow = (await stat(join(output, 'editor/export-workflow.mjs'))).size;
  const fabrication = (await stat(join(output, 'hardware/fabrication-review.mjs'))).size;
  const clearanceModel = (await stat(join(output, 'hardware/planning-clearances.mjs'))).size;
  const supplierCatalogBytes =
    (await stat(join(output, 'hardware/supplier-schema.mjs'))).size +
    (await stat(join(output, 'hardware/supplier-catalog.mjs'))).size;
  const americanPartsBytes = (await stat(join(output, 'hardware/american-parts.mjs'))).size;
  // Include both the model evidence and the electrical map in the Brook allowance.
  const brookEncodersBytes =
    (await stat(join(output, 'hardware/brook-encoders.mjs'))).size +
    (await stat(join(output, 'editor/encoder-brook.mjs'))).size;
  const supplierOffersBytes = (await stat(join(output, 'hardware/supplier-offers.mjs'))).size;
  const catalogBrowserBytes =
    (await stat(join(output, 'editor/catalog-browser.mjs'))).size +
    (await stat(join(output, 'catalog.css'))).size;
  const fightstickReferencesBytes = (await stat(join(output, 'editor/fightstick-references.mjs')))
    .size;
  const encoderProfilesBytes = (await stat(join(output, 'editor/encoder-profiles.mjs'))).size;
  const encoderPlacementBytes = (await stat(join(output, 'editor/encoder-placement.mjs'))).size;
  const encoderBudgetBytes = (await stat(join(output, 'editor/encoder-budget.mjs'))).size;
  const harnessMatcherBytes = (await stat(join(output, 'editor/harness-matcher.mjs'))).size;
  const harnessReconcileBytes = (await stat(join(output, 'editor/harness-reconcile.mjs'))).size;
  const encoderTraceBytes = (await stat(join(output, 'editor/encoder-trace.mjs'))).size;
  const encoderStudioBytes =
    (await stat(join(output, 'editor/encoder-studio.mjs'))).size +
    (await stat(join(output, 'encoder-studio.css'))).size;
  const procurementModelBytes = (await stat(join(output, 'editor/procurement-model.mjs'))).size;
  const procurementDemandBytes = (await stat(join(output, 'editor/procurement-demand.mjs'))).size;
  const procurementBasketsBytes = (await stat(join(output, 'editor/procurement-baskets.mjs'))).size;
  const procurementPreviewBytes = (await stat(join(output, 'editor/procurement-preview.mjs'))).size;
  const procurementOutputBytes = (await stat(join(output, 'editor/procurement-output.mjs'))).size;
  const procurementViewBytes = (await stat(join(output, 'editor/procurement-view.mjs'))).size;
  const procurementCssBytes = (await stat(join(output, 'procurement.css'))).size;
  const clearanceDialog = (await stat(join(output, 'editor/clearance-dialog.mjs'))).size;
  const svgModel = (await stat(join(output, 'svg-model.mjs'))).size;
  const archive = (await stat(join(output, 'editor/archive.mjs'))).size;
  const groupCopyModel = (await stat(join(output, 'group-copy-model.mjs'))).size;
  const groupDuplicate = (await stat(join(output, 'editor/group-duplicate.mjs'))).size;
  const shortcutHelp = (await stat(join(output, 'editor/shortcut-help.mjs'))).size;
  // Both editing paths load the same cutter comparison on demand.
  const workshopBytes = async (...names: string[]) =>
    (
      await Promise.all(
        names.map(async (n) => (await stat(join(output, 'editor/' + n + '.mjs'))).size),
      )
    ).reduce((a, b) => a + b, 0);
  const machining =
    (await stat(join(output, 'machining.css'))).size +
    (await workshopBytes(
      'machining-model',
      'machining-contact',
      'machining-cabinet',
      'machining-launch',
      'machining-guide',
      'machining-view',
      'machining-features',
      'machining-drawing',
    ));
  const deckMachiningModel = await workshopBytes('machining-deck-schema', 'machining-deck-model');
  const deckMachiningChecks = await workshopBytes('machining-deck-core', 'machining-deck-checks');
  const deckMachiningPlan = await workshopBytes('machining-deck-plan');
  const deckMachiningDrawing = await workshopBytes('machining-deck-drawing');
  const deckMachiningView = await workshopBytes('machining-deck-view');
  const deckMachiningDxf = await workshopBytes('machining-deck-dxf');
  const deckMachiningReport = await workshopBytes('machining-deck-report');
  const cornerGeometry = await workshopBytes('corner-model', 'corner-geometry');
  const cornerSolver = await workshopBytes('corner-solver');
  const cornerPlan = await workshopBytes('corner-plan');
  const cornerEditorBytes = await workshopBytes('corner-editor');
  const artworkDevelopBytes = await workshopBytes('artwork-develop');
  const artworkProofBytes = await workshopBytes('artwork-proof');
  const artworkTilesBytes = await workshopBytes('artwork-tiles');
  artworkStudio += artworkDevelopBytes + artworkProofBytes + artworkTilesBytes;
  const qualification =
    (await stat(join(output, 'qualification.css'))).size +
    (await workshopBytes(
      'qualification-checks',
      'qualification-view',
      'qualification-record',
      'qualification-trials',
      'qualification-fit',
      'qualification-stock',
      'qualification-guide',
    ));
  const mixedStock = await workshopBytes('blank-sizes');
  const cabinetDetail = await workshopBytes('cabinet-detail');
  const displayStandChecks = await workshopBytes('display-stand-checks');
  const displayStandView = await workshopBytes('display-stand-view');
  const workshopPlanning = await workshopBytes(
    'blank-replay',
    'ready-access',
    'ready-assemblies',
    'ready-cuts',
    'ready-joints',
    'ready-materials',
    'ready-options',
    'ready-packet',
    'ready-part-fields',
    'ready-presence',
    'ready-storage',
    'ready-device',
  );
  const readiness =
    (await stat(join(output, 'first-shopping.css'))).size +
    (await workshopBytes(
      'first-shopping',
      'first-shopping-view',
      'first-discrepancies',
      'first-log',
      'first-compatibility',
      'first-review',
      'ready-prototype',
      'ready-prototype-model',
    ));
  const firstBuild =
    (await stat(join(output, 'ready-first.css'))).size +
    (await workshopBytes(
      'ready-evidence',
      'ready-first-build',
      'ready-carry',
      'ready-journey',
      'ready-fabrication-model',
      'ready-fabrication',
      'ready-hardware-plan',
      'ready-hardware',
      'ready-hardware-view',
      'ready-sample-model',
      'ready-sample-pdf',
      'ready-samples',
    ));
  const readyBytes =
    (await stat(join(output, 'ready.css'))).size +
    (await workshopBytes(
      'ready-editor',
      'ready-fasteners',
      'ready-panels',
      'ready-presets',
      'ready-record',
      'ready-review',
      'ready-sequence-model',
      'ready-sequence',
      'ready-templates-model',
      'ready-templates-pdf',
      'ready-templates',
    ));
  const projectStudio =
    (await stat(join(output, 'build.css'))).size +
    (await workshopBytes(
      'build-studio',
      'build-privacy',
      'build-transfer',
      'build-revisions',
      'build-compare',
      'build-impact',
      'build-records',
      'build-ledger',
      'build-parts',
      'build-manual',
      'build-docs',
      'build-print-pack',
    ));
  const trialEvidence = await workshopBytes('trial-workshop', 'trial-evidence');
  const boardBench = await workshopBytes('pcb-bench');
  const series = await workshopBytes(
    'series-model',
    'series-geometry',
    'series-view',
    'series-cost',
    'series-fit',
    'series-editor',
    'series-preview',
    'series-installation',
    'series-inputs',
    'series-tables',
    'series-window',
  );
  const woodworking = await workshopBytes(
    'woodworking-model',
    'woodworking-clearances',
    'woodworking-geometry',
    'woodworking-presets',
    'woodworking-editor',
    'woodworking-fields',
  );
  const construction = await workshopBytes(
    'construction-stock',
    'structure-model',
    'structure-editor',
    'structure-geometry',
    'construction-model',
    'construction-geometry',
    'construction-editor',
    'construction-output',
  );
  const assemblyMotion =
    (await workshopBytes('assembly-motion')) +
    (await stat(join(output, 'assembly-motion.css'))).size;
  const assemblyTrace =
    (await workshopBytes('assembly-trace', 'assembly-trace-model', 'assembly-trace-figure')) +
    (await stat(join(output, 'assembly-trace.css'))).size;
  const assemblyStock =
    (await workshopBytes('assembly-stock')) + (await stat(join(output, 'assembly.css'))).size;
  const assemblyTools =
    (await workshopBytes('assembly-kit')) +
    (await stat(join(output, 'assembly-workshop.css'))).size;
  const assemblyFasteners =
    (await workshopBytes('assembly-fasteners', 'assembly-fasteners-model')) +
    (await stat(join(output, 'assembly-fasteners.css'))).size;
  const assemblyLabels =
    (await workshopBytes('assembly-labels', 'assembly-labels-model')) +
    (await stat(join(output, 'assembly-labels.css'))).size;
  const assemblyInspect =
    (await workshopBytes('assembly-inspect', 'assembly-inspect-model')) +
    (await stat(join(output, 'assembly-inspect.css'))).size;
  const assemblyUsb =
    (await workshopBytes('assembly-usb')) + (await stat(join(output, 'assembly-usb.css'))).size;
  const exploded = await workshopBytes('exploded-editor', 'exploded-model', 'exploded-view');
  const cabinetControls = await workshopBytes('cabinet-controls', 'cabinet-controls-dialog');
  const detail = await workshopBytes('accessory-detail');
  const toolingRecords = await workshopBytes('pocket-record', 'pocket-record-model');
  const sheetLayout = await workshopBytes('blank-editor', 'blank-layout');
  const sampleCheck = await workshopBytes('sample-check', 'sample-editor');
  const cutter = (await stat(join(output, 'editor/pocket-tool.mjs'))).size;
  const recessDialog =
    cutter +
    (await stat(join(output, 'editor/retainer-model.mjs'))).size +
    (await stat(join(output, 'editor/recess-dialog.mjs'))).size;
  const plateDialog = (await stat(join(output, 'editor/plate-dialog.mjs'))).size;
  const layoutDialog = (await stat(join(output, 'editor/layout-dialog.mjs'))).size;
  const layoutModel = (await stat(join(output, 'layout-model.mjs'))).size;
  const mountDialog = (await stat(join(output, 'editor/mount-dialog.mjs'))).size;
  const shareCodec = (await stat(join(output, 'editor/share-codec.mjs'))).size;
  const shareDialog = (await stat(join(output, 'editor/share-dialog.mjs'))).size;
  const hardwareDialog =
    (await stat(join(output, 'editor/deck-measurements.mjs'))).size +
    (await stat(join(output, 'editor/deck-measurements-editor.mjs'))).size +
    (await stat(join(output, 'editor/hardware-dialog.mjs'))).size;
  const panelPocketDialog =
    cutter + (await stat(join(output, 'editor/panel-pocket-dialog.mjs'))).size;
  const connection =
    (await stat(join(output, 'editor/pocket-connection.mjs'))).size +
    (await stat(join(output, 'editor/connect-pockets-dialog.mjs'))).size;
  console.log(
    JSON.stringify({
      assetBudget: {
        initialEditorBytes: initial + desktop + viewport + startupModel,
        startupModelBytes: startupModel,
        startupModelLimit: 136 * 1024,
        coreEditorBytes: initial,
        coreEditorLimit: 600 * 1024,
        palettePickerBytes: picker,
        palettePickerLimit: 8 * 1024,
        footprintDialogBytes: footprintDialog,
        footprintDialogLimit: 16 * 1024,
        patternDialogBytes: patternDialog,
        patternDialogLimit: 16 * 1024,
        decalDialogBytes: decalDialog,
        decalDialogLimit: 16 * 1024,
        emojiPickerBytes: emojiPicker,
        emojiPickerLimit: 8 * 1024,
        emojiCatalogBytes: emojiCatalog,
        emojiCatalogLimit: 256 * 1024,
        pdfBytes: pdf,
        pdfLimit: 600 * 1024,
        exportBytes: exports,
        exportLimit: 32 * 1024,
        exportWorkflowBytes: exportWorkflow,
        fabricationReviewBytes: fabrication,
        clearanceModelBytes: clearanceModel,
        clearanceDialogBytes: clearanceDialog,
        clearanceWorkflowLimit: 16 * 1024,
        exportWorkflowLimit: 8 * 1024,
        svgModelBytes: svgModel,
        svgModelLimit: 24 * 1024,
        kitBytes,
        kitLimit: 24 * 1024,
        electronicsStudioBytes: electronicsStudio,
        electronicsStudioLimit: 64 * 1024,
        autoWiring,
        autoWiringLimit: 48 * 1024,
        wiringStudioBytes: wiringStudio,
        wiringStudioLimit: 64 * 1024,
        budgetStudioBytes: budgetStudio,
        buildRoomBytes: room,
        buildRoomLimit: 48 * 1024,
        budgetStudioLimit: 80 * 1024,
        artworkStudioBytes: artworkStudio,
        artworkStudioLimit: 128 * 1024,
        artworkDevelopBytes,
        artworkDevelopLimit: 16 * 1024,
        artworkProofBytes,
        artworkProofLimit: 16 * 1024,
        artworkTilesBytes,
        artworkTilesLimit: 16 * 1024,
        imageAssetsBytes: imageAssets,
        imageAssetsLimit: 16 * 1024,
        imageDialogBytes: imageDialog,
        imageDialogLimit: 16 * 1024,
        resetDialogBytes: resetDialog,
        resetDialogLimit: 8 * 1024,
        enclosureInspectorBytes: inspector,
        enclosureInspectorLimit: 16 * 1024,
        enclosureWorkflowBytes: enclosureWorkflow,
        enclosureWorkflowLimit: 72 * 1024,
        measuredEnclosureBytes: measuredEnclosure,
        measuredEnclosureLimit: 64 * 1024,
        planBytes,
        planLimit: 30 * 1024,
        dockEditorBytes: dockEditor,
        dockEditorLimit: 64 * 1024,
        dockConfigsBytes: dockConfigs,
        dockConfigsLimit: 24 * 1024,
        dockSwapBytes: dockSwap,
        dockSwapLimit: 24 * 1024,
        dockRestoreBytes: dockRestore,
        dockRestoreLimit: 16 * 1024,
        dockChangeoverBytes: dockChangeover,
        dockChangeoverLimit: 24 * 1024,
        sharedSceneBytes: sharedScene,
        raisedControlBytes: raisedControls,
        raisedControlLimit: 10 * 1024,
        pickingBytes: picking,
        pickingLimit: 4 * 1024,
        mountBytes: mount,
        mountLimit: 56 * 1024,
        solidsBytes: sharedSolids,
        toolingRecordsBytes: toolingRecords,
        toolingRecordsLimit: 16 * 1024,
        mixedStock,
        mixedStockLimit: 4 * 1024,
        cabinetDetail,
        cabinetDetailLimit: 6 * 1024,
        displayStandViewBytes: displayStandView,
        displayStandViewLimit: 12 * 1024,
        machining,
        machiningLimit: 48 * 1024,
        deckMachiningModelBytes: deckMachiningModel,
        deckMachiningModelLimit: 16 * 1024,
        deckMachiningChecksBytes: deckMachiningChecks,
        deckMachiningChecksLimit: 32 * 1024,
        deckMachiningPlanBytes: deckMachiningPlan,
        deckMachiningPlanLimit: 16 * 1024,
        deckMachiningDrawingBytes: deckMachiningDrawing,
        deckMachiningDrawingLimit: 16 * 1024,
        deckMachiningViewBytes: deckMachiningView,
        deckMachiningViewLimit: 28 * 1024,
        deckMachiningDxfBytes: deckMachiningDxf,
        deckMachiningDxfLimit: 20 * 1024,
        deckMachiningReportBytes: deckMachiningReport,
        deckMachiningReportLimit: 12 * 1024,
        qualification,
        qualificationLimit: 32 * 1024,
        workshopPlanning,
        workshopPlanningLimit: 56 * 1024,
        readiness,
        readinessLimit: 32 * 1024,
        firstBuild,
        firstBuildLimit: 64 * 1024,
        readyBytes,
        readyLimit: 80 * 1024,
        sheetLayoutBytes: sheetLayout,
        sheetLayoutLimit: 16 * 1024,
        sampleCheckBytes: sampleCheck,
        sampleCheckLimit: 16 * 1024,
        displayStandBytes: displayStand,
        displayStandLimit: 24 * 1024,
        displayStandPlanBytes: displayStandPlan,
        displayStandPlanLimit: 16 * 1024,
        equipmentBytes: equipment,
        equipmentLimit: 56 * 1024,
        displayStandChecksBytes: displayStandChecks,
        displayStandChecksLimit: 24 * 1024,
        reviewBytes: review,
        reviewLimit: 56 * 1024,
        surfaceBytes: surfaces,
        surfaceLimit: 36 * 1024,
        formsBytes: forms,
        formsLimit: 96 * 1024,
        series,
        trialEvidence,
        trialEvidenceLimit: 12 * 1024,
        boardBench,
        boardBenchLimit: 8 * 1024,
        projectStudio,
        projectStudioLimit: 72 * 1024,
        seriesLimit: 40 * 1024,
        woodworking,
        woodworkingLimit: 26 * 1024,
        construction,
        exploded,
        controllerStudio,
        controllerStudioLimit: 64 * 1024,
        assemblyMotion,
        assemblyTrace,
        assemblyStock,
        assemblyTools,
        assemblyFasteners,
        assemblyLabels,
        assemblyInspect,
        assemblyUsb,
        cabinetControls,
        detail,
        partsBytes: parts,
        partsLimit: 96 * 1024,
        legendsBytes,
        legendsLimit: 56 * 1024,
        geometryStudio,
        geometryStudioLimit: 96 * 1024,
        cabinetBytes: cabinet,
        cabinetLimit: 56 * 1024,
        studioModelBytes: studioModel,
        studioModelLimit: 24 * 1024,
        serviceEditorBytes: serviceEditor + sharedScene,
        serviceEditorLimit: 37 * 1024,
        installationEditorBytes: installationEditor,
        installationEditorLimit: 22 * 1024,
        clampEditorBytes: clampEditor,
        clampEditorLimit: 12 * 1024,
        libraryWorkflowBytes: libraryWorkflow,
        libraryWorkflowLimit: 32 * 1024,
        downloadDialogsBytes: downloadDialogs,
        downloadDialogsLimit: 2 * 1024,
        dxfWorkflowBytes: dxfWorkflow,
        panelSectionBytes: sections,
        panelSectionLimit: 16 * 1024,
        referenceFitBytes: references,
        referenceFitLimit: 16 * 1024,
        inspectionBytes: inspection,
        inspectionLimit: 16 * 1024,
        dxfWorkflowLimit: 24 * 1024,
        printWorkflowBytes: printWorkflow,
        printWorkflowLimit: 24 * 1024,
        transformModelBytes: transformModel,
        transformDialogBytes: transformDialog,
        transformWorkflowLimit: 16 * 1024,
        desktopWorkspaceBytes: desktop,
        desktopWorkspaceLimit: 96 * 1024,
        viewportBytes: viewport,
        viewportLimit: 12 * 1024,
        selectionGroupBytes: selectionGroup,
        selectionGroupLimit: 8 * 1024,
        editModelBytes: editModel,
        editModelLimit: 4 * 1024,
        placementBytes: placement,
        placementLimit: 8 * 1024,
        consolePresetsBytes: consolePresets,
        consolePresetsLimit: 16 * 1024,
        consoleDialogBytes: consoleDialog,
        consoleDialogLimit: 16 * 1024,
        oscLayoutsBytes: oscLayouts,
        oscLayoutsLimit: 12 * 1024,
        archiveImportBytes: archiveImport,
        archiveImportLimit: 12 * 1024,
        archiveBytes: archive,
        archiveLimit: 32 * 1024,
        groupCopyModelBytes: groupCopyModel,
        shortcutHelpBytes: shortcutHelp,
        shortcutHelpLimit: 8 * 1024,
        groupDuplicateBytes: groupDuplicate + groupCopyModel,
        groupDuplicateLimit: 16 * 1024,
        recessDialogBytes: recessDialog,
        recessDialogLimit: 16 * 1024,
        plateDialogBytes: plateDialog,
        plateDialogLimit: 16 * 1024,
        layoutDialogBytes: layoutDialog,
        layoutDialogLimit: 16 * 1024,
        layoutModelBytes: layoutModel,
        layoutWorkflowBytes: layoutDialog + layoutModel,
        layoutWorkflowLimit: 24 * 1024,
        mountDialogBytes: mountDialog,
        mountDialogLimit: 16 * 1024,
        shareCodecBytes: shareCodec,
        shareCodecLimit: 8 * 1024,
        shareDialogBytes: shareDialog,
        shareDialogLimit: 16 * 1024,
        hardwareDialogBytes: hardwareDialog,
        hardwareDialogLimit: 16 * 1024,
        panelPocketDialogBytes: panelPocketDialog,
        panelPocketDialogLimit: 16 * 1024,
        connectionBytes: connection,
        connectionLimit: 24 * 1024,
        supplierCatalogBytes,
        supplierCatalogLimit: 48 * 1024,
        americanPartsBytes,
        americanPartsLimit: 72 * 1024,
        brookEncodersBytes,
        brookEncodersLimit: 56 * 1024,
        supplierOffersBytes,
        supplierOffersLimit: 44 * 1024,
        catalogBrowserBytes,
        catalogBrowserLimit: 56 * 1024,
        fightstickReferencesBytes,
        fightstickReferencesLimit: 24 * 1024,
        encoderProfilesBytes,
        encoderProfilesLimit: 36 * 1024,
        encoderPlacementBytes,
        encoderPlacementLimit: 24 * 1024,
        encoderBudgetBytes,
        encoderBudgetLimit: 16 * 1024,
        harnessMatcherBytes,
        harnessMatcherLimit: 32 * 1024,
        harnessReconcileBytes,
        harnessReconcileLimit: 28 * 1024,
        encoderTraceBytes,
        encoderTraceLimit: 20 * 1024,
        encoderStudioBytes,
        encoderStudioLimit: 44 * 1024,
        procurementModelBytes,
        procurementModelLimit: 24 * 1024,
        procurementDemandBytes,
        procurementDemandLimit: 24 * 1024,
        procurementBasketsBytes,
        procurementBasketsLimit: 28 * 1024,
        procurementPreviewBytes,
        procurementPreviewLimit: 24 * 1024,
        procurementOutputBytes,
        procurementOutputLimit: 24 * 1024,
        procurementViewBytes,
        procurementViewLimit: 40 * 1024,
        procurementCssBytes,
        procurementCssLimit: 8 * 1024,
      },
    }),
  );
  assert.ok(initial <= 600 * 1024, 'Core editor assets exceed 600 KiB uncompressed');
  assert.ok(picker <= 8 * 1024, 'Lazy palette picker exceeds 8 KiB');
  assert.ok(footprintDialog <= 16 * 1024, 'Lazy footprint dialog exceeds 16 KiB');
  assert.ok(patternDialog <= 16 * 1024, 'Lazy artwork dialog exceeds 16 KiB');
  assert.ok(decalDialog <= 16 * 1024, 'Lazy decal dialog exceeds 16 KiB');
  assert.ok(emojiPicker <= 8 * 1024, 'Lazy emoji picker exceeds 8 KiB');
  assert.ok(emojiCatalog <= 256 * 1024, 'Lazy Unicode emoji catalog exceeds 256 KiB');
  assert.ok(pdf <= 600 * 1024, 'Lazy PDF bundle exceeds 600 KiB uncompressed');
  assert.ok(
    clearanceModel + clearanceDialog <= 16 * 1024,
    'Lazy clearance workflow exceeds 16 KiB',
  );
  assert.ok(
    exportWorkflow + fabrication <= 8 * 1024,
    'Lazy fabrication export workflow exceeds 8 KiB',
  );
  assert.ok(exports <= 32 * 1024, 'Lazy export module exceeds 32 KiB uncompressed');
  assert.ok(svgModel <= 24 * 1024, 'Lazy SVG model exceeds 24 KiB');
  assert.ok(kitBytes <= 24 * 1024, 'Arcade kit modules exceed 24 KiB');
  assert.ok(electronicsStudio <= 64 * 1024, 'Electronics Studio exceeds 64 KiB');
  assert.ok(autoWiring <= 48 * 1024, 'Auto Wiring exceeds 48 KiB');
  assert.ok(wiringStudio <= 64 * 1024, 'Lazy Wiring Studio exceeds 64 KiB');
  assert.ok(budgetStudio <= 80 * 1024, 'Lazy Budget Studio exceeds 80 KiB');
  assert.ok(artworkStudio <= 128 * 1024, 'Lazy Artwork Studio exceeds 128 KiB');
  assert.ok(imageAssets <= 16 * 1024, 'Lazy image assets exceed 16 KiB');
  assert.ok(imageDialog <= 16 * 1024, 'Lazy image dialog exceeds 16 KiB');
  assert.ok(resetDialog <= 8 * 1024, 'Lazy reset dialog exceeds 8 KiB');
  assert.ok(libraryWorkflow <= 32 * 1024, 'Lazy local project library exceeds 32 KiB');
  assert.ok(planBytes <= 30 * 1024, 'Lazy assembly plan and preview exceed 30 KiB');
  assert.ok(dockEditor <= 64 * 1024, 'Lazy dock editor and clearance report exceed 64 KiB');
  assert.ok(dockConfigs <= 24 * 1024, 'Lazy dock configuration model exceeds 24 KiB');
  assert.ok(dockSwap <= 24 * 1024, 'Lazy dock swap checks and dialog exceed 24 KiB');
  assert.ok(dockRestore <= 16 * 1024, 'Lazy dock configuration restore exceeds 16 KiB');
  assert.ok(
    dockChangeover <= 24 * 1024,
    'Lazy dock changeover guide and reconciliation exceed 24 KiB',
  );
  assert.ok(startupModel <= 136 * 1024, 'Default 3D view exceeds 136 KiB');
  assert.ok(raisedControls <= 10 * 1024, 'Control illustrations exceed 10 KiB');
  assert.ok(picking <= 4 * 1024, '3D selection exceeds 4 KiB');
  assert.ok(mount <= 56 * 1024, 'Mount editor exceeds 56 KiB');
  assert.ok(sharedSolids <= 6 * 1024, 'Shared assembly solids exceed 6 KiB');
  assert.ok(projectStudio <= 72 * 1024, 'Project Studio exceeds 72 KiB');
  assert.ok(trialEvidence <= 12 * 1024, 'Workshop evidence exceeds 12 KiB');
  assert.ok(boardBench <= 8 * 1024, 'Board worksheet exceeds 8 KiB');
  assert.ok(series <= 40 * 1024, 'Cabinet Legends II exceeds 40 KiB');
  assert.ok(woodworking <= 26 * 1024, 'Woodworking exceeds 26 KiB');
  assert.ok(construction <= 32 * 1024, 'Joinery and cuts exceed 32 KiB');
  assert.ok(controllerStudio <= 64 * 1024, 'Controller Studio exceeds 64 KiB');
  assert.ok(assemblyMotion <= 24 * 1024, 'Assembly motion exceeds 24 KiB');
  assert.ok(assemblyTrace <= 32 * 1024, 'Assembly wiring exceeds 32 KiB');
  assert.ok(assemblyStock <= 12 * 1024, 'Assembly stock and studio CSS exceed 12 KiB');
  assert.ok(assemblyTools <= 12 * 1024, 'Assembly tools exceeds 12 KiB');
  assert.ok(assemblyFasteners <= 12 * 1024, 'Assembly fasteners exceeds 12 KiB');
  assert.ok(assemblyLabels <= 14 * 1024, 'Assembly labels exceeds 14 KiB');
  assert.ok(assemblyInspect <= 18 * 1024, 'Assembly inspect exceeds 18 KiB');
  assert.ok(assemblyUsb <= 8 * 1024, 'Assembly USB view exceeds 8 KiB');
  assert.ok(exploded <= 32 * 1024, 'Assembly guide exceeds 32 KiB');
  assert.ok(cabinetControls <= 24 * 1024, 'Cabinet controls exceed 24 KiB');
  assert.ok(detail <= 10 * 1024, 'Caster and panel details exceed 10 KiB');
  assert.ok(toolingRecords <= 16 * 1024, 'Saved tooling records exceed 16 KiB');
  assert.ok(mixedStock <= 4 * 1024, 'Mixed stock exceeds 4 KiB');
  assert.ok(cabinetDetail <= 6 * 1024, 'Specialty hardware and cutaway guides exceed 6 KiB');
  assert.ok(displayStandView <= 12 * 1024, 'Open pedestal display stand views exceed 12 KiB');
  assert.ok(machining <= 48 * 1024, 'Hardware machining exceeds 48 KiB');
  assert.ok(deckMachiningModel <= 16 * 1024, 'Deck machining model exceeds 16 KiB');
  assert.ok(deckMachiningChecks <= 32 * 1024, 'Deck machining checks exceed 32 KiB');
  assert.ok(deckMachiningPlan <= 16 * 1024, 'Deck machining plan exceeds 16 KiB');
  assert.ok(deckMachiningDrawing <= 16 * 1024, 'Deck machining drawing exceeds 16 KiB');
  assert.ok(deckMachiningView <= 28 * 1024, 'Deck machining view exceeds 28 KiB');
  assert.ok(deckMachiningDxf <= 20 * 1024, 'Deck machining DXF exceeds 20 KiB');
  assert.ok(deckMachiningReport <= 12 * 1024, 'Deck machining report exceeds 12 KiB');
  assert.ok(qualification <= 32 * 1024, 'Build qualification exceeds 32 KiB');
  assert.ok(workshopPlanning <= 56 * 1024, 'Workshop planning exceeds 56 KiB');
  assert.ok(readiness <= 32 * 1024, 'First build readiness exceeds 32 KiB');
  assert.ok(firstBuild <= 64 * 1024, 'First build tools exceed 64 KiB');
  assert.ok(readyBytes <= 80 * 1024, 'Workshop Ready exceeds 80 KiB');
  assert.ok(sheetLayout <= 16 * 1024, 'Sheet layout exceeds 16 KiB');
  assert.ok(sampleCheck <= 16 * 1024, 'Sample comparison exceeds 16 KiB');
  assert.ok(displayStand <= 24 * 1024, 'Display stand editor exceeds 24 KiB');
  assert.ok(displayStandPlan <= 16 * 1024, 'Open pedestal display stand plan exceeds 16 KiB');
  assert.ok(equipment <= 56 * 1024, 'Cabinet equipment exceeds 56 KiB');
  assert.ok(displayStandChecks <= 24 * 1024, 'Open pedestal display stand checks exceed 24 KiB');
  assert.ok(review <= 56 * 1024, 'Cabinet review exceeds 56 KiB');
  assert.ok(surfaces <= 36 * 1024, 'Cabinet surfaces exceed 36 KiB');
  assert.ok(forms <= 96 * 1024, 'Forms and plans exceed 96 KiB');
  assert.ok(parts <= 96 * 1024, 'Cabinet parts and trim exceed 96 KiB');
  assert.ok(legendsBytes <= 56 * 1024, 'Cabinet Legends exceeds 56 KiB');
  assert.ok(geometryStudio <= 96 * 1024, 'Geometry Studio exceeds 96 KiB');
  assert.ok(cabinet <= 56 * 1024, 'Lazy cabinet editor exceeds 56 KiB');
  assert.ok(studioModel <= 24 * 1024, 'Studio 3D controls and styles exceed 24 KiB');
  assert.ok(
    serviceEditor + sharedScene <= 37 * 1024,
    'Lazy lid editor, motion report and 3D view exceed 37 KiB',
  );
  assert.ok(installationEditor <= 22 * 1024, 'Lazy installation editor exceeds 22 KiB');
  assert.ok(clampEditor <= 12 * 1024, 'Lazy mounting thickness editor exceeds 12 KiB');
  assert.ok(measuredEnclosure <= 64 * 1024, 'Lazy measured enclosure modules exceed 64 KiB');
  assert.ok(inspector <= 16 * 1024, 'Enclosure inspector and styles exceed 16 KiB');
  assert.ok(enclosureWorkflow <= 72 * 1024, 'Lazy enclosure workflow exceeds 72 KiB');
  assert.ok(downloadDialogs <= 2 * 1024, 'Lazy download dialog dispatch exceeds 2 KiB');
  assert.ok(dxfWorkflow <= 24 * 1024, 'Lazy CAD DXF workflow exceeds 24 KiB');
  assert.ok(printWorkflow <= 24 * 1024, 'Lazy actual-size print workflow exceeds 24 KiB');
  assert.ok(
    transformModel + transformDialog <= 16 * 1024,
    'Lazy transform workflow exceeds 16 KiB',
  );
  assert.ok(desktop <= 96 * 1024, 'Desktop workspace exceeds 96 KiB');
  assert.ok(viewport <= 12 * 1024, 'Viewport exceeds 12 KiB');
  assert.ok(selectionGroup <= 8 * 1024, 'Lazy selection grouping exceeds 8 KiB');
  assert.ok(editModel <= 4 * 1024, 'Lazy edit model exceeds 4 KiB');
  assert.ok(placement <= 8 * 1024, 'Component placement exceeds 8 KiB');
  assert.ok(consolePresets <= 16 * 1024, 'Lazy console presets exceed 16 KiB');
  assert.ok(consoleDialog <= 16 * 1024, 'Lazy console dialog exceeds 16 KiB');
  assert.ok(oscLayouts <= 12 * 1024, 'Lazy OpenStickCommunity layouts exceed 12 KiB');
  assert.ok(archiveImport <= 12 * 1024, 'Lazy archive import exceeds 12 KiB');
  assert.ok(archive <= 32 * 1024, 'Lazy archive module exceeds 32 KiB uncompressed');
  assert.ok(shortcutHelp <= 8 * 1024, 'Lazy shortcut help exceeds 8 KiB');
  assert.ok(
    groupDuplicate + groupCopyModel <= 16 * 1024,
    'Lazy group duplicate module exceeds 16 KiB uncompressed',
  );
  assert.ok(recessDialog <= 16 * 1024, 'Lazy recess dialog exceeds 16 KiB uncompressed');
  assert.ok(plateDialog <= 16 * 1024, 'Lazy plate dialog exceeds 16 KiB');
  assert.ok(layoutDialog <= 16 * 1024, 'Lazy layout dialog exceeds 16 KiB uncompressed');
  assert.ok(mountDialog <= 16 * 1024, 'Lazy mounting dialog exceeds 16 KiB');
  assert.ok(shareCodec <= 8 * 1024, 'Lazy share codec exceeds 8 KiB');
  assert.ok(shareDialog <= 16 * 1024, 'Lazy share dialog exceeds 16 KiB');
  assert.ok(hardwareDialog <= 16 * 1024, 'Lazy hardware dialog exceeds 16 KiB');
  assert.ok(panelPocketDialog <= 16 * 1024, 'Lazy panel pocket dialog exceeds 16 KiB');
  assert.ok(connection <= 24 * 1024, 'Lazy connection workflow exceeds 24 KiB');
  assert.ok(cornerGeometry <= 20 * 1024, 'Corner model and geometry exceed 20 KiB');
  assert.ok(cornerSolver <= 20 * 1024, 'Corner construction solver exceeds 20 KiB');
  assert.ok(cornerPlan <= 20 * 1024, 'Corner construction downstream plan exceeds 20 KiB');
  assert.ok(cornerEditorBytes <= 24 * 1024, 'Corner construction editor exceeds 24 KiB');
  assert.ok(artworkDevelopBytes <= 16 * 1024, 'Artwork surface development exceeds 16 KiB');
  assert.ok(
    artworkProofBytes <= 16 * 1024,
    'Artwork proof overlays and invalidation exceed 16 KiB',
  );
  assert.ok(artworkTilesBytes <= 16 * 1024, 'Artwork tile marks and reconciliation exceed 16 KiB');
  assert.ok(
    supplierCatalogBytes <= 48 * 1024,
    'Lazy supplier catalog schema and index exceed 48 KiB',
  );
  assert.ok(
    americanPartsBytes <= 72 * 1024,
    'Lazy American and control parts catalog exceeds 72 KiB',
  );
  assert.ok(brookEncodersBytes <= 56 * 1024, 'Lazy Brook encoder catalog exceeds 56 KiB');
  assert.ok(supplierOffersBytes <= 44 * 1024, 'Lazy curated supplier offers exceed 44 KiB');
  assert.ok(
    catalogBrowserBytes <= 56 * 1024,
    'Lazy hardware catalog browser and styles exceed 56 KiB',
  );
  assert.ok(
    fightstickReferencesBytes <= 24 * 1024,
    'Lazy editable fight-stick reference builders exceed 24 KiB',
  );
  assert.ok(
    encoderProfilesBytes <= 36 * 1024,
    'Lazy encoder profiles and pinout catalog exceed 36 KiB',
  );
  assert.ok(
    encoderPlacementBytes <= 24 * 1024,
    'Lazy encoder placement and clearance review exceed 24 KiB',
  );
  assert.ok(
    encoderBudgetBytes <= 16 * 1024,
    'Lazy encoder and harness budget reconciliation exceeds 16 KiB',
  );
  assert.ok(
    harnessMatcherBytes <= 32 * 1024,
    'Lazy harness and adapter compatibility engine exceeds 32 KiB',
  );
  assert.ok(
    harnessReconcileBytes <= 28 * 1024,
    'Lazy catalog harness reconciliation exceeds 28 KiB',
  );
  assert.ok(
    encoderTraceBytes <= 20 * 1024,
    'Lazy removable module wiring trace and swap verification exceed 20 KiB',
  );
  assert.ok(
    encoderStudioBytes <= 44 * 1024,
    'Lazy Encoder & Harness Studio modal and styles exceed 44 KiB',
  );
  assert.ok(
    procurementModelBytes <= 24 * 1024,
    'Lazy procurement quote, supplier and order model exceeds 24 KiB',
  );
  assert.ok(
    procurementDemandBytes <= 24 * 1024,
    'Lazy procurement remaining-pack demand engine exceeds 24 KiB',
  );
  assert.ok(
    procurementBasketsBytes <= 28 * 1024,
    'Lazy procurement consolidated vs split basket comparison exceeds 28 KiB',
  );
  assert.ok(
    procurementPreviewBytes <= 24 * 1024,
    'Lazy procurement substitution preview and apply engine exceeds 24 KiB',
  );
  assert.ok(
    procurementOutputBytes <= 24 * 1024,
    'Lazy procurement CSV and HTML export engine exceeds 24 KiB',
  );
  assert.ok(
    procurementViewBytes <= 40 * 1024,
    'Lazy Shopping & Procurement Studio view exceeds 40 KiB',
  );
  assert.ok(
    procurementCssBytes <= 8 * 1024,
    'Lazy Shopping & Procurement Studio stylesheet exceeds 8 KiB',
  );
}
