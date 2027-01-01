# Hardware Machining II · Player deck audit

**All 51 presets were opened, reconciled in both inches and millimetres, and round-tripped.** Trial inputs run on temporary copies only and never modify preset defaults. Software checks establish geometry and export reconciliation only; physical verification remains open in `#224`, `#525` and `#554`.

## Summary

- **48 player-deck presets** (96 stations, 550 controls including 16 specialty wheel/spinner/trackball controls): untouched baselines start 100% `unmeasured` with zero verified Artwork cuts and DXF output restricted to the deck outline.

- **Direct trial edit & hold enforcement:** applying a measured opening to station 1 leaves sibling stations untouched and creates no second controller (`source: null`, `mount: undefined`). All **48** deck presets exported the trial bore cleanly in both inches and millimetres. Clearing the trial restored byte-identical cabinet JSON on all 48 presets.

- **3 detachable dock presets** (6 independent controller panels, 54 planned openings): kept separate from player-deck editing, with both panels independently reconciled in inches and millimetres.

- **Deep campaign verification:** rotated 4-player `tmnt` deck (24 mm button + 0.25 in blind recess + LS-32 SE shaft bore & blind slotted mount propagated to DXF, HTML, Artwork, Assembly, Workshop and Budget), `#709` Open pedestal with both separate floor stand and attached rear upright, and explicit conflict holds for snap-in thickness mismatch and off-deck pockets.

| Preset           | Deck mode             | Stations | Controls | Default DXF                | Trial edit                     | Round-trip      |
| ---------------- | --------------------- | -------: | -------: | -------------------------- | ------------------------------ | --------------- |
| Midnight fighter | Integrated deck       |        2 |       14 | Outline only (14 withheld) | 1 bore exported                | Byte-identical  |
| Rolling 32       | Integrated deck       |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Arena duo        | Integrated deck       |        2 |        6 | Outline only (6 withheld)  | 1 bore exported                | Byte-identical  |
| Triple apex      | Integrated deck       |        3 |        9 | Outline only (9 withheld)  | 1 bore exported                | Byte-identical  |
| Maze runner      | Integrated deck       |        1 |        2 | Outline only (2 withheld)  | 1 bore exported                | Byte-identical  |
| Sewer squad      | Integrated deck       |        4 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Orbital pair     | Integrated deck       |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Twin dock        | Two detachable panels |        0 |       18 | Two independent panels     | Both sticks isolated (in + mm) | JSON round-trip |
| Star patrol      | Integrated deck       |        1 |        3 | Outline only (3 withheld)  | 1 bore exported                | Byte-identical  |
| Girder climb     | Integrated deck       |        1 |        3 | Outline only (3 withheld)  | 1 bore exported                | Byte-identical  |
| Horizon          | Integrated deck       |        1 |        8 | Outline only (8 withheld)  | 1 bore exported                | Byte-identical  |
| Twin wings       | Integrated deck       |        2 |        6 | Outline only (6 withheld)  | 1 bore exported                | Byte-identical  |
| Run circuit      | Integrated deck       |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Tournament blue  | Integrated deck       |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Combo breaker    | Integrated deck       |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Family rush      | Integrated deck       |        4 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Fast break       | Integrated deck       |        4 |       20 | Outline only (20 withheld) | 1 bore exported                | Byte-identical  |
| Six across       | Integrated deck       |        6 |       30 | Outline only (30 withheld) | 1 bore exported                | Byte-identical  |
| Dungeon party    | Integrated deck       |        4 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Porcelain twin   | Integrated deck       |        2 |       20 | Outline only (20 withheld) | 1 bore exported                | Byte-identical  |
| Blue canopy      | Integrated deck       |        2 |       20 | Outline only (20 withheld) | 1 bore exported                | Byte-identical  |
| Redline HD       | Integrated deck       |        2 |       20 | Outline only (20 withheld) | 1 bore exported                | Byte-identical  |
| Four across      | Integrated deck       |        2 |       12 | Outline only (12 withheld) | 1 bore exported                | Byte-identical  |
| Fairway          | Integrated deck       |        1 |        4 | Outline only (4 withheld)  | 1 bore exported                | Byte-identical  |
| Garden mini      | Integrated deck       |        1 |        4 | Outline only (4 withheld)  | 1 bore exported                | Byte-identical  |
| Vector dial      | Integrated deck       |        1 |        4 | Outline only (4 withheld)  | 1 bore exported                | Byte-identical  |
| Signal storm     | Integrated deck       |        1 |        3 | Outline only (3 withheld)  | 1 bore exported                | Byte-identical  |
| Circuit pair     | Integrated deck       |        2 |        6 | Outline only (6 withheld)  | 1 bore exported                | Byte-identical  |
| Dust rally       | Integrated deck       |        3 |       12 | Outline only (12 withheld) | 1 bore exported                | Byte-identical  |
| Solo racer       | Integrated deck       |        1 |        4 | Outline only (4 withheld)  | 1 bore exported                | Byte-identical  |
| Dock compact 32  | Two detachable panels |        0 |       18 | Two independent panels     | Both sticks isolated (in + mm) | JSON round-trip |
| Dock wide 43     | Two detachable panels |        0 |       18 | Two independent panels     | Both sticks isolated (in + mm) | JSON round-trip |
| Home fighter 42  | Integrated deck       |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Home solo 17     | Integrated deck       |        1 |        5 | Outline only (5 withheld)  | 1 bore exported                | Byte-identical  |
| Room compact     | Integrated deck       |        1 |        8 | Outline only (8 withheld)  | 1 bore exported                | Byte-identical  |
| Open pedestal    | Integrated deck       |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Parlor table     | Integrated deck       |        2 |        8 | Outline only (8 withheld)  | 1 bore exported                | Byte-identical  |
| Wall bar         | Integrated deck       |        1 |        8 | Outline only (8 withheld)  | 1 bore exported                | Byte-identical  |
| Slim tower       | Integrated deck       |        2 |       12 | Outline only (12 withheld) | 1 bore exported                | Byte-identical  |
| Wide 43          | Integrated deck       |        4 |       32 | Outline only (32 withheld) | 1 bore exported                | Byte-identical  |
| Counter duo      | Removable deck        |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Studio 27        | Integrated deck       |        2 |       20 | Outline only (20 withheld) | 1 bore exported                | Byte-identical  |
| Crosscurrents    | Removable deck        |        2 |        8 | Outline only (8 withheld)  | 1 bore exported                | Byte-identical  |
| Gravity lane     | Removable deck        |        1 |        2 | Outline only (2 withheld)  | 1 bore exported                | Byte-identical  |
| Mint arcade      | Integrated deck       |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Wall ribbon      | Integrated deck       |        1 |        8 | Outline only (8 withheld)  | 1 bore exported                | Byte-identical  |
| Lift-off duo     | Removable deck        |        2 |       16 | Outline only (16 withheld) | 1 bore exported                | Byte-identical  |
| Slipstream seat  | Integrated deck       |        1 |        3 | Outline only (3 withheld)  | 1 bore exported                | Byte-identical  |
| Beacon pair      | Integrated deck       |        2 |        6 | Outline only (6 withheld)  | 1 bore exported                | Byte-identical  |
| Long roll        | Integrated deck       |        1 |        4 | Outline only (4 withheld)  | 1 bore exported                | Byte-identical  |
| Counterspin      | Integrated deck       |        2 |        8 | Outline only (8 withheld)  | 1 bore exported                | Byte-identical  |

## Reproduce

Run `npm run build:editor` and `node scripts/machining-deck-audit.mts --check`. To regenerate this report, run `node scripts/machining-deck-audit.mts` and review the diff.
