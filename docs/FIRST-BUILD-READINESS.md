# First Build Readiness

[Campaign #714](https://github.com/zevarix/arcade-builders/issues/714) connects the [Workshop guide](../handbook/src/content/docs/cabinet/workshop.md), [shopping list](../handbook/src/content/docs/studio/budget.md) and [host checklist](../handbook/src/content/docs/build/testing.md).

## Reproduce the software checks

Use the pinned Node version and lockfiles. Install the project and handbook dependencies, then the Playwright browsers. The [quality guide](QUALITY.md) covers both handbook deployment paths.

| Command | What it checks |
| --- | --- |
| `npm test` | Strict types, model and export tests, all 51 Gallery presets and the [Workshop regression report](WORKSHOP-READY-II.md). A changed report fails the run. |
| `npm run test:browser` | Editor workflows including private downloads, accessibility, invalid data, cancelled edits and per-player tests. GitHub repeats these checks in Chromium, Firefox and WebKit. |
| `npm run test:readiness` | All 51 presets on desktop and a 320-pixel dark touch viewport, including both detachable sticks on each dock. |
| `READINESS_LIVE=$(git rev-parse HEAD) npm run test:readiness` | Same walkthrough against arcade.builders. Use the deployed commit. Each new browser context checks the visible build identifier. |

The walkthrough uses fresh browser profiles. Each preset starts from the Gallery. The run opens First build, checks for unexpected prior observations, loads the compatibility review and follows the shopping shortcut. It compares the complete exported cabinet before and after the visit and checks the independent controller export.

Twin dock, Dock compact 32 and Dock wide 43 add two independent prototype edits, two Pico wiring plans, 21 planned leads per stick, 12 mapped input prompts per player, untested reconnect checks and one shared receiver. The compatibility view must retain each player's nine positions and assigned plug labels. No test invokes real controller hardware. Unit tests also exercise one-stick sessions and cases where the two mounted copies share control IDs.

## First physical session

Keep one saved cabinet revision, its private workshop and the matching project together. Start with one portable controller, then repeat the checks independently for the second. Rehearse the common receiver with both sticks installed. Record actual connector clearance, retention, removal, service access and host behavior. Save any discrepancy with units and a retest result. The printed comparison is a snapshot. Regenerate it when wiring changes.

Keep measurements, device names, prices and photographs private unless explicitly selected for sharing. Physical build evidence remains separate in [#224](https://github.com/zevarix/arcade-builders/issues/224), [#525](https://github.com/zevarix/arcade-builders/issues/525) and [#554](https://github.com/zevarix/arcade-builders/issues/554).
