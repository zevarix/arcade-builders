# Auto Wiring II · before/after preset audit (#732)

51 presets audited. Auto Wiring I recorded **1,414 proposed wires** and **86 review messages across 20 presets**. Auto Wiring II resolves all **6 twin-stick Move/Fire real-conflict holds** (`smash-tv` Arena duo: −4 holds / +20 wires; `robotron` Signal storm: −2 holds / +10 wires) using documented GP2040-CE D-pad (`GP2–GP5`) and face-button diamond (`B4/B1/B2/B3` on `GP11/GP6/GP7/GP10`), bringing the catalog to **1,444 proposed wires** and **80 genuine remaining review messages across 18 presets** (**136 individual wires** + **12 external interface markers** withheld).

Every remaining unknown is retained honestly with an explicit category and actionable next step. Reserved (`GP0`, `GP1`, `GP15`) and undocumented (`GP22`, `GP26`, `GP27`) terminals are never consumed. Repeating identical inputs adds and updates zero wires. All 51 presets reconcile by canonical wire ID across saved wiring, 3D inspection traces, printable wire labels, cut lists, Budget cost, and connection checks without writing live firmware.

Across all three detachable dock presets (`dock`, `dock-32`, `dock-43`), removing Player 2 leaves Player 1’s assignments, ground returns, plug labels, and wire IDs byte-identical, and unmeasured harness boundaries stay cleanly classified as **Incomplete** (never **Mismatched** and never inventing pinouts). Software checks cannot establish hardware fit, wire gauge, or electrical safety; physical trials remain in #224, #525, and #554.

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

Run `npm run audit:auto-wiring` to verify both Auto Wiring I and Auto Wiring II reports. Regenerate after reviewing an intentional change with `npm run build:editor && node scripts/auto-wire-ii-audit.mts`.
