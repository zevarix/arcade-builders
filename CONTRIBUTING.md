# Contributing to Arcade Builders

Welcome! Arcade Builders is an independent, open-source tool for planning arcade hardware. You do not need to be a programmer to contribute. Tested designs, accurate measurements, documentation improvements, accessibility feedback, and thoughtful bug reports are all useful.

Read the [Code of Conduct](CODE_OF_CONDUCT.md) and [project scope](docs/PROJECT.md). The [handbook source](handbook/src/content/docs/index.md) is the canonical user documentation.

## Choose a contribution

- For questions, early ideas, or build showcases, start in [Discussions](https://github.com/zevarix/arcade-builders/discussions).
- For reproducible bugs, agreed features, documentation corrections, and measured hardware profiles, use [the issue forms](https://github.com/zevarix/arcade-builders/issues/new/choose).
- Look for [good first issues](https://github.com/zevarix/arcade-builders/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). If the list is empty, try reproducing a reported issue or checking one handbook example. Check for work in progress and agree on the scope in an issue before starting.
- Report possible security vulnerabilities [privately](SECURITY.md), not in a public issue.

A small, focused contribution with clear evidence is preferable to an unrelated rewrite.

## Local development

Install Node.js 26 LTS (26.15.0 or newer within major 26), Git, and npm. Use the pinned version in `.nvmrc`; on minimal Linux systems the official Node binary may also require the distribution's libatomic runtime library. Fork the repository or create a focused branch if you have write access. From a clean checkout:

```sh
npm ci
npm --prefix handbook ci
npm start
```

Open the localhost URL printed by the server. For handbook development use:

```sh
npm --prefix handbook run dev
```

The editor runs locally and does not need an account or a backend service. Keep generated files (`.build/`, `_site/`, and `handbook/dist/`) out of commits.

## Repository layout

Place new files in their dedicated directory instead of adding new `.mts`, `.css`, or test files to the repository root:

| Location | Contents and ownership |
| --- | --- |
| Root core `.mts` modules (8 retained exceptions) | `app.mts`, `model.mts`, `exports.mts`, `decal-model.mts`, `edit-model.mts`, `group-copy-model.mts`, `layout-model.mts`, and `svg-model.mts`. Retained at the root because `tsconfig.json` compiles `rootDir: "."` 1-to-1 into `.build/editor/<name>.mjs`, preserving public `/<name>.mjs` URLs, direct imports, coverage inputs, and asset budgets without dual-path shims. |
| [editor/](editor/) | Studio UI, views, dialogs, geometry planners, and lazy feature modules. |
| [hardware/](hardware/) | Source-reviewed hardware catalogs, planning clearances, and fabrication review modules. |
| [styles/](styles/) | Authored editor stylesheets, served and assembled at public `/<name>.css` paths. |
| [tests/unit/](tests/unit/) | Unit (`tests/unit/*.test.mts`) and fuzz (`tests/unit/*.fuzz.test.ts`) suites, auto-discovered by `scripts/run-tests.mts`. |
| [tests/browser/](tests/browser/) | Playwright browser suites (`tests/browser/browser.test.mts` and `tests/browser/*.browser.test.mts`), auto-discovered by `scripts/run-tests.mts`. |
| [tests/type-contract.test.mts](tests/type-contract.test.mts) | Compile-only TypeScript contract checks validated by `tsconfig.typecheck.json` and excluded from the runtime test runner. Shared test helpers live directly under [tests/](tests/). |
| [scripts/](scripts/) | Node TypeScript build, audit, dev server, assembly, and tooling tests (`scripts/*.test.mts`, auto-discovered under `tooling` and `unit`). |
| [handbook/](handbook/) | Starlight handbook source, original SVG diagrams, assets, and handbook-local tests. |
| [vendor/](vendor/) | Pinned local third-party runtime assets with upstream licenses and credits. |

Supporting directories hold [docs/](docs/) (architecture, audits, and policy docs), [brand/](brand/), [config/](config/), [dev/](dev/) (non-published studio component showcase), [examples/](examples/), [public/](public/) (published schemas and verification markers), and `.github/` (workflows and templates). Generated `.build/`, `_site/`, and `handbook/dist/` remain untracked.

Only **30 tracked files** remain at the repository root, verified by [scripts/repo-layout.test.mts](scripts/repo-layout.test.mts) and reconciled in [TypeScript architecture](docs/TYPESCRIPT.md#retained-root-files):

- **8 public core & entry-point `.mts` modules:** `app.mts`, `decal-model.mts`, `edit-model.mts`, `exports.mts`, `group-copy-model.mts`, `layout-model.mts`, `model.mts`, `svg-model.mts`.
- **2 static hosting files:** `index.html`, `.nojekyll`.
- **8 project/community docs & license:** `ACCESSIBILITY.md`, `AGENTS.md`, `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `LICENSE`, `README.md`, `SECURITY.md`, `SUPPORT.md`.
- **12 toolchain & package configuration files:** `.editorconfig`, `.gitattributes`, `.gitignore`, `.nvmrc`, `.prettierignore`, `.prettierrc.json`, `eslint.config.mjs`, `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.tools.json`, `tsconfig.typecheck.json`.

## Quality checks

Install the Playwright Chromium browser once and run the checks for your change:

```sh
npx playwright install chromium
npm run typecheck
npm run lint
npm run format:check
npm run test:all
```

On a fresh Linux machine, Playwright may also require its documented system dependencies. Do not weaken compiler checks or lint rules to get a patch through CI.

For handbook or deployment changes, also validate the assembled site at both bases. The environment assignments below use a POSIX-compatible shell; on Windows set the equivalent environment variables in your shell.

```sh
npm --prefix handbook run build
npm run test:handbook
HANDBOOK_SITE=https://arcade.builders HANDBOOK_BASE=/docs npm --prefix handbook run build
TEST_SITE_BASE='' npm run test:handbook
```

When changing the handbook source register or a hardware catalog, run the [offline citation checks](docs/QUALITY.md) with `npm test`. The scheduled network check rotates through only six links at a time.

Do not claim a test passed unless you ran it. Explain any checks not run and why. Consult [TypeScript architecture](docs/TYPESCRIPT.md) and [AGENTS.md](AGENTS.md) for the source layout and engineering rules.

## Editable presets

Every starter, example and preset must produce an editable project. Add it to the [preset inventory](docs/EDITABLE-PRESETS.md) and exercise it in the relevant test matrix. Keep catalog evidence separate from project measurements. Preserve unknowns, show overrides and recalculate affected checks and output.

Test a real edit after applying the preset, including removing or replacing an item and editing a former group member independently where applicable. Preview the effect of reapplying over that edit. Check cancellation, one-step undo and redo, reopening and editable export/import against the entire project. Exercise keyboard and pointer input and inspect a narrow layout. Include an unchanged sibling or original source in the assertions.

The [cross-project checks](docs/EDITABLE-PRESETS.md#cross-project-checks) distinguish station edits, accessory removal and kit quantities. Identify the cases your tests cover and leave any unverified workflow listed in the inventory.

## Hardware and build contributions

For a showcase, read [Share a design or build](https://arcade.builders/docs/start/share-your-build/). To contribute dimensions, open the [hardware form](https://github.com/zevarix/arcade-builders/issues/new?template=hardware.yml).

1. Identify the manufacturer, model, revision and fitted variant. For example, name the connector option when comparing two boards.
2. Give the units, viewing side, origin and measurement planes. For a panel opening, distinguish the through cut, underside recess and remaining stock. For a board, separate its outline, fitted components, plug insertion and cable bend.
3. List published values and observations separately. Link the source and revision. For a physical sample, give the method and instrument resolution. Flag conflicting values and leave unmeasured dimensions unknown.
4. Describe what was actually checked, the panel or mounting stack and any limits. Keep the [private trial record](https://arcade.builders/docs/build/assembly-plans/) with your build. Share only the authorized observations needed to reproduce the finding.

A usable example can still be unqualified for machining. Label uncertainties and verify actual hardware before cutting. Do not claim safety, durability, electrical compliance or manufacturer approval that you have not established.

## Rights and privacy

Only share code, drawings, designs, and images you have the right to contribute. Original project contributions are licensed under the repository's [MIT license](LICENSE) unless a compatible, explicitly documented exception has been agreed. Link to manufacturer documents instead of copying protected artwork or text. Preserve existing licenses and attribution.

Remove personal information, serial numbers, credentials, private file paths, and private project data from attachments. Share a minimal sanitized design or reproduction when helpful. No personal information or proprietary collection contents are needed to participate.

## Pull requests

Link the owning issue, describe the behavior change and provide exact validation evidence. Keep patches focused and make reviewable commits. Include screenshots when useful for a visual change. Mention impact on saved designs, keyboard/touch interaction, documentation, licenses, or physical measurements.

The maintainers use squash merges after review and successful checks. Passing CI does not by itself authorize integration, publishing or deployment. Be open to constructive review. Contributor attribution will be preserved.

### Studio dropdowns

Use a labeled single-select field for a new value choice. The studio supplies the same popup styling as the camera menu, including for fields created in dialogs. Keep the choices in the select and listen for its normal input or change events. Use optgroups for labeled sections. Multi-row lists and multiple selection keep their native behavior.

For a button that switches modes or runs commands, use the existing menu helpers in `editor/desktop-menu.mts`. Check new dropdowns with a keyboard and pointer, in light and dark themes, and at a narrow viewport.
