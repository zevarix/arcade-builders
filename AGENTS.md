# Arcade Builders

This is an independent public project, not part of Retro Distro. GitHub issues and milestones are the durable work queue; keep scope, acceptance evidence and unfinished work recoverable there.

## Product and engineering

- Controller planning first; cabinet planning is not implemented yet.
- Keep SVG and editable physical dimensions canonical. Geometry is stored in inches independently of screen size or display units.
- Use the pinned Zevarix Themes tokens and starter conventions for interface appearance. Keep physical design colors separate. Retain upstream license, credits and revision on updates.
- Keep the app static and local-first. No accounts, server dependencies, telemetry or private data by default. Browser-local saves are not cloud backups; preserve portable JSON.
- Do not label generic geometry a qualified hardware drilling template. Warn about visible geometry conflicts and disclose what is not checked.
- Validate imported data; avoid untrusted HTML or SVG injection.
- Use focused branches, exact-head tests and review, and clear PR acceptance evidence. Preserve unrelated work. No unrelated deployment, paid services, credentials or destructive operations without authorization.

## Validation

Run npm test and npm run test:browser. Browser tests use Playwright; the runtime has no external network dependencies; PDF-Lib is a pinned local vendor asset. Verify user-visible workflows and mobile layout. Do not claim validation that was not run.

## Handbook

- Update relevant Starlight pages when user-facing behavior changes.
- Attribute research and prefer current model-specific documentation to historic advice. Do not copy third-party artwork or prose.
- Run the handbook build and browser link/search tests for both deployment bases when changing the handbook or deployment. See handbook/README.md.

## Public discovery and funding

- Generate sitemap, canonical metadata, robots.txt, llms.txt and design examples from the deployed site and authoritative model. Keep public schema guidance accurate and run both handbook deployment tests.
- Keep the editor and its exports free of advertising and third-party tracking. A static, clearly labeled sponsor placement after building guides is the only currently supported advertisement. Do not inject AdSense scripts into the shared origin; follow the privacy and activation gates in docs/MONETIZATION.md. Never publish placeholder publisher IDs or synthetic endorsements.

## TypeScript direction

- TypeScript is the primary first-party application language. Extend the strict typed core in model.mts and exports.mts. Do not edit or commit generated .build/editor modules. Preserve the existing browser module paths, JSON v1 and storage keys.
- Treat imported JSON as unknown and use runtime validation before constructing typed models. Strict typing, including unchecked-index checks, must remain enabled. Avoid any, unsafe assertions and suppression directives in production code.
- Run npm run typecheck and compile the core from source for tests and deployment. Continue the UI and tooling migration incrementally under their owning issues; no framework rewrite or native/Wasm dependency without a separate justified decision.

## Code quality

- Preserve all strict compiler options in tsconfig.json, including exact optional properties, checked indexed access, explicit index signatures, unused declarations and control-flow checks. Do not weaken them to work around compilation errors.
- Use the published ESLint recommended rules for JavaScript and typescript-eslint recommendedTypeChecked + stylisticTypeChecked for the typed core. Starlight config uses the non-type-aware TypeScript presets and the Astro build; keep the framework source formatted as well.
- Use Prettier and .editorconfig for consistent readable source. Run npm run lint, npm run format:check, npm run typecheck and the relevant tests before integration. Never hand-edit generated modules or format vendored assets. Keep functions focused, names meaningful and comments useful; do not silence failing lint rules to pass CI.
