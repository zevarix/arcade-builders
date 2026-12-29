# Hardware Machining I · Cabinet audit

**All 51 presets were opened and round-tripped.** The default geometry and the reversible panel tests below are separate. The tests establish software behavior only. All 451 physical checks remain open.

## What each preset provides

- 48 presets describe 550 visible controls across 96 player stations. Their panel coordinates include each station’s rotation. A visible diameter does not establish a bore. These presets need measured openings and a controller panel before machining.

- Three presets have two detachable panels each. Their six panels contain 54 planned openings and no linked hardware profiles. The manually dimensioned bores still require measurement. A zero in Hardware pins means no saved catalog match.

## What the audit exercises

1. For each dock, edit both sticks in succession on a temporary cabinet copy. Repeated control IDs must remain independent. Check the other slot after each application, reject the earlier workshop record and reopen the edited cabinet JSON.

2. Compare a Seimitsu LS-32 SE and PS-14-G on the first panel, and an LS-32-01 SS and PS-14-D on the second. The comparison must leave all opening sizes and saved designs intact. These choices exercise variant handling and do not identify installed hardware.

3. The test inputs use an offset round recess on the first panel and a rounded rectangular pocket on the second. With 0.75 in of stock, the two test depths of 0.125 and 0.25 in leave 0.625 and 0.5 in respectively. Neither value implies adequate strength, cutter access or a verified clamp path.

4. In a second run, explicitly load each preset with the starter fight stick as its separate controller snapshot. Apply the round test recess, reopen the cabinet, restore the original panel and require byte-identical cabinet JSON. The example panel does not supply measurements for the preset’s station controls.

| Preset           | Default layout        | Station controls | Planned bores | Hardware pins | Separate panel test |
| ---------------- | --------------------- | ---------------: | ------------: | ------------: | ------------------- |
| Midnight fighter | 2 players             |               14 |       Unknown |             0 | Restored            |
| Rolling 32       | 2 players             |               16 |       Unknown |             0 | Restored            |
| Arena duo        | 2 players             |                6 |       Unknown |             0 | Restored            |
| Triple apex      | 3 players             |                9 |       Unknown |             0 | Restored            |
| Maze runner      | 1 player              |                2 |       Unknown |             0 | Restored            |
| Sewer squad      | 4 players             |               16 |       Unknown |             0 | Restored            |
| Orbital pair     | 2 players             |               16 |       Unknown |             0 | Restored            |
| Twin dock        | Two detachable panels |                0 |            18 |             0 | Restored            |
| Star patrol      | 1 player              |                3 |       Unknown |             0 | Restored            |
| Girder climb     | 1 player              |                3 |       Unknown |             0 | Restored            |
| Horizon          | 1 player              |                8 |       Unknown |             0 | Restored            |
| Twin wings       | 2 players             |                6 |       Unknown |             0 | Restored            |
| Run circuit      | 2 players             |               16 |       Unknown |             0 | Restored            |
| Tournament blue  | 2 players             |               16 |       Unknown |             0 | Restored            |
| Combo breaker    | 2 players             |               16 |       Unknown |             0 | Restored            |
| Family rush      | 4 players             |               16 |       Unknown |             0 | Restored            |
| Fast break       | 4 players             |               20 |       Unknown |             0 | Restored            |
| Six across       | 6 players             |               30 |       Unknown |             0 | Restored            |
| Dungeon party    | 4 players             |               16 |       Unknown |             0 | Restored            |
| Porcelain twin   | 2 players             |               20 |       Unknown |             0 | Restored            |
| Blue canopy      | 2 players             |               20 |       Unknown |             0 | Restored            |
| Redline HD       | 2 players             |               20 |       Unknown |             0 | Restored            |
| Four across      | 2 players             |               12 |       Unknown |             0 | Restored            |
| Fairway          | 1 player              |                4 |       Unknown |             0 | Restored            |
| Garden mini      | 1 player              |                4 |       Unknown |             0 | Restored            |
| Vector dial      | 1 player              |                4 |       Unknown |             0 | Restored            |
| Signal storm     | 1 player              |                3 |       Unknown |             0 | Restored            |
| Circuit pair     | 2 players             |                6 |       Unknown |             0 | Restored            |
| Dust rally       | 3 players             |               12 |       Unknown |             0 | Restored            |
| Solo racer       | 1 player              |                4 |       Unknown |             0 | Restored            |
| Dock compact 32  | Two detachable panels |                0 |            18 |             0 | Restored            |
| Dock wide 43     | Two detachable panels |                0 |            18 |             0 | Restored            |
| Home fighter 42  | 2 players             |               16 |       Unknown |             0 | Restored            |
| Home solo 17     | 1 player              |                5 |       Unknown |             0 | Restored            |
| Room compact     | 1 player              |                8 |       Unknown |             0 | Restored            |
| Open pedestal    | 2 players             |               16 |       Unknown |             0 | Restored            |
| Parlor table     | 2 players             |                8 |       Unknown |             0 | Restored            |
| Wall bar         | 1 player              |                8 |       Unknown |             0 | Restored            |
| Slim tower       | 2 players             |               12 |       Unknown |             0 | Restored            |
| Wide 43          | 4 players             |               32 |       Unknown |             0 | Restored            |
| Counter duo      | 2 players             |               16 |       Unknown |             0 | Restored            |
| Studio 27        | 2 players             |               20 |       Unknown |             0 | Restored            |
| Crosscurrents    | 2 players             |                8 |       Unknown |             0 | Restored            |
| Gravity lane     | 1 player              |                2 |       Unknown |             0 | Restored            |
| Mint arcade      | 2 players             |               16 |       Unknown |             0 | Restored            |
| Wall ribbon      | 1 player              |                8 |       Unknown |             0 | Restored            |
| Lift-off duo     | 2 players             |               16 |       Unknown |             0 | Restored            |
| Slipstream seat  | 1 player              |                3 |       Unknown |             0 | Restored            |
| Beacon pair      | 2 players             |                6 |       Unknown |             0 | Restored            |
| Long roll        | 1 player              |                4 |       Unknown |             0 | Restored            |
| Counterspin      | 2 players             |                8 |       Unknown |             0 | Restored            |

## Reproduce

Run `npm run build:editor` and `node scripts/machining-audit.mts --check`. To regenerate this report, run `node scripts/machining-audit.mts` and review the change.
