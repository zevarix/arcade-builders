---
title: "Choose joystick and button hardware"
description: "Choose by fit, feel, game type and actual model drawings."
sidebar:
  order: 1
---

Start with the games you play and the space inside your panel. For current product information, check [Sanwa](https://www.sanwa-d.co.jp/product/index.html), [Seimitsu](https://seimitsu.co.jp/) and [Industrias Lorenzo](https://www.industrias-lorenzo.com/en/8-joysticks).

For older Happ controls, use the illustrated [Suzo-Happ parts guide](../../reference/suzo-happ/) to compare joystick plates, pushbuttons and trackball kits. For other models, see the [archived 2007–2008 Suzo-Happ amusement catalog](https://archive.org/details/suzo-happ-2007-2008-amusement-catalog). Match the part number and mounting plate to the hardware in hand. A familiar product name alone cannot confirm that a replacement will fit.

## Will a replacement fit?

- **Replacing a button?** Compare [24 and 30 mm openings and panel limits](../../reference/arcade-button-hole-sizes/) for Qanba and GamerFinger. Check the tabs or nut underneath before choosing the replacement.
- **Changing a joystick?** Check [mounting plates and case depth](../../reference/joystick-mounting-plates/) for Ultimarc, Baolian and IST. Compare fastener centers, shaft opening and harness space separately.

## Joystick feel

A digital joystick activates discrete directional switches. Engage is the distance from neutral at which a direction registers; throw is the available mechanical travel before the movement stop. Tension, actuator, pivot and gate all affect the experience. A four-way gate or dedicated four-way joystick can suit games that should not accept diagonals; a fighting-game stick generally needs eight-way motion.

Japanese-style compact levers, American-style bat-top levers and Korean-style levers can feel very different. Choose a handle, resistance and return-to-neutral behavior you enjoy. Do not infer performance solely from a manufacturer or country.

## Measure a trackball or spinner

Choose the control, open **Choose hardware reference**, then select the opening or attachment that matches your part. The extra measurement fields use millimeters, even on an inch drawing. Keep a record of the part revision, instrument resolution, mounting face and cable route. Leave a section unchecked to keep its saved dimensions.

![The rear insert is left of the center and above it. Its blind bore starts at the underside.](../../../assets/diagrams/deck-inserts.svg)

### Transfer four insert centers

The [U-Trak drawing and installation instructions](https://www.ultimarc.com/trackballs-and-spinners/trackballs/u-trak/) give **81.32 mm** between adjacent centers. Spacing alone cannot locate the holes relative to the ball.

1. Orient the housing arrow toward the rear. Work from a top view. Mark the ball center as zero, with right and toward the player positive. For example, a point 12 mm left and 54 mm toward the rear has X = −12 and Y = −54. These example offsets are illustrative only.
2. Check **Add four measured blind inserts**. When mounts already exist, this option replaces the entire set. Enter four measured pairs clockwise, starting at the rear. Compare the four preview distances with the drawing. Verify each sign separately because mirrored points can have identical spacing.
3. Enter the bore for the actual brass insert. The housing holes are 5 mm. The panel instructions list 6 mm and ¼ inch, which converts to **6.35 mm**. Check the insert and a scrap sample before choosing. Measure blind depth upward from the underside and confirm screw engagement with the remaining stock.
4. Review warnings and apply the reference or cancel. The clearance drawing shows dashed blind bores and depths. Through-hole drawings omit them. The first measured mounting pattern promotes a version-two design to version three. Individual mounts remain editable.

### Keep the spinner opening separate

For a [SpinTrak](https://www.ultimarc.com/trackballs-and-spinners/spinners/spintrak/), **Add a measured spinner opening** takes the measured panel bore. Selecting another wheel or knob keeps that bore. The [accessory list](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/) identifies visible diameters. The older drawing labels do not establish a bore or a verified stack.

For either control, measure a rectangle that includes housing, moving parts, plugs and cable bends. Enter its width and depth, the rectangle center relative to the control, and the height below the underside. Enter zero for a centered axis. Check the enclosure and travel separately. Applying a reference with these measurements is one undoable edit.

## A part's physical contract

For each joystick, record the exact SKU, plate orientation, bolt positions, shaft opening, shaft height above the finished surface, deepest moving part and harness exit. For each button, record hole diameter, flange diameter, clip or nut dimensions, allowable panel thickness, total installed depth, terminal size and connector clearance.

| Mounting family | What to inspect |
| --- | --- |
| Snap-in buttons | Clip seating and allowable panel thickness |
| Screw-in buttons | Thread engagement and nut outside diameter |
| Long-body American-style buttons | Body length, switch and quick-disconnect clearance |
| Joystick with flat or stepped plate | Bolt pattern, recess depth and shaft protrusion |

These are purchasing checks, not interchangeable specifications. Compare the actual piece against its drawing when it arrives.

## Catalog identity and evidence boundaries

![A button model leads to two switch variants. The selected variant links to supplier offers and a private build record.](../../../assets/diagrams/catalog-identity-flow.svg)

Two IL PSL-L buttons can look identical from above. One comes bare and the other includes a Cherry D44X switch with .187″ tabs. Check the exact variant before comparing prices or ordering a harness. The diagram shows the difference schematically. Check the physical switch before making connections.

Arcade Builders keeps four records separate.

1. **Manufacturer part:** Identifies brand, family, model, official evidence records and explicit unresolved dimensions (for example, Sanwa `OBSF-30`, Industrias Lorenzo `PSL-L (A0211)` or a specific Brook board).
2. **Exact variant:** Keys every mechanical and electrical build by canonical ID — MPN, drawing revision, whether a microswitch is included or excluded, terminal type (`.110"`, `.187"`, `.250"`, `5-pin-jst-ph`, `20-pin-header`, `screw-terminal` or `solder-pad`), nominal opening and machining hold. Bare `il-psl-l-bare` stays separate from Cherry-fitted `il-psl-l-d44x-187`; ZF `R1` (`cherry-d44x-187`, `.187"`) stays separate from `V3` (`cherry-d44x-250`, `.250"`); full-size `brook-gen5-full` stays separate from solder-pad `brook-gen5-mini`.
3. **Curated supplier offers:** Multiple stores (Focus Attack, Retro Arcade Crafts, Brook Official Store) can link to one exact canonical `variantId` while recording `selectedOptions`, dated offline `catalog-public` price snapshots, availability (`in-stock`, `sold-out`, `unverified`, `discontinued`) and whether each accessory is `default-included`, `paid-addon` or `sold-separately`. Lookups stay strictly offline with no live scraping, tracking parameters or automatic carts.
4. **Local build records (separate from the catalog):** Your caliper readings, scrap tests and `Sample JSON` stay in **Builder Measurements** without altering catalog records. Your personal vendor quotes (`private-quote`), custom sellers and orders stay in **Private Quotes & Orders** and remain excluded from shared project exports unless you opt in.

## Brook Gen-5 fighting board series

Keep each Brook Gen-5 model isolated — never transfer console lists, mounting drawings or connector assumptions between models. No Brook board bundles a wiring harness or USB cable, all physical host trials remain **not tested**, and Brook Fighting Board Center firmware updates require Windows or macOS with Google Chrome (Linux and mobile browsers are unsupported).

| Board variant | Size and connections | Vendor-claimed hosts and model caveats |
| --- | --- | --- |
| `brook-gen5-full` | 96.01 × 45.01 mm, 33 g; 20-pin header, screw blocks, 4-pin JST PH, USB-B | PS5, PS4, Switch 2, Switch, PC (XInput). **Only** model linked to `gen-5-layout.png`; verify mounting centers physically and enable PS5 USB communication mode. |
| `brook-gen5-mini` | 40.64 × 40.64 mm, 4 g; solder pads only | PS5, PS4, Switch 2, Switch, PC (XInput). Requires soldering or a breakout board; PS5 Bluetooth must be turned off unless an optional Bluetooth module is installed. |
| `brook-gen5x-full` | 96.01 × 45.01 mm, 33 g; 20-pin header, screw blocks, 4-pin JST PH, USB-B | PS5, Xbox Series X\|S, Switch 2, Switch, PC (XInput). Excludes PS4 and Steam Deck; does **not** inherit `gen-5-layout.png`. |
| `brook-gen5x-mini` | 40.64 × 40.64 mm, 4 g; solder pads only | PS5, Xbox Series X\|S, Switch 2, Switch, PC (XInput). Requires soldering/breakout and PS5 Bluetooth off (or optional BT module); excludes PS4. |
| `brook-gen5w-full` | 96.01 × 45.01 mm, 33 g; 20-pin header, 4-pin JST PH, USB-B, JST 2.0 mm battery, antenna | Wireless + wired for PS5, PC and Steam Deck only (excludes PS4, Xbox Series X\|S, Switch and Switch 2). **Preserved battery conflict:** hero copy mentions an included battery while the spec table omits it and the FAQ specifies a separate 3.7 V (≥ 1800 mAh) JST 2.0 mm lithium battery (check polarity) or 18650 holder. |

The standalone [Brook Fighting Board Cable](https://store.brookgaming.com/products/fighting-board-cable) (`brook-fighting-board-cable`) supplies 20-pin and 4-pin `.110"` harnesses for full-size headers only. It does not crimp onto `.187"` American switches or plug directly into Mini solder pads.

## Fight-stick reference fit assumptions

Five editable reference layouts in the [example gallery](../../../examples/) illustrate common hardware stacks. Every example is an independent digital starting point — never an exact commercial replica or a qualified drilling template:

- **American arcade (`american-fight-stick`):** 18 × 12 × 0.75 in wood/composite panel inside the IL `PSL-L` (`il-a0211`) and `PSL-L/CV` (`il-a0213`) 1–25 mm range, 28.5 mm M28 openings (distinct from Suzo-Happ 28.575 mm), `.187"` Cherry D44X (`R1`) switch notes and discrete wire termination into screw blocks. IL `A03442` PDF p. 2 has a right half-span discrepancy, so verify lever holes on the actual plate.
- **Japanese snap-in (`japanese-fight-stick`):** Reuses the neon six-button `fight-stick` layout on a 0.125 in (3.175 mm) panel with Sanwa `OBSF-30` and `OBSF-24` `.110"` profiles (≤ 3.9 mm max; minimum thickness and flange unstated). Substituting Seimitsu `PS-14-G` (1.2–3.0 mm max) requires a thinner plate or threaded `PS-14-GN` / `PS-14-DN`.
- **Korean grommet lever (`korean-fight-stick`):** 17 × 11 × 0.125 in deck pairing Crown `SDB-203-30` actions (English 10 mm vs Korean 16 mm thickness conflict keeps allowed stack **unknown**) with a 35 mm illustrative IST `Alpha 49S` opening (Crown `CWL-309MJ` specifies a 4.90 mm collar height with no opening diameter). Mating four `.187"` lever switches to a 5-pin cable requires a lever-only `.187"`-to-5-pin conversion harness (`fa-187-to-5pin-lever-adapter`).
- **Leverless (`leverless-fight-stick`):** 16 × 9 × 0.125 in layout with independent **Directions** (three 24 mm movement buttons + 30 mm thumb Up/Jump) and **Actions** (eight 24 mm buttons) groups so changing actions never shifts directions. Plan a 5-pin-to-leverless directional harness or screw-terminal wiring, and verify SOCD behavior in firmware.
- **Hybrid (`hybrid-fight-stick`):** 18 × 11.5 × 0.125 in deck combining `.110"` 30 mm Qanba Gravity KS actions (30.2 mm measured opening inside 30.0–30.5 mm, 1–5 mm panel) and 24 mm Sanwa auxiliaries with `.187"` IL `PSL-L` Start/Coin buttons. A 0.125 in plate sits inside the thickness overlap of all three families, whereas a 0.75 in wood top requires underside pockets; plan mixed `.110"`/`.187"` wiring and check deeper under-panel clearance under the long-stem rear row.

The [manufacturer hardware profiles](../../reference/hardware-profiles/) contain our manufacturer-documented dimensional records, including documented snap-in thickness limits. They remain physically untested.

See [clearance examples](../panel-and-mounting/) and the [hardware sources](../../reference/sources/). For historical terminology and measurements, Slagcoin's [component anatomy](https://www.slagcoin.com/joystick/joystick_components.html) and [Paik4Life FAQ archive](https://archive.supercombo.gg/t/the-sanwa-and-seimitsu-faq/18028) remain useful reading.
