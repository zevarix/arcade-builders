# Security policy

## Supported versions

Arcade Builders is currently an evolving pre-1.0 project. Security maintenance targets the current `main` branch and its current public deployment. Historical commits and old downloaded builds are not independently maintained. See the current repository and deployment status before testing.

## Report a vulnerability privately

Use [GitHub private vulnerability reporting](https://github.com/zevarix/arcade-builders/security/advisories/new). Do not open a public issue, discussion, or pull request containing exploit details, secrets, or another person's private data.

Include the affected revision or deployment URL, a concise impact description, minimal reproduction steps, and a suggested remediation if available. Avoid accessing other users' data, disrupting service, submitting real credentials, or running destructive tests. Report the smallest evidence necessary.

Maintainers will review reports as capacity allows, coordinate validation and remediation privately, and discuss appropriate disclosure and credit with the reporter. No response-time guarantee, bounty, or authorization to test unrelated systems is offered.

## Security boundaries

The editor is local-first and stores designs in the browser. Validate imported JSON at runtime. Do not inject untrusted HTML, SVG or remote scripts into the editor. Build-time dependencies, handbook integrations and GitHub Actions are part of the security boundary, even when not shipped to the browser.

GitHub-managed scanning, dependency alerts, and PR dependency review supplement code review. Findings are triaged; they are not dismissed merely to obtain a passing score. See [maintenance policy](docs/MAINTENANCE.md) for dependency and workflow handling.

For non-security bugs, use the normal [issue forms](https://github.com/zevarix/arcade-builders/issues/new/choose).
