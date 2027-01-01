# Automated product quality

[First Build Readiness](FIRST-BUILD-READINESS.md) covers the Workshop regression audit and the desktop and phone walkthroughs for every preset, including both detachable sticks.

## Baseline and gates

The Build Room dialogs for modular copies, cabinet references and trial records share a 48 KiB staged cap including the reference stylesheet. The budget and measured assembly paths also count any shared modules they load. Exercise print bleed separately from drilling geometry, project draft eviction and stale saves, and independent browser access to each dialog.

Validate retains the required `test` check and runs Chromium on every PR with strict TypeScript, lint and formatting, model/export tests and both Pages base paths. Cross-browser quality adds Firefox and WebKit on GitHub-hosted runners. Both exercise the editor and handbook suites, including narrow viewports and touch emulation. Firefox does not support the Playwright isMobile setting. Physical-device Safari testing remains separate.

The [WebKit job](../.github/workflows/quality-matrix.yml) uses the [official Playwright image](https://playwright.dev/docs/docker) pinned by digest. It supplies the browser and Ubuntu libraries so WebKit can skip downloading system packages from a mirror. Firefox and Chromium run directly on the host. All jobs select Node from `.nvmrc` and install the locked npm dependencies. When upgrading Playwright, check the matching Microsoft Container Registry release, verify its manifest digest and update the tag and digest together. Run both engines and both handbook paths.

The initial Chromium model/export unit coverage baseline is 97.14% lines, 86.57% branches and 98.73% functions. The coverage regression limits are 95%, 84% and 95% respectively. The remaining uncovered PNG rendering paths are exercised in browser tests; Node coverage is not whole-application browser coverage. Review missed paths before tightening limits.

Axe checks the editor and handbook in both modes, including selected dialogs and mobile workflows. Automated violations fail the check. Review incomplete rules manually, especially color contrast on dynamic SVG. The [editor suite](../tests/browser/browser.test.mts) counts 128 palette choices. It does not check contrast for every palette. A passing scan cannot establish WCAG conformance.

Measure actual static assets rather than enforce unstable shared-runner timing: the core editor has a 600 KiB uncompressed budget, the workspace has 96 KiB, the viewport has 12 KiB and the lazy PDF library has a separate 600 KiB limit. Both assembled site-base tests enforce these budgets. The measured layout engine loads only on explicit Layout use; the lazy dialog remains bounded at 16 KiB and the combined dialog/engine at 24 KiB, with both included in separate byte accounting. Node coverage retains the extracted engine and the lazy SVG serializer. The lazy console preset generator is also covered by model tests across all three platforms, both player counts and every supported eight-button arrangement; its module and dialog each have a 16 KiB cap. Local image decode/store, image dialog and stored ZIP reader have independently measured lazy budgets; no image workflow code or image payload is downloaded at startup. Adjust only after reviewing the measured baseline and the value of a change. Failure screenshots from isolated test contexts are retained for five days in Actions; no user projects or real personal data.

The retainer model counts against the 16 KiB recess dialog budget. The two deck measurement modules count against the 16 KiB hardware dialog budget. The on-demand CAD inspection tools have a separate 16 KiB limit. Compare the printed and saved record with an asymmetric import and test a mismatched file before changing its record format.

## Gallery and studio acceptance

Run `npm run test:ux` for the 51 desktop and 51 touch Gallery handoffs. The [UX Review III register](UX-REVIEW-III.md) covers the findings, evidence, browser commands and production build check.

## Property-based testing

The real fuzz suite is `tests/unit/model.fuzz.test.ts` (native ESM under the root package); the current OpenSSF detector recognizes .ts but not .mts. All compiler, lint and CI checks apply to it. The pinned fast-check development dependency exercises the real model and export
code with generated valid designs, arbitrary JSON, malformed nested values,
group translations and membership changes, layout geometry, and Unicode/XML
edge cases. It runs seven properties at 300 successful generated cases each, plus
a direct regression test, in the required Validate unit-test command and in
release-candidate preparation. The default seed is 531216; run
`FUZZ_SEED=12345 npm run test:fuzz` for a reproducible alternate seed. A failure
includes its seed, shrink path and counterexample; keep the smallest useful
regression. The generated cases are test data, not manufacturer-qualified
hardware measurements.

The initial fuzz run exposed an XML export defect: JSON labels can contain code
points forbidden in XML 1.0. The exporter replaces those code points with the
Unicode replacement character without modifying the design or JSON. Valid
supplementary Unicode characters and escaped markup remain intact.

## Handbook appearance

The two-state selector uses the exact upstream Zevarix Themes shared CSS.
Both assembled site-base checks exercise fresh system Light/Dark defaults,
legacy Auto, explicit preference persistence across navigation/reload, keyboard
activation, the sliding indicator, reduced motion, stable midnight navigation,
and mobile synchronization/overflow. The main reading surfaces and accent
colors must match Arcade Midnight in each mode. Axe checks also cover the
hardware reference and mobile guide; incomplete color-contrast rules remain
subject to manual review.

## Public site health

The public-site workflow runs after a successful main Validate workflow, daily, and on manual dispatch. It reads trusted main only, not artifacts of another workflow. It checks the actual public sitemap, robots, llms.txt, design example, canonical routes, rendered editor and handbook search. Secure runs additionally verify a locally saved group in a fresh isolated browser and HTTP/www redirects.

The [certificate cutover](https://github.com/zevarix/arcade-builders/issues/3) is complete. HTTPS is required and a certificate error fails the smoke check. The workflow only allows the limited read-only HTTP fallback for a recognized certificate error while that issue is open. It never bypasses certificate verification or sends designs over HTTP.

The offline site-health test in `npm test` checks the URLs in the [source register](../handbook/src/content/docs/reference/sources.md) and both hardware catalogs. A new host fails the test until it has been reviewed. Check the destination against the publisher, then list its exact hostname in `sourceHosts` in [site-health.mts](../scripts/site-health.mts). For a shared archive, approve only the reviewed item URL in `approvedSource` and test that other items are excluded. Run `node --test tests/unit/site-health.test.mts` after compiling the editor.

The daily or manual `npm run check:sources` task sends requests to a rotating batch of six registered URLs. Only HTTPS requests are used, with limited redirects to the register's approved hosts, bounded timeouts, pacing and confirmation of hard 404/410 responses. Timeout/rate-limit/403 responses are inconclusive; confirmed missing sources fail the check for maintainer review. This is not a license, accuracy or manufacturer-availability audit.

See the corresponding Actions run summaries for actual results. A green build without a successful deployment smoke is not proof of a working website.

The fabrication review and export execution modules load only with export/artwork serialization. The two new modules are bounded together at 8 KiB; their bytes are measured separately from the unchanged 600 KiB initial cap. Model-specific dimension comparison retains its existing display-rounding boundary. Review notices are not manufacturing tolerances or qualification.

The fabrication review and export execution modules load only with export/artwork serialization. The two new modules are bounded together at 8 KiB; their bytes are measured separately from the unchanged 600 KiB initial cap. Model-specific dimension comparison retains its existing display-rounding boundary. Review notices are not manufacturing tolerances or qualification.

The planning-clearance model and dialog are lazy workflow assets with a combined 16 KiB cap. The core editor budget remains 600 KiB. Model coverage includes the clearance calculations and their explicit unknowns; saved settings and exported metadata must not modify cutting contours.

The group-copy model is included in the existing 16 KiB lazy group-copy workflow budget and model coverage; browser requests verify that it is absent on initial load. The shortcut-reference dialog is lazy, capped at 8 KiB. Key dispatch remains synchronous and counted in the initial budget; it respects native editor focus, modal drafts and browser modifier shortcuts.

Temporary selection is editor-only. Rigid movement shares the existing measured group translation and rejects partial group selection; explicit membership transfer retains group-owned pockets. The compact DOM registry retains constructor validation for each typed ID. Edit-only setters remain covered in the lazy edit model (4 KiB cap); group selection dialog is capped at 8 KiB.

The viewport controller loads with the workspace (12 KiB cap), keeps the fitted SVG aspect ratio, and only changes the editor view box and overlays. Browser tests exercise 4K and narrow-screen controls, clipped-edge drag coordinates, measured zoomed movement and byte-identical exported geometry. View state is not a design edit or an export input.

The lazy transform model and dialog share a 16 KiB budget; model coverage includes both axes, exact quarter-turn/reflection geometry, pocket ownership, and conflict rejection. Browser acceptance covers preview, cancel, apply, undo/redo, mobile access and measured SVG parity. Shared component feature setters preserve original version gates and normalization to recover initial headroom.

Actual-size print planning and PDF geometry are covered by unit tests (page dimensions, tile coverage, physical scale, calibration, through/blind separation and artwork raster bounds). The lazy print workflow has a 24 KiB cap; no PDF library is loaded merely to open its preview. Browser and both assembled-site tests cover the local download workflow. Physical printer qualification is separate.

The CNC and laser preparation guide participates in assembled-site canonical metadata, navigation, Pagefind search, internal links and mobile accessibility checks on both deployment bases. No fabricated physical acceptance evidence or machine-specific operating parameters are introduced.

The local project library is a lazy workflow capped at 32 KiB; initial and existing export caps remain unchanged. Real browser tests cover immutable revisions, reload recovery, competing tabs, failed IndexedDB and draft writes, confirmed deletion, and image-backed ZIP export/import into a separate profile. Its storage transaction is separate from the active draft: the outgoing draft is retained before an attempted switch, and successful writes are read back. Physical browser eviction and crash durability are not qualified.

Studio help navigation is exercised from both desktop and narrow assembled editors, with working draft preservation, Pagefind results, canonical release-link readback and a mobile accessibility scan. These checks are not screen-reader qualification.

The internal DXF writer is covered by strict TypeScript tests, coverage and an independent parser/analytic geometry test against generated public fixtures. A focused read-only CAD qualification workflow adds OpenCascade face construction through CadQuery and independent LibreCAD import/vector checks without adding browser dependencies. The site asset allowlist exposes the module only with the qualified lazy preview/download workflow. Both deployment bases, real ZIP readback, per-depth contour previews, explicit review, conflicts and file-count refusal are covered by browser tests. See DXF-QUALIFICATION.md.

The controller drag and connected-pocket acceptance tests attach a bounded event trace to their test pages. On failure, inspect the layout JSON beside the screenshot in `test-results/` or the configured artifact directory. Compare pointer target and capture, layout transforms, saved position and resize observations before drawing a conclusion. A trace from the first observer error can predate the final page reload. Passing tests do not write this file.

Panel sections and the cabinet reference worksheet each have a separate 16 KiB limit for their lazy modules. Section regressions cover rotated slots, tangent lines, rounded corners and overlapping through and underside operations in both units. The browser test checks narrow layouts, offline report download and unchanged saved geometry. Compare a prior private trial only against the same plan. Keep edited results and operator information separate from the previous record.
