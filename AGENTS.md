# Arcade Builders

This is an independent public project, not part of Retro Distro. GitHub issues and milestones are the durable work queue; keep scope, acceptance evidence and unfinished work recoverable there.

## Product and engineering

- Keep controller, upright shell and mount planning in the same studio. Follow docs/CABINET-DESIGN.md for the remaining cabinet phases.
- Ship updates in the main workflow. Replace superseded UI and code as part of the change. Keep one editor and one current save path. Avoid opt-in replacements, parallel modes or speculative compatibility layers. Handle existing published data at the read boundary when needed.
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
- Introduce or update original, accessible SVG schematics alongside new physical geometry concepts. Keep measurements and evidence boundaries consistent with the implementation; distinguish conceptual figures from qualified fabrication drawings. Verify legibility in both reading modes and narrow layouts. Give each figure concise alt text and put all essential instructions, measurements and worked calculations in visible, reflowable page text. Check that the guide still works with images hidden.
- Attribute research and prefer current model-specific documentation to historic advice. Do not copy third-party artwork or prose.
- Run the handbook build and browser link/search tests for both deployment bases when changing the handbook or deployment. See handbook/README.md.

## Public discovery and funding

- Generate sitemap, canonical metadata, robots.txt, llms.txt and design examples from the deployed site and authoritative model. Keep public schema guidance accurate and run both handbook deployment tests.
- Keep the editor and its exports free of advertising and third-party tracking. A static, clearly labeled sponsor placement after building guides is the only currently supported advertisement. Do not inject AdSense scripts into the shared origin; follow the privacy and activation gates in docs/MONETIZATION.md. Never publish placeholder publisher IDs or synthetic endorsements.

## TypeScript direction

- TypeScript is required for first-party application, test, tooling and configuration code wherever supported without extra loaders or experimental tooling. Extend the strict typed core in model.mts and exports.mts and the focused editor/ modules. Do not edit or commit generated .build/editor modules. Preserve the existing browser module paths, JSON v1 and storage keys.
- Treat imported JSON as unknown and use runtime validation before constructing typed models. Strict typing, including unchecked-index checks, must remain enabled. Avoid any, unsafe assertions and suppression directives in production code.
- Run npm run typecheck and compile the core from source for tests and deployment. Do not reintroduce handwritten JavaScript modules; eslint.config.mjs is the only current bootstrap exception. No framework rewrite or native/Wasm dependency without a separate justified decision.

## Code quality

- Preserve all strict compiler options in tsconfig.json, including exact optional properties, checked indexed access, explicit index signatures, unused declarations and control-flow checks. Do not weaken them to work around compilation errors.
- Use the published ESLint recommended rules for JavaScript and typescript-eslint recommendedTypeChecked + stylisticTypeChecked for all first-party TypeScript. Handbook configuration uses a dedicated strict Bundler-resolution project with skipLibCheck only for incompatible upstream dependency declarations; application and Node tooling projects retain full library checks. Keep Astro template source formatted and build validated.
- Use Prettier and .editorconfig for consistent readable source. Run npm run lint, npm run format:check, npm run typecheck and the relevant tests before integration. Never hand-edit generated modules or format vendored assets. Keep functions focused, names meaningful and comments useful; do not silence failing lint rules to pass CI.

## Community and automated maintenance

- Follow CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, and docs/MAINTENANCE.md. Treat public issues and discussions as public; never expose private data or unresolved exploit details.
- Keep GitHub-native automation scoped, deterministic and reviewable. Pin workflow actions to verified upstream SHAs; retain least-privilege permissions and no execution of untrusted code with a privileged token. Automation does not authorize merge, release, or deployment.
- Maintain root and handbook lockfiles, audit vendored runtime copies separately, and keep community documentation and templates accurate. No stale-issue auto-closure or duplicate canonical roadmaps.
