# Release preparation

The editor and handbook are developed together. Their package versions identify the same pre-1.0 release line; major compatibility changes require an explicit version decision. Main deploys the site after validation, but a successful Pages deployment is not itself a tagged release.

## Prepare, review, publish

1. Select the exact main commit and intended semantic version. Review the issue milestone, JSON/storage compatibility, current dependency and security findings, both site-base builds, accessibility, and browser matrix. Record unresolved limitations, including physical hardware qualification.
2. Dispatch **Prepare release candidate** from main. It builds and tests the custom-domain artifact, packages that exact static output, generates SPDX 2.3 inventories from both npm lockfiles, adds a separate inventory of pinned vendored runtime assets and license notices, and records SHA-256 checksums and the source commit. This does not publish a GitHub Release or tag.
3. Download the actual workflow artifact. Compare SHA256SUMS and verify the archive's provenance with `gh attestation verify arcade-builders-site.tar.gz --repo zevarix/arcade-builders`. Check the recorded commit and build/run identity. The build job has read-only permissions; a separate same-run job verifies the artifact checksums and commit before generating the attestation, with OIDC and attestation-write permissions scoped only to that job. The attestation concerns that downloadable archive, not a claim that an independently built Pages artifact is byte-identical or that hardware is certified.
4. Review GitHub-generated notes using .github/release.yml, with contribution attribution and a link to the site. Include compatibility, known limitations, and security caveats. Do not invent a release from CI success alone.
5. Only with current release authority, publish the approved version/tag and chosen artifacts. No automation may merge, create a tag, publish a release, or change the domain on its own.

The Scorecard workflow uses a read-only token and retains its JSON result as a seven-day workflow artifact. It does not publish externally or require a long-lived credential. Review the evidence, not a badge score.

The SBOMs cover the two build dependency graphs, including development dependencies. Vendor inventory supplements these because npm does not capture copied browser assets. Neither file is a guarantee of vulnerability freedom. Keep the actual vendor licenses and notices alongside distribution.
