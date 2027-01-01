# TypeScript architecture

Owner decision: use TypeScript for all practical first-party code, not only the geometry engine.

## Application modules

Eight public core and entry-point TypeScript modules stay at the repository root as documented exceptions. `tsconfig.json` compiles them 1-to-1 from `rootDir: "."` into `.build/editor/<name>.mjs`, and the dev server and site assembler publish them directly at `/<name>.mjs` without dual-path shims or browser URL changes:

- `model.mts`: controller design types for versions 1–12, runtime validation, geometry, groups and overlap warnings.
- `decal-model.mts`: panel decal normalization, safe character/emoji validation and decal SVG rendering helpers shared by the model, canvas, SVG serializer and exports.
- `edit-model.mts`: pure on-demand artwork, mounting/pocket and selection-group edits; canonical validation stays in the core model.
- `group-copy-model.mts`: existing rigid group-copy and player-label logic, loaded only with the group-copy dialog.
- `layout-model.mts`: measured reference-layout catalog, slot generation and rigid application; loaded only when the Layout dialog opens.
- `svg-model.mts`: canonical SVG serialization, loaded by export/artwork workflows instead of initial editor startup.
- `exports.mts`: PNG and PDF generation. The PDF-Lib import is type-only; the existing local vendor bundle is unchanged.
- `app.mts`: application coordination, selection, inspector and input interactions.

All feature, workspace, dialog, view and UI modules live under `editor/`:

- `editor/desktop.mts`, `editor/desktop-menu.mts` and `editor/desktop-inspector.mts`: shared editor layout, menu actions and responsive inspector.
- `editor/viewport.mts` and `editor/rulers.mts`: view transforms and display-only scales.
- `editor/enclosure-model.mts` and `editor/enclosure-storage.mts`: assembly snapshot validation, draft storage and recovery independent of the controller file.
- `editor/dom.mts`: runtime-checked DOM lookups, units, SVG creation and event boundaries.
- `editor/canvas.mts`: measured rendering, group outlines and removal affordance.
- `editor/layout-dialog.mts`: isolated draft preview and explicit commit.
- `editor/appearance.mts`, `editor/storage.mts`, `editor/history.mts` and `editor/downloads.mts`: independent interface concerns.

The core remains framework-independent. The same model drives editing, plans and machine-readable examples. TypeScript does not replace runtime validation or physical qualification.

## Repository layout

- **Root public core & entry-point modules (8 retained `.mts` files):** listed above. New application modules belong under `editor/` or `hardware/`, not at the repository root.
- `editor/`: studio UI, views, dialogs, geometry planners and lazy feature modules.
- `hardware/`: source-reviewed hardware catalogs, planning clearances and fabrication review modules.
- `styles/`: authored editor stylesheets (44 CSS files), served and assembled at public `/<name>.css` paths while keeping the repository root free of `.css` files.
- `tests/unit/`: unit (`tests/unit/*.test.mts`) and fuzz (`tests/unit/*.fuzz.test.ts`) suites, auto-discovered by `scripts/run-tests.mts`.
- `tests/browser/`: Playwright browser suites (`tests/browser/browser.test.mts` and `tests/browser/*.browser.test.mts`), auto-discovered by `scripts/run-tests.mts`.
- `tests/type-contract.test.mts`: compile-only TypeScript contract checks validated by `tsconfig.typecheck.json` and excluded from the runtime test runner. Shared test helpers live directly under `tests/`.
- `scripts/`: Node TypeScript build, audit, dev server, assembly and tooling tests (`scripts/*.test.mts`, auto-discovered under `tooling` and `unit`).
- `handbook/`: Starlight handbook source, original SVG diagrams, assets and handbook-local tests (`handbook/integrations/selector-compat.test.mts`).
- `vendor/`: pinned local third-party runtime assets with upstream licenses and credits.

Generated `.build/`, `_site/` and `handbook/dist/` directories stay untracked and must never be committed.

## Retained root files

Every tracked file at the repository root (30 total) belongs to one of four explicit categories enforced by `scripts/repo-layout.test.mts`:

| Category | Count | Files |
| --- | ---: | --- |
| Public core & entry-point `.mts` modules | 8 | `app.mts`, `decal-model.mts`, `edit-model.mts`, `exports.mts`, `group-copy-model.mts`, `layout-model.mts`, `model.mts`, `svg-model.mts` |
| Static hosting files | 2 | `.nojekyll`, `index.html` |
| Project/community docs & license | 8 | `ACCESSIBILITY.md`, `AGENTS.md`, `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `LICENSE`, `README.md`, `SECURITY.md`, `SUPPORT.md` |
| Toolchain & package configuration | 12 | `.editorconfig`, `.gitattributes`, `.gitignore`, `.nvmrc`, `.prettierignore`, `.prettierrc.json`, `eslint.config.mjs`, `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.tools.json`, `tsconfig.typecheck.json` |

No authored stylesheets or test files remain at the repository root.

## Tooling and handbook

Node scripts, test suites, discovery generation and monetization configuration use native, erasable TypeScript in Node 26 LTS (26.15.0 or newer within major 26). The tools project checks these sources and the compiled model declarations without emitting a second runtime. Astro configuration and integration code use TypeScript; Astro templates remain Astro. JSON, CSS and HTML remain their native formats.

The only handwritten JavaScript is `eslint.config.mjs`, a small tool bootstrap. Retain the existing ESM ESLint bootstrap during runtime qualification; do not introduce a loader dependency or unrelated config migration. Vendored JS and compiler-generated browser modules remain JavaScript. First-party declaration sidecars describe the pinned vendor contracts without modifying vendor assets.

## Build and compatibility

Install both pinned lockfiles: `npm ci` and `npm --prefix handbook ci`. `npm run build:editor` emits ES2022 modules and declarations to ignored `.build/editor/`. `npm run typecheck` compiles the editor, generates Astro content declarations, then checks application, Node tools/tests and handbook configuration. Run it before linting a fresh checkout.

The dev server (`scripts/serve.mts`) and Pages assembler (`scripts/assemble-site.mts`) preserve public `/app.mjs`, `/decal-model.mjs`, `/edit-model.mjs`, `/exports.mjs`, `/group-copy-model.mjs`, `/layout-model.mjs`, `/model.mjs`, `/svg-model.mjs`, `/editor/*.mjs`, `/hardware/*.mjs` and `/<name>.css` (sourced from `styles/`) paths. Only approved runtime assets are published; TS source, declarations, `styles/` source paths, `dev/`, test and build tooling are not. No new browser dependency, server, CDN or in-browser transpilation.

Keep JSON v1, localStorage keys, measurements, layouts, exports and public paths compatible. Treat untrusted input as unknown and validate before use.

## Quality gates

All owner-selected compiler flags remain enabled. The editor and Node tooling projects retain full declaration checking. The handbook uses Bundler resolution and skips dependency declaration checking because Astro/Starlight ship incompatible third-party declaration files under the exact optional-property and module-resolution settings. This exception is limited to that project; first-party TypeScript remains strict and type-aware linted, and Astro builds/tests validate templates and integration behavior.

Use the published [typescript-eslint shared configurations](https://typescript-eslint.io/users/configs/): recommendedTypeChecked and stylisticTypeChecked. ESLint recommended covers the remaining bootstrap. Prettier owns formatting with eslint-config-prettier and editorconfig. Tool versions are pinned. Do not silence lint errors or weaken strict flags.

Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:all`, and both handbook build/browser checks for deployment changes. Use `npm run lint:fix` and `npm run format` to fix source. Keep functions focused, useful types explicit, and comments meaningful.

Future features should extend the typed model for qualified hardware profiles, mounting footprints, underside clearance and cabinet geometry. React and Rust/WebAssembly are not required; choose additional dependencies only against measured product needs.

The source-reviewed hardware catalog lives in `hardware/catalog.mts` alongside the other strict TypeScript modules in `hardware/`. Node tooling imports it to generate the handbook reference table and public JSON (`npm run hardware:reference`), and the editor compiler emits the browser-consumed `hardware/*.mjs` modules into `.build/editor/hardware/`. Update the evidence-bearing records, regenerate with `npm run hardware:reference`, and run the hardware tests and both assembled site checks. Do not confuse the catalog millimeters with canonical design inches or fill unknown dimensions with estimates.
