# Controller Studio · catalog audit

For all 51 Gallery presets, an unwired project opens without example assignments. The audit then saves an Auto-wire proposal as test data, reloads the project through the import validator and reconciles cabinet contacts. Counts exclude the separate standalone controller. Unassigned and external contacts need individual review.

The three docks have 6 detachable sticks with 72 signals and 54 returns. Each pair has distinct encoders and plugs. The audit checks the pinned Pico mapping and each ground chain, records every lead in a test copy and confirms both checklists survive a second round trip. These software checks supply no physical build or host evidence.

| Preset           | Groups | Contacts | Signals planned | Returns planned | Unassigned | Detachable sticks |
| ---------------- | -----: | -------: | --------------: | --------------: | ---------: | ----------------: |
| Midnight fighter |      4 |       38 |              12 |               6 |         20 |                 0 |
| Rolling 32       |      4 |       42 |              24 |              18 |          0 |                 0 |
| Arena duo        |      4 |       28 |              20 |               8 |          0 |                 0 |
| Triple apex      |      5 |       19 |               5 |               5 |          9 |                 0 |
| Maze runner      |      3 |       11 |               7 |               4 |          0 |                 0 |
| Sewer squad      |      6 |       48 |              30 |              18 |          0 |                 0 |
| Orbital pair     |      4 |       42 |              24 |              18 |          0 |                 0 |
| Twin dock        |      4 |       46 |              26 |              20 |          0 |                 2 |
| Star patrol      |      3 |       13 |               7 |               4 |          2 |                 0 |
| Girder climb     |      3 |       13 |               7 |               4 |          2 |                 0 |
| Horizon          |      3 |       23 |              13 |              10 |          0 |                 0 |
| Twin wings       |      4 |       22 |              12 |               6 |          4 |                 0 |
| Run circuit      |      4 |       42 |              12 |               6 |         24 |                 0 |
| Tournament blue  |      4 |       42 |              24 |              18 |          0 |                 0 |
| Combo breaker    |      4 |       42 |              24 |              18 |          0 |                 0 |
| Family rush      |      6 |       48 |              30 |              18 |          0 |                 0 |
| Fast break       |      6 |       56 |              34 |              22 |          0 |                 0 |
| Six across       |      8 |       82 |              50 |              32 |          0 |                 0 |
| Dungeon party    |      6 |       48 |              30 |              18 |          0 |                 0 |
| Porcelain twin   |      4 |       50 |              28 |              22 |          0 |                 0 |
| Blue canopy      |      4 |       50 |              28 |              22 |          0 |                 0 |
| Redline HD       |      4 |       50 |              28 |              22 |          0 |                 0 |
| Four across      |      4 |       34 |              20 |              14 |          0 |                 0 |
| Fairway          |      3 |       12 |               5 |               5 |          2 |                 0 |
| Garden mini      |      3 |       12 |               5 |               5 |          2 |                 0 |
| Vector dial      |      3 |       12 |               5 |               5 |          2 |                 0 |
| Signal storm     |      3 |       16 |              11 |               5 |          0 |                 0 |
| Circuit pair     |      4 |       14 |               4 |               4 |          6 |                 0 |
| Dust rally       |      5 |       25 |               5 |               5 |         15 |                 0 |
| Solo racer       |      1 |        7 |               1 |               1 |          5 |                 0 |
| Dock compact 32  |      2 |       42 |              24 |              18 |          0 |                 2 |
| Dock wide 43     |      2 |       42 |              24 |              18 |          0 |                 2 |
| Home fighter 42  |      2 |       38 |              10 |               4 |         24 |                 0 |
| Home solo 17     |      1 |       13 |               8 |               5 |          0 |                 0 |
| Room compact     |      1 |       19 |              11 |               8 |          0 |                 0 |
| Open pedestal    |      2 |       38 |              22 |              16 |          0 |                 0 |
| Parlor table     |      2 |       22 |              14 |               8 |          0 |                 0 |
| Wall bar         |      1 |       19 |              11 |               8 |          0 |                 0 |
| Slim tower       |      2 |       30 |              18 |              12 |          0 |                 0 |
| Wide 43          |      6 |       80 |              46 |              34 |          0 |                 0 |
| Counter duo      |      2 |       38 |              22 |              16 |          0 |                 0 |
| Studio 27        |      4 |       50 |              28 |              22 |          0 |                 0 |
| Crosscurrents    |      2 |       22 |              14 |               8 |          0 |                 0 |
| Gravity lane     |      6 |       14 |               1 |               1 |         12 |                 0 |
| Mint arcade      |      2 |       38 |              22 |              16 |          0 |                 0 |
| Wall ribbon      |      1 |       19 |              11 |               8 |          0 |                 0 |
| Lift-off duo     |      2 |       38 |              22 |              16 |          0 |                 0 |
| Slipstream seat  |      3 |        7 |               1 |               1 |          5 |                 0 |
| Beacon pair      |      2 |       12 |               2 |               2 |          8 |                 0 |
| Long roll        |      1 |        8 |               3 |               3 |          2 |                 0 |
| Counterspin      |      2 |       16 |               6 |               6 |          4 |                 0 |

Run `npm run audit:controller` to check the catalog and `node scripts/controller-audit.mts` to regenerate this page after review. Use `npm run test:controller` for the desktop and narrow touch walkthroughs. Set `CONTROLLER_LIVE` to the full deployed commit to require a matching build at arcade.builders.
