# Auto Wiring I · cabinet preset audit

51 presets, 1444 proposed wires and 80 review messages across 18 presets. All projects reopen without changing their assignments. Repeating the same choices adds and updates zero wires.

The software test assigns a separate Pico map to each cabinet group and opts into common returns. Groups include cabinet switches and unsupported interfaces. These choices exercise the planner and do not recommend buying one encoder per group. The separate loose controller stays out of the cabinet totals.

Holds count planner messages, not missing wires. An uncertain action or interface can withhold several wires. Optional lighting, other electronics and physical checks remain separate even with zero holds. Inspect Checks before using any result.

The three detachable presets each exercise both slots, with 12 signals and nine returns per stick, eight local chain segments, independent encoders and distinct plug labels. No route, cut length, electrical rating or physical connection is verified by this test.

| Cabinet          | Groups | Signals | Returns | Holds |
| ---------------- | -----: | ------: | ------: | ----: |
| Midnight fighter |      4 |      12 |       6 |    10 |
| Rolling 32       |      4 |      24 |      18 |     0 |
| Arena duo        |      4 |      20 |       8 |     0 |
| Triple apex      |      5 |       5 |       5 |     6 |
| Maze runner      |      3 |       7 |       4 |     0 |
| Sewer squad      |      6 |      30 |      18 |     0 |
| Orbital pair     |      4 |      24 |      18 |     0 |
| Twin dock        |      4 |      26 |      20 |     0 |
| Star patrol      |      3 |       7 |       4 |     1 |
| Girder climb     |      3 |       7 |       4 |     1 |
| Horizon          |      3 |      13 |      10 |     0 |
| Twin wings       |      4 |      12 |       6 |     2 |
| Run circuit      |      4 |      12 |       6 |    12 |
| Tournament blue  |      4 |      24 |      18 |     0 |
| Combo breaker    |      4 |      24 |      18 |     0 |
| Family rush      |      6 |      30 |      18 |     0 |
| Fast break       |      6 |      34 |      22 |     0 |
| Six across       |      8 |      50 |      32 |     0 |
| Dungeon party    |      6 |      30 |      18 |     0 |
| Porcelain twin   |      4 |      28 |      22 |     0 |
| Blue canopy      |      4 |      28 |      22 |     0 |
| Redline HD       |      4 |      28 |      22 |     0 |
| Four across      |      4 |      20 |      14 |     0 |
| Fairway          |      3 |       5 |       5 |     1 |
| Garden mini      |      3 |       5 |       5 |     1 |
| Vector dial      |      3 |       5 |       5 |     1 |
| Signal storm     |      3 |      11 |       5 |     0 |
| Circuit pair     |      4 |       4 |       4 |     4 |
| Dust rally       |      5 |       5 |       5 |     9 |
| Solo racer       |      1 |       1 |       1 |     3 |
| Dock compact 32  |      2 |      24 |      18 |     0 |
| Dock wide 43     |      2 |      24 |      18 |     0 |
| Home fighter 42  |      2 |      10 |       4 |    12 |
| Home solo 17     |      1 |       8 |       5 |     0 |
| Room compact     |      1 |      11 |       8 |     0 |
| Open pedestal    |      2 |      22 |      16 |     0 |
| Parlor table     |      2 |      14 |       8 |     0 |
| Wall bar         |      1 |      11 |       8 |     0 |
| Slim tower       |      2 |      18 |      12 |     0 |
| Wide 43          |      6 |      46 |      34 |     0 |
| Counter duo      |      2 |      22 |      16 |     0 |
| Studio 27        |      4 |      28 |      22 |     0 |
| Crosscurrents    |      2 |      14 |       8 |     0 |
| Gravity lane     |      6 |       1 |       1 |     6 |
| Mint arcade      |      2 |      22 |      16 |     0 |
| Wall ribbon      |      1 |      11 |       8 |     0 |
| Lift-off duo     |      2 |      22 |      16 |     0 |
| Slipstream seat  |      3 |       1 |       1 |     4 |
| Beacon pair      |      2 |       2 |       2 |     4 |
| Long roll        |      1 |       3 |       3 |     1 |
| Counterspin      |      2 |       6 |       6 |     2 |

Run `npm run audit:auto-wiring` to check the catalog. To refresh this report after reviewing an intentional change, run `npm run build:editor` followed by `node scripts/auto-wire-audit.mts`.
