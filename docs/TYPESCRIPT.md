# TypeScript architecture

Owner decision: TypeScript is the primary first-party application language.

## Phase 1 — typed model and exports

- `model.mts`: the canonical version-one design types, runtime input validation,
  geometric editing, named groups, reference layouts, overlap warnings and SVG.
- `exports.mts`: PNG and PDF adapters with typed inputs and PDF-Lib interfaces.
  The PDF-Lib import is type-only; the existing local vendor bundle is unchanged.
- `app.mjs`: existing DOM and SVG interaction layer, pending incremental migration.
- `handbook/`: existing Astro Starlight documentation.

The core remains framework-independent. Use the same model for editing, exported
plans and machine-readable sample generation. The canonical document stores
dimensions in inches; the UI converts display units. TypeScript does not replace
runtime validation of JSON or physical verification of hardware dimensions.

## Build and compatibility

`npm ci` installs the pinned compiler. `npm run build:editor` runs strict tsc with
unchecked indexed access checks and emits ES2022 modules and declarations into
the ignored `.build/editor/` directory. `npm run typecheck` also checks compile-only
contract tests. Generated files are not source and are never committed.

The dev server maps the browser's existing /model.mjs and /exports.mjs requests
to compiled modules. The Pages assembler copies those modules to the same public
paths. Both test and deploy jobs compile from source. There is no new runtime
framework, server, CDN requirement or TypeScript transpiler in the browser.

Keep version-one JSON, existing localStorage keys, groups, measurements, undo,
exports and public paths compatible. Treat untrusted input as unknown and reject
invalid data at the model boundary. Do not weaken strictness with any or blanket
assertions.

## Next phases

1. Migrate the DOM interaction layer into typed selection, history, drag state,
   persistence, measurement input and layout-preview modules. Type DOM lookups and
   event boundaries, retaining the current UI and tests.
2. Migrate first-party discovery/build tooling where typing pays off; align the
   JSON schema with model validation. Keep vendor code and generated files separate.
3. Extend types for qualified manufacturer hardware profiles, mounting footprints,
   underside clearances and later cabinet geometry. Do not imply new hardware
   certification merely from a successful compile.

React or Rust/WebAssembly is not required by this decision. Choose additional
rendering libraries or native acceleration only against measured product needs.
