# TypeScript architecture

Owner decision: use TypeScript for all practical first-party code, not only the geometry engine.

## Application modules

- `model.mts`: controller design types for versions 1–11, runtime validation, geometry, groups and overlap warnings.
- `edit-model.mts`: pure on-demand artwork, mounting/pocket and selection-group edits; canonical validation stays in the core model.
- `group-copy-model.mts`: existing rigid group-copy and player-label logic, loaded only with the group-copy dialog.
- `layout-model.mts`: measured reference-layout catalog, slot generation and rigid application; loaded only when the Layout dialog opens.
- `svg-model.mts`: canonical SVG serialization, loaded by export/artwork workflows instead of initial editor startup.
- `exports.mts`: PNG and PDF generation. The PDF-Lib import is type-only; the existing local vendor bundle is unchanged.
- `app.mts`: application coordination, selection, inspector and input interactions.
- `editor/desktop.mts`, `desktop-menu.mts` and `desktop-inspector.mts`: shared editor layout, menu actions and responsive inspector.
- `editor/viewport.mts` and `rulers.mts`: view transforms and display-only scales.
- `editor/enclosure-model.mts` and `enclosure-storage.mts`: assembly snapshot validation, draft storage and recovery independent of the controller file.
- `editor/dom.mts`: runtime-checked DOM lookups, units, SVG creation and event boundaries.
- `editor/canvas.mts`: measured rendering, group outlines and removal affordance.
- `editor/layout-dialog.mts`: isolated draft preview and explicit commit.
- `editor/appearance.mts`, `storage.mts`, `history.mts`, `downloads.mts`: independent interface concerns.

The core remains framework-independent. The same model drives editing, plans and machine-readable examples. TypeScript does not replace runtime validation or physical qualification.

## Tooling and handbook

Node scripts, test suites, discovery generation and monetization configuration use native, erasable TypeScript in Node 26 LTS (26.15.0 or newer within major 26). The tools project checks these sources and the compiled model declarations without emitting a second runtime. Astro configuration and integration code use TypeScript; Astro templates remain Astro. JSON, CSS and HTML remain their native formats.

The only handwritten JavaScript is `eslint.config.mjs`, a small tool bootstrap. Retain the existing ESM ESLint bootstrap during runtime qualification; do not introduce a loader dependency or unrelated config migration. Vendored JS and compiler-generated browser modules remain JavaScript. First-party declaration sidecars describe the pinned vendor contracts without modifying vendor assets.

## Build and compatibility

Install both pinned lockfiles: `npm ci` and `npm --prefix handbook ci`. `npm run build:editor` emits ES2022 modules and declarations to ignored `.build/editor/`. `npm run typecheck` compiles the editor, generates Astro content declarations, then checks application, Node tools/tests and handbook configuration. Run it before linting a fresh checkout.

The dev server and Pages assembler preserve public `app.mjs`, `model.mjs`, `exports.mjs` and `editor/*.mjs` paths. Only approved runtime assets are published; TS source, declarations, test and build tooling are not. No new browser dependency, server, CDN or in-browser transpilation.

Keep JSON v1, localStorage keys, measurements, layouts, exports and public paths compatible. Treat untrusted input as unknown and validate before use.

## Quality gates

All owner-selected compiler flags remain enabled. The editor and Node tooling projects retain full declaration checking. The handbook uses Bundler resolution and skips dependency declaration checking because Astro/Starlight ship incompatible third-party declaration files under the exact optional-property and module-resolution settings. This exception is limited to that project; first-party TypeScript remains strict and type-aware linted, and Astro builds/tests validate templates and integration behavior.

Use the published [typescript-eslint shared configurations](https://typescript-eslint.io/users/configs/): recommendedTypeChecked and stylisticTypeChecked. ESLint recommended covers the remaining bootstrap. Prettier owns formatting with eslint-config-prettier and editorconfig. Tool versions are pinned. Do not silence lint errors or weaken strict flags.

Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:all`, and both handbook build/browser checks for deployment changes. Use `npm run lint:fix` and `npm run format` to fix source. Keep functions focused, useful types explicit, and comments meaningful.

Future features should extend the typed model for qualified hardware profiles, mounting footprints, underside clearance and cabinet geometry. React and Rust/WebAssembly are not required; choose additional dependencies only against measured product needs.

The source-reviewed hardware catalog is a separate strict TypeScript module in hardware/catalog.mts. It is consumed by Node tooling to produce a generated handbook table and public JSON, not by the current editor runtime. Update the evidence-bearing records, regenerate with npm run hardware:reference, and run the hardware tests and both assembled site checks. Do not confuse the catalog millimeters with canonical design inches or fill unknown dimensions with estimates.
