# Auto Wiring II · before/after preset audit (#732, #772, #788)

51 presets audited. Auto Wiring I recorded **1,414 proposed wires** and **86 review messages across 20 presets**. Auto Wiring II resolves all **6 twin-stick Move/Fire real-conflict holds** (`smash-tv` Arena duo: −4 holds / +20 wires; `robotron` Signal storm: −2 holds / +10 wires) using documented GP2040-CE D-pad (`GP2–GP5`) and face-button diamond (`B4/B1/B2/B3` on `GP11/GP6/GP7/GP10`), bringing the catalog to **1,444 proposed wires** and **80 genuine remaining review messages across 18 presets** (**136 individual wires** + **12 external interface markers** withheld). Campaign 3 (#772 / #788) preserves this exact 51-preset baseline with **0 drift** while adding live encoder profile, harness matching, 3D placement, dock swap, and negative boundary checks below.

Every remaining unknown is retained honestly with an explicit category and actionable next step. Reserved (`GP0`, `GP1`, `GP15`) and undocumented (`GP22`, `GP26`, `GP27`) terminals are never consumed. Repeating identical inputs adds and updates zero wires. All 51 presets reconcile by canonical wire ID across saved wiring, 3D inspection traces, printable wire labels, cut lists, Budget cost, and connection checks without writing live firmware.

Across all three detachable dock presets (`dock`, `dock-32`, `dock-43`), removing Player 2 leaves Player 1’s assignments, ground returns, plug labels, and wire IDs byte-identical, and unmeasured harness boundaries stay cleanly classified as **Incomplete** (never **Mismatched** and never inventing pinouts). Software checks cannot establish hardware fit, wire gauge, console qualification, firmware state, or electrical safety; physical trials remain in #224, #525, #554, and #709.

## Classification summary

| Category              | Messages (held actions) | Individual wires withheld | External markers withheld | Disposition                                                                                        |
| --------------------- | ----------------------: | ------------------------: | ------------------------: | -------------------------------------------------------------------------------------------------- |
| Unsupported interface |                      18 |                        12 |                        12 | Retained with specialty interface explanations (wheels, pedals, trackballs, spinners).             |
| Ambiguous action      |                      62 |                       124 |                         0 | Retained for explicit builder action mapping (never guesses next free GPIO).                       |
| Unavailable terminal  |                       0 |                         0 |                         0 | 0 in stock catalog; exercised in unit/browser tests for reserved pins & missing evidence.          |
| Missing evidence      |                       0 |                         0 |                         0 | 0 in stock catalog; exercised in unit/browser tests for reserved pins & missing evidence.          |
| Real conflict         |                       0 |                         0 |                         0 | All 6 Auto Wiring I twin-stick collisions resolved via GP2040-CE D-pad + face diamond (+30 wires). |

## Preset reconciliation (before vs after)

| Preset                               | Baseline holds (I) | Remaining holds (II) | Drift                              | Held wires | External markers | Categories                                      |
| ------------------------------------ | -----------------: | -------------------: | ---------------------------------- | ---------: | ---------------: | ----------------------------------------------- |
| Midnight fighter (`mk2`)             |                 10 |                   10 | 0 (retained)                       |         20 |                0 | Ambiguous action (10)                           |
| Arena duo (`smash-tv`)               |                  4 |                    0 | -4 (twin-stick Move/Fire resolved) |          0 |                0 | Resolved                                        |
| Triple apex (`super-sprint`)         |                  6 |                    6 | 0 (retained)                       |          6 |                3 | Unsupported interface (3), Ambiguous action (3) |
| Star patrol (`galaga`)               |                  1 |                    1 | 0 (retained)                       |          2 |                0 | Ambiguous action (1)                            |
| Girder climb (`kong`)                |                  1 |                    1 | 0 (retained)                       |          2 |                0 | Ambiguous action (1)                            |
| Twin wings (`joust`)                 |                  2 |                    2 | 0 (retained)                       |          4 |                0 | Ambiguous action (2)                            |
| Run circuit (`umk3`)                 |                 12 |                   12 | 0 (retained)                       |         24 |                0 | Ambiguous action (12)                           |
| Fairway (`tee`)                      |                  1 |                    1 | 0 (retained)                       |          2 |                0 | Unsupported interface (1)                       |
| Garden mini (`centipede`)            |                  1 |                    1 | 0 (retained)                       |          2 |                0 | Unsupported interface (1)                       |
| Vector dial (`tempest`)              |                  1 |                    1 | 0 (retained)                       |          2 |                0 | Unsupported interface (1)                       |
| Signal storm (`robotron`)            |                  2 |                    0 | -2 (twin-stick Move/Fire resolved) |          0 |                0 | Resolved                                        |
| Circuit pair (`championship-sprint`) |                  4 |                    4 | 0 (retained)                       |          4 |                2 | Unsupported interface (2), Ambiguous action (2) |
| Dust rally (`off-road`)              |                  9 |                    9 | 0 (retained)                       |         12 |                3 | Unsupported interface (3), Ambiguous action (6) |
| Solo racer (`solo-wheel`)            |                  3 |                    3 | 0 (retained)                       |          4 |                1 | Unsupported interface (1), Ambiguous action (2) |
| Home fighter 42 (`home-42`)          |                 12 |                   12 | 0 (retained)                       |         24 |                0 | Ambiguous action (12)                           |
| Gravity lane (`pinball`)             |                  6 |                    6 | 0 (retained)                       |         12 |                0 | Ambiguous action (6)                            |
| Slipstream seat (`driver-seat`)      |                  4 |                    4 | 0 (retained)                       |          2 |                3 | Unsupported interface (3), Ambiguous action (1) |
| Beacon pair (`light-aim`)            |                  4 |                    4 | 0 (retained)                       |          8 |                0 | Ambiguous action (4)                            |
| Long roll (`ball-deck`)              |                  1 |                    1 | 0 (retained)                       |          2 |                0 | Unsupported interface (1)                       |
| Counterspin (`dial-deck`)            |                  2 |                    2 | 0 (retained)                       |          4 |                0 | Unsupported interface (2)                       |

## Campaign 3 (#772) Encoder & Harness Matrix

Live verification across `encoder-profiles.mts`, `encoder-placement.mts`, `harness-matcher.mts`, `fightstick-references.mts`, and `dxf-model.mts`. Software acceptance stays strictly separate from hardware, firmware, and console trials (`physicalHostTrial: not-tested`, `qualification: not-qualified`, `firmwareModified: false`).

### Fight-stick reference archetypes (5 presets · as-built vs catalog-resolved)

As-built references preserve `unknown` switch holds wherever levers are generic or Industrias Lorenzo `il-a0211` bodies leave `.187"` vs `.250"` switches optional. Applying exact catalog switch variants resolves every terminal width cleanly without silent size conversion.

| Archetype                                                         | Mode             | Controls | Terminal classes                 | Top recommendation (`brook-gen5-full`)                      | Status                    | Holds |
| ----------------------------------------------------------------- | ---------------- | -------: | -------------------------------- | ----------------------------------------------------------- | ------------------------- | ----: |
| American arcade fight stick reference (`american-fight-stick`)    | As-built         |       10 | .187" QD, unknown                | `fa-usa-wire-bundle`                                        | `review-required`         |     1 |
| American arcade fight stick reference (`american-fight-stick`)    | Catalog-resolved |       10 | .187" QD                         | `fa-usa-wire-bundle`                                        | `compatible`              |     0 |
| Japanese snap-in fight stick reference (`japanese-fight-stick`)   | As-built         |        9 | .110" QD, unknown                | `brook-fighting-board-cable`                                | `review-required`         |     1 |
| Japanese snap-in fight stick reference (`japanese-fight-stick`)   | Catalog-resolved |        9 | .110" QD, 5-pin JST PH           | `brook-fighting-board-cable`                                | `compatible`              |     0 |
| Korean grommet-lever fight stick reference (`korean-fight-stick`) | As-built         |       12 | .110" QD, unknown                | `brook-fighting-board-cable`                                | `review-required`         |     1 |
| Korean grommet-lever fight stick reference (`korean-fight-stick`) | Catalog-resolved |       12 | .110" QD, .187" QD               | `brook-fighting-board-cable + fa-187-to-5pin-lever-adapter` | `compatible-with-adapter` |     0 |
| Leverless fight stick reference (`leverless-fight-stick`)         | As-built         |       14 | .110" QD                         | `brook-fighting-board-cable + discrete-leads`               | `compatible`              |     0 |
| Leverless fight stick reference (`leverless-fight-stick`)         | Catalog-resolved |       14 | .110" QD                         | `brook-fighting-board-cable + discrete-leads`               | `compatible`              |     0 |
| Hybrid fight stick reference (`hybrid-fight-stick`)               | As-built         |       13 | .110" QD, unknown                | `brook-fighting-board-cable`                                | `review-required`         |     1 |
| Hybrid fight stick reference (`hybrid-fight-stick`)               | Catalog-resolved |       13 | .110" QD, .187" QD, 5-pin JST PH | `brook-fighting-board-cable + discrete-leads`               | `compatible`              |     0 |

### Detachable docks · matched Brook Gen-5 vs mixed Brook / Pico & Fight ↔ Twin-stick swaps

All 3 dock presets (`dock`, `dock-32`, `dock-43`) exercise matched **Brook Gen-5 + Brook Gen-5** and mixed **Brook Gen-5 + GP2040-CE Pico** pairings with independent per-player ground chains, byte-identical preservation under both P1-removed and P2-removed orders, non-mutating P2 swap preview (`gp2040-pico-r3` → `brook-gen5-full`), independent 3D board placements, and lossless `Fight → Twin-stick → Fight` changeover (`checkSwapBoardPlacements`).

| Dock preset                 | Pairing                            | Mapped leads       | Removal orders (P1 / P2)   | 3D placements | Fight → Twin-stick → Fight |
| --------------------------- | ---------------------------------- | ------------------ | -------------------------- | ------------- | -------------------------- |
| Twin dock (`dock`)          | Matched Brook Gen-5 (P1 + P2)      | 21 + 21 (isolated) | Both orders byte-identical | 9 + 9 volumes | Preserved (0 mismatches)   |
| Twin dock (`dock`)          | Mixed Brook Gen-5 / GP2040-CE Pico | 21 + 21 (isolated) | Both orders byte-identical | 9 + 8 volumes | Preserved (0 mismatches)   |
| Dock compact 32 (`dock-32`) | Matched Brook Gen-5 (P1 + P2)      | 21 + 21 (isolated) | Both orders byte-identical | 9 + 9 volumes | Preserved (0 mismatches)   |
| Dock compact 32 (`dock-32`) | Mixed Brook Gen-5 / GP2040-CE Pico | 21 + 21 (isolated) | Both orders byte-identical | 9 + 8 volumes | Preserved (0 mismatches)   |
| Dock wide 43 (`dock-43`)    | Matched Brook Gen-5 (P1 + P2)      | 21 + 21 (isolated) | Both orders byte-identical | 9 + 9 volumes | Preserved (0 mismatches)   |
| Dock wide 43 (`dock-43`)    | Mixed Brook Gen-5 / GP2040-CE Pico | 21 + 21 (isolated) | Both orders byte-identical | 9 + 8 volumes | Preserved (0 mismatches)   |

### Open pedestal and 4-player deck isolation

| Preset                     | Stations | Encoders | Mapped station leads             | Cross-player ground                       | Notes                                                                   |
| -------------------------- | -------: | -------: | -------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| Sewer squad (`tmnt`)       |        4 |        4 | 44 leads (0 cross-player chains) | Blocked (`CROSS_PLAYER_GROUND_FORBIDDEN`) | 4 isolated stations; 1 separate front coin-door panel kept independent. |
| Open pedestal (`pedestal`) |        2 |        2 | 38 leads (0 cross-player chains) | Blocked (`CROSS_PLAYER_GROUND_FORBIDDEN`) | Freestanding display target outside body; 2 isolated stations.          |

### Negative and evidence boundary matrix

| Boundary / negative case                | Exercised inputs                                                          | Result                            | Verified protection                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `.110"` vs `.187"` terminal mismatch    | `brook-fighting-board-cable` on `.187"` & `fa-usa-wire-bundle` on `.110"` | `incompatible`                    | `TERMINAL_SIZE_MISMATCH` blocker in both directions (no silent conversion).                                |
| `.250"` Cherry D44X (`D449-V3AA`)       | `cherry-d44x-250` on `.110"` & `.187"` harnesses                          | `incompatible`                    | `TERMINAL_SIZE_MISMATCH` blocker on both; `compatible` with `discrete-leads`.                              |
| Lever-only adapter on pushbuttons       | `fa-187-to-5pin-lever-adapter` with `.187"` button                        | `incompatible`                    | `LEVER_ADAPTER_BUTTON_REJECTED` blocker; adapter restricted to `lever-direction`.                          |
| `brook-gen5-mini` breakout hold         | 20-pin cable + pinout + 3D placement                                      | `incompatible` / `unmeasured`     | `MINI_BREAKOUT_REQUIRED` blocker; 0 auto pins; 0 mounting centers; `breakoutRise` unchecked.               |
| `brook-gen5w-full` screw + battery hold | `fa-usa-wire-bundle`, PS5/PS4 check & placement                           | `review-required` / `unsupported` | `UNVERIFIED_SCREW_TERMINALS`, preserved lithium battery conflict, PS4 excluded, `accessoryClearance` hold. |
| `brook-gen5x-full` PS4 & pinout hold    | PS4 platform check + pinout + mounting centers                            | `unsupported` / unverified        | `excluded-by-vendor` for PS4; 0 auto pins; 0 mounting centers (`gen-5-layout.png` never inherited).        |
| Unverified install & DXF zero-leak      | Unmeasured `brook-gen5-full` + `buildDxfPackage`                          | `unmeasured` / `not-qualified`    | `boreIn: null`, `fastenerSizeInferred: false`, and 0 Brook PCB holes leaked into DXF output.               |
| Cross-player shared ground              | 2-player `combinedCrossPlayerGround: true`                                | `incompatible`                    | `CROSS_PLAYER_GROUND_FORBIDDEN` blocker; budget keys unique and single-counted.                            |

### All 51 Gallery presets · terminal requirements & harness recommendations

Stock Gallery legends keep generic control switches un-cataloged (`unknown` terminal width) so `recommendHarnesses` holds every preset at `review-required` rather than guessing `.110"` vs `.187"` quick disconnects. Specialty wheel, trackball, and spinner decks add an explicit `deck-control` shared-ground hold.

| Preset                               | Scope        | Controls | Terminal classes                  | Top recommendation (`brook-gen5-full`) | Status            | Holds |
| ------------------------------------ | ------------ | -------: | --------------------------------- | -------------------------------------- | ----------------- | ----: |
| Midnight fighter (`mk2`)             | 2 stations   |        7 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Rolling 32 (`modern-32`)             | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Arena duo (`smash-tv`)               | 2 stations   |        3 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Triple apex (`super-sprint`)         | 3 stations   |        3 | deck-control (wheel), unknown     | `brook-fighting-board-cable`           | `review-required` |     3 |
| Maze runner (`pac`)                  | 1 station    |        2 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Sewer squad (`tmnt`)                 | 4 stations   |        4 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Orbital pair (`astro`)               | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Twin dock (`dock`)                   | 2 dock slots |        9 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     1 |
| Star patrol (`galaga`)               | 1 station    |        3 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Girder climb (`kong`)                | 1 station    |        3 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Horizon (`defender`)                 | 1 station    |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Twin wings (`joust`)                 | 2 stations   |        3 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Run circuit (`umk3`)                 | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Tournament blue (`sf2`)              | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Combo breaker (`ki`)                 | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Family rush (`simpsons`)             | 4 stations   |        4 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Fast break (`nba`)                   | 4 stations   |        5 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Six across (`xmen`)                  | 6 stations   |        5 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Dungeon party (`gauntlet`)           | 4 stations   |        4 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Porcelain twin (`new-astro`)         | 2 stations   |       10 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Blue canopy (`blast`)                | 2 stations   |       10 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Redline HD (`vewlix`)                | 2 stations   |       10 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Four across (`mvs`)                  | 2 stations   |        6 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Fairway (`tee`)                      | 1 station    |        4 | deck-control (trackball), unknown | `brook-fighting-board-cable`           | `review-required` |     3 |
| Garden mini (`centipede`)            | 1 station    |        4 | deck-control (trackball), unknown | `brook-fighting-board-cable`           | `review-required` |     3 |
| Vector dial (`tempest`)              | 1 station    |        4 | deck-control (spinner), unknown   | `brook-fighting-board-cable`           | `review-required` |     3 |
| Signal storm (`robotron`)            | 1 station    |        3 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Circuit pair (`championship-sprint`) | 2 stations   |        3 | deck-control (wheel), unknown     | `brook-fighting-board-cable`           | `review-required` |     3 |
| Dust rally (`off-road`)              | 3 stations   |        4 | deck-control (wheel), unknown     | `brook-fighting-board-cable`           | `review-required` |     3 |
| Solo racer (`solo-wheel`)            | 1 station    |        4 | deck-control (wheel), unknown     | `brook-fighting-board-cable`           | `review-required` |     3 |
| Dock compact 32 (`dock-32`)          | 2 dock slots |        9 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     1 |
| Dock wide 43 (`dock-43`)             | 2 dock slots |        9 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     1 |
| Home fighter 42 (`home-42`)          | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Home solo 17 (`home-17`)             | 1 station    |        5 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Room compact (`deluxe`)              | 1 station    |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Open pedestal (`pedestal`)           | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Parlor table (`cocktail`)            | 2 stations   |        4 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Wall bar (`wall`)                    | 1 station    |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Slim tower (`slim`)                  | 2 stations   |        6 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Wide 43 (`modern-43`)                | 4 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Counter duo (`bartop`)               | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Studio 27 (`modern-27`)              | 2 stations   |       10 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Crosscurrents (`opposed`)            | 2 stations   |        4 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Gravity lane (`pinball`)             | 1 station    |        2 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Mint arcade (`candy-low`)            | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Wall ribbon (`wall-slim`)            | 1 station    |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Lift-off duo (`split-pedestal`)      | 2 stations   |        8 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Slipstream seat (`driver-seat`)      | 1 station    |        3 | deck-control (wheel), unknown     | `brook-fighting-board-cable`           | `review-required` |     3 |
| Beacon pair (`light-aim`)            | 2 stations   |        3 | unknown                           | `brook-fighting-board-cable`           | `review-required` |     2 |
| Long roll (`ball-deck`)              | 1 station    |        4 | deck-control (trackball), unknown | `brook-fighting-board-cable`           | `review-required` |     3 |
| Counterspin (`dial-deck`)            | 2 stations   |        4 | deck-control (spinner), unknown   | `brook-fighting-board-cable`           | `review-required` |     3 |

Run `npm run audit:auto-wiring` to verify both Auto Wiring I and Auto Wiring II reports. Regenerate after reviewing an intentional change with `npm run build:editor && node scripts/auto-wire-ii-audit.mts`.
