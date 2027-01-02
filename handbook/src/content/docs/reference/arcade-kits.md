---
title: "Arcade kit inventories"
description: "Check the contents of a Happ kit, scale a four-player parts list and compare working and decorative coin doors before buying."
sidebar:
  order: 8.5
---

Open [Budget](../../studio/budget/) to plan with a kit. Choose the Happ preset to price one packaged purchase or the four-player plan to price components individually. Check the supplier's current packing list and enter your own quote. The sources below were reviewed on December 26, 2026.

## Happ 60-in-1 bundle

[DIY Arcade's Yellow/Red kit](https://diyarcade.com/collections/all-diy-arcade/products/ultimate-60-in-1-happ-kit-yellow-red) supplies the following parts per package. The preset divides the controls between two players.

| Group | Contents |
| --- | --- |
| Player controls | 2 Happ joysticks, 12 action buttons and 2 white start buttons marked P1 and P2 |
| Extras | 2 black buttons and 10 button microswitches |
| Electronics | 1 JAMMA game board, 1 harness and 1 power supply |
| Audio and cooling | 1 amplifier, 2 speakers, 2 grilles and 1 fan |
| Cabinet hardware | 4 board feet, 1 cam lock and 1 coin mechanism |

**Check the switches.** The listing names 16 buttons in all and only 10 microswitches. Find out which buttons arrive with switches fitted. Add extra switches only after checking the shortfall.

Budget separately for a power cord, the cabinet and a vertical display. Check the board's CGA or VGA output against your display input. Include any required adapter. The cabinet and display can already appear in your design rows.

Changing the number of players changes the plan. The supplier keeps the same contents per package. Removing an unwanted part from your build has no effect on the package price. Check board support, player labels and available inputs before using multiple kits together.

## Four-player parts plan

This example combines individual products from several suppliers. Arcade Builders chose the quantities. You can change them to match your own layout.

| Component | Four players | Two players |
| --- | ---: | ---: |
| [Competition joysticks](https://www.monsterarcades.com/product-page/happ-competition-joysticks) | 4 | 2 |
| [Action buttons](https://www.monsterarcades.com/product-page/happ-buttons) | 24 | 12 |
| [Start buttons](https://www.monsterarcades.com/product-page/player-1-4-buttons) | 4 | 2 |
| [I-PAC4 encoder](https://www.ultimarc.com/control-interfaces/i-pacs/i-pac4-board/) | 1 | 1 |
| [Board mounting sets](https://www.monsterarcades.com/product-page/pcb-hold-down-feet) | 1 | 1 |

Each player needs one stick, six action buttons and one start button in this example. The optional two spare buttons and one coin door stay fixed. The mounting set includes four feet and four screws. Check how many additional switches you need, even if the answer is zero.

Quote one wiring set for the whole layout. Check lengths and terminal sizes against the actual controls when reducing the player count. [Monster Arcades cabinet parts](https://www.monsterarcades.com/cabinet-parts) include wire and connectors. Its [two-player JAMMA harness](https://www.monsterarcades.com/product-page/jamma-harness-w-optional-5th-fire-button) uses a board edge connector. Verify the encoder's connections before choosing a harness.

## Coin mechanism or door?

- **Mechanism only.** The DIY Arcade kit lists one mechanism. Check whether you also need a door, holder and collection box.
- **Working door.** [Suzo Happ 40-0055-00](https://na.suzohapp.com/products/coin_doors/40-0055-00) has two entries. The working example uses the [US quarter configuration](https://www.arcaderenovations.com/suzo-happ-double-entry-arcade-coin-door-with-coin-mechs.html). Verify both mechanisms on your quote before adding any separately.
- **Decorative door.** The [HAPP false door](https://www.monsterarcades.com/product-page/happ-false-coin-door) lacks a coin mechanism and its holder. For a free-play cabinet, decide separately how players start a game.

Swapping these parts in Budget leaves the drawing unchanged. Check the [mounting and access requirements](https://github.com/zevarix/arcade-builders/issues/276) for the chosen door, including hinge travel and space to empty a collection box.

## Confirm compatibility

Match the exact model and revision against [hardware profiles](../hardware-profiles/) and the [hardware research register](https://github.com/zevarix/arcade-builders/issues/16). Measure the delivered part before cutting. A shared brand name alone cannot establish a hole size or plate pattern.

For switches, sticks and encoders, check the [wiring guide](../../build/wiring/) and the chosen board's documentation. If you substitute a GP2040-CE board, follow the [pin assignment work](https://github.com/zevarix/arcade-builders/issues/316). The inventory assigns no pins.

## Kit credits and SKU verification in Procurement Studio

When a kit plan feeds [Budget and the shopping list](../../studio/budget/#compare-shopping-plans-and-reconcile-baskets), remaining-pack accounting follows strict evidence boundaries:

- **Matched included components credit once:** A kit row marked **Included** with a confirmed per-bundle count and a compatible **Counts toward** match subtracts its bundle supply from the matching design requirement once (leaving only uncovered extra units to round into packs).
- **Unknown kit contents give zero credit:** Any kit component marked **Unknown** or missing an included quantity (such as unconfirmed microswitches or wiring leads) applies **zero kit credit** and raises a review hold so missing parts are never silently assumed covered.
- **Exact SKU, options and seller verification:** Curated kit inventories and catalog references never invent live prices, live stock, included add-ons or mechanical fit. Confirm the exact SKU, color or shaft option, terminal width (`.110"`, `.187"` or `.250"`), paid add-ons and shipping charges directly on the seller's live listing before recording a manual order.

