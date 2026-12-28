# Repository maintenance and security

This policy complements [AGENTS.md](../AGENTS.md), [SECURITY.md](../SECURITY.md), and the canonical issue queue. The free GitHub features described here are intended for this public repository only.

## Dependency maintenance

Dependabot checks the root npm project, the handbook npm project, and GitHub Actions weekly. Compatible patch/minor updates are grouped per npm project, with separate major updates. Keep exact pins and lockfiles, review upstream changes and tests, and stage incompatible changes deliberately. Security-update pull requests are reviewed when available; they do not wait for the ordinary weekly routine. No automatic merging.

PR dependency review blocks newly introduced high or critical vulnerabilities. Review lower severities as well; this is a regression gate, not proof that the existing dependency graph is clean. Review package licenses and new dependencies in each PR, including build-only dependencies. The project does not impose an unreviewed blanket license allowlist or vulnerability exception list. Do not use force upgrades/downgrades, blanket ignores, or dismissals to silence advisories.

### Recheck upstream compatibility

Run `npm run check:upstream` on demand with network access. The command reads the latest stable npm manifests for the TypeScript lint stack and the handbook selector stack. It shows which declared ranges admit each candidate. It neither installs packages nor changes lockfiles. The registry check is separate from the deterministic locked parser reminder in CI.

Treat missing metadata or a changed dependency layout as a reason to inspect the actual resolution. For #116, test the candidate compiler separately from the lint stack, then require normal peer resolution before adoption. For #117, try removing both overrides in a disposable checkout. Compare the installed SVGO tree with the reviewed version floors and run the selector compatibility suite, both handbook paths and a fresh audit. A successful metadata check alone cannot establish compatibility.

### Coordinated major toolchain upgrades

Keep Node declaration types aligned with the tested Node 26 LTS runtime. The root `.nvmrc` pins the exact version used by all Node-based CI jobs, and both package manifests require the qualified major. Review runtime and declaration majors together; Dependabot may propose new major updates, but qualification is required before integration. TypeScript 7 requires a compatible typescript-eslint peer range and a dedicated toolchain qualification (#116). Do not bypass peer resolution or strict checks.

The root Dependabot configuration temporarily ignores TypeScript major version updates. Security updates remain enabled. After each clean install in Validate, `node scripts/typescript-reminder.mts` checks the locked parser peer range. When it admits TypeScript 7, the workflow adds a warning and a summary linking to [#116](https://github.com/zevarix/arcade-builders/issues/116). Check all peer ranges and qualify the compiler before removing the ignore rule and reminder together. Parser support alone does not establish toolchain compatibility.

### Temporary handbook parser compatibility override

SVGO 4.1.0 declares older major versions of both selector dependencies. Only its two edges are overridden. Keep `css-what` 8.1.0 for [#17](https://github.com/zevarix/arcade-builders/issues/17) and use [css-select 7.0.0](https://github.com/fb55/css-select/releases/tag/v7.0.0) with its matching DOM adapter. The old selector required domutils 3.x. The lockfile now resolves domutils 4.1.2 through the selector's supported range. See the [upstream fixes](https://github.com/fb55/domutils/releases/tag/v4.1.0).

Use the pinned Node release, clean installs and `npm --prefix handbook audit`. Check installed resolution against the lockfile, selector matching in ESM and CommonJS, and actual SVG optimization with `node --test handbook/integrations/selector-compat.test.mts`. Run strict checks and both assembled handbook builds. [#117](https://github.com/zevarix/arcade-builders/issues/117) tracks removing the overrides when SVGO supports those ranges. Requalify the graph on removal.

### Vendored runtime assets

The pinned browser distribution of PDF-Lib (1.17.1), its dependency license notices, and Zevarix Themes snapshot at revision 1c7fe4cf9776ffea99757fffeff287920d422e9c are published separately from npm-installed build tools. Dependabot cannot be assumed to update those copies. On a relevant update, compare upstream evidence, verify license/credit files, regenerate in isolation, and test the exact browser artifact. Review vendor versions alongside ordinary dependency maintenance.

## GitHub automation

GitHub-managed CodeQL default setup analyzes supported source languages and workflows, without a redundant hand-authored CodeQL workflow. Secret scanning and push protection stay enabled. Private vulnerability reports are handled confidentially.

The Validate workflow runs strict TypeScript, lint, formatting, tests and both handbook deployment configurations. PR dependency review is read-only. The first-party path labeler in `scripts/pr-labeler.mts` owns the six existing area/category rules. It runs every six hours or on maintainer dispatch from main only, using GitHub API metadata for up to 50 open main-target PRs. Every run starts with a read-only job; manual dispatch defaults to dry run unless the maintainer explicitly selects apply. Scheduled and explicitly authorized manual application revalidate metadata in a separate narrowly scoped write job. It never checks out PR code, reads PR artifacts, installs packages in either labeling job, or uses contributor-controlled shell input. The pinned runtime is the qualified `.nvmrc` version; package-manager caching is disabled. Dependabot also sets its own labels directly. This avoids the public-repository pull_request_target restriction without weakening it. Issue forms supply labels directly. Label automation adds categories but does not close, merge, approve, or publish anything.

The labeler matches current changed-file paths (rename destinations, not previous names), including removed paths and dotfiles. It verifies repository identity, existing configured labels, exact PR/base/head identity and a complete changed-file count before planning. Pagination, request count and HTTP timeouts are bounded; missing, duplicate, stale or over-limit metadata fails the run. Application is additive only, never label replacement or creation, and rechecks configured labels and PR identity immediately before the POST and reads results back. GitHub does not offer an atomic head-conditioned label POST: concurrent changes in the final request window remain possible, and an uncertain or mismatched readback fails without automatic retry or removal. Earlier successful writes are not rolled back. A local read-only qualification can use `node scripts/pr-labeler.mts` without credentials against this public repository; do not simulate the trusted-workflow environment to apply labels locally. See #197.

Actions references are pinned to verified upstream commit SHAs with readable version annotations. Dependabot may propose updates. Keep checkout credentials out of subsequent build commands. Use standard GitHub-hosted public-repository runners and narrowly scoped job permissions. Do not enable paid products, expose private runners, or grant write permissions to untrusted build code.

## Search discovery notifications

The custom-domain site assembler includes a deliberately public IndexNow
ownership marker for arcade.builders, not for the GitHub project-path
preview. After the reviewed artifact is deployed, place that exact assembled
artifact in the ignored _site directory and run:

    node scripts/notify-indexnow.mts / /docs/ /examples/

Select only genuinely new or changed canonical sitemap routes. The tool
verifies the live ownership marker and selected page bytes against the
reviewed artifact, then sends one HTTPS POST. HTTP 200 acknowledges receipt;
202 means key validation is pending. Neither establishes indexing. The
tool never runs on ordinary builds or retries an uncertain notification.
Record the result in the owning issue. Google sitemap submission remains
separate. See the [official protocol](https://www.indexnow.org/documentation).

## Integration and recovery

Keep squash-only integration and branch cleanup. Use the actual successful CI job names when establishing main protection, rather than guessing names. Require a pull request and successful validation; do not require an independent approval that a sole maintainer cannot obtain. No automatic merge or release authority.

Pages uploads use a unique artifact name for the workflow run and run attempt. Before deployment, the read-only run-scoped artifact listing must expose exactly the uploaded nonexpired artifact ID and positive size, with matching repository, main commit and run metadata. The readiness step allows ten reads with three seconds between reads and an eight-second HTTP timeout per read. An empty index or a disagreement between zero and one result can be read again. Any visible record must pass all identity checks immediately. Deployment requires a fresh response with one result and one verified row. Multiple results, malformed metadata, API errors and exhausted retries stop deployment. Counts in the log distinguish a partial listing from duplicates. The Pages upload includes the assembled `.nojekyll` marker and stops if any other hidden path is present. It does not retry the deployment itself. If GitHub's internal artifact service still fails after REST visibility is confirmed, inspect the failure and rerun only against the currently accepted main revision. Attempt-specific names prevent old retry artifacts from being selected or confused with the current upload. Never delete previous artifacts or bypass failed validation as a recovery shortcut. The deploy job has actions:read for this readback; existing main-only gating, Pages permissions and site-health checks remain intact. REST visibility is not a guarantee of internal service readiness. See #196.

The owner retains administration and can modify or disable a misconfigured repository rule through repository settings. Before changing enforcement, capture the current configuration and verify the exact scope, required checks and recovery route. Do not change organization/account-wide settings as part of repository maintenance.

## Community and roadmap

GitHub issues own implementation; milestones define readiness/release boundaries. Discussions host questions, ideas and showcases. The Starlight handbook is canonical; the wiki is an index of curated community resources, not a parallel engineering state store.

Labels are routing aids, not authority or commitments. Review new reports for duplicates, quality, privacy and scope. Mark a starter issue only when it has a small, independently useful scope. No automated stale issue closures, mass pings or review approval. See [CONTRIBUTING.md](../CONTRIBUTING.md).

## Quality and release preparation

See [automated product quality](QUALITY.md) and [release preparation](RELEASES.md). Review actual browser, accessibility, live-site and supply-chain results. Candidate archives are review artifacts, not tags or published releases; require current publication authority.


## OpenSSF improvement plan

The first [Scorecard report](https://github.com/zevarix/arcade-builders/actions/runs/49072987571)
measured 6.1/10 at commit 3e545c06328d7d75c153e4c4fee0302b473597f2. Scorecard
is a risk signal, not a certification. Review the current workflow artifact
rather than treating that historical baseline as a live score. The README's
Scorecard workflow badge reports analysis success, not an aggregate score.

- Exercise the real parser and geometry with fast-check; investigate reduced
  counterexamples rather than adding a test dependency solely for recognition.
- Keep CodeQL active for supported changes and require successful browser and
  validation checks before integration. Assess branch rules against real bot and
  fork behavior before changing required review or security settings.
- Resolve upstream advisories through qualified compatible updates.
- Recruit genuine independent human reviewers before requiring approvals; never
  manufacture reviews or use another account to approve one's own changes.
- Evaluate the free OpenSSF Best Practices criteria using actual evidence.
  Applying for a badge requires truthful project declarations and owner approval;
  do not claim one prematurely.
- When the owner authorizes a versioned release, use the existing checksum,
  SBOM and provenance process, and evaluate the signature format expected by
  consumers. Attestations for candidate archives are not published signed releases.
- Maintain the project over time. Age and independent contributor diversity
  improve only through genuine sustained activity.

Do not add unnecessary packages, publish empty releases, expose privileged
runners, or weaken safety gates to optimize a score.

Theme imports accept catalog schemas 1 and 2 only when palette IDs are globally
unique. The studio now uses the stable ID for its appearance selector and CSS;
the collection path remains provenance. Existing path-qualified saved choices
resolve by their final palette ID. Reading a preference does not rewrite local
storage; a normal appearance change saves the new ID using the existing key.
Physical controller colors and project saves are unaffected.
