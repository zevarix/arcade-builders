---
title: "Example: a first portable stick"
description: "A staged, illustrative build and verification checklist."
sidebar:
  order: 9
---

This is an original example plan for one portable six-button controller, not a verified product blueprint. Start with an 18 × 12 inch top-panel concept and a nominal 3/4 inch material. The final dimensions depend on your chosen hardware, actual plywood thickness and joinery.

## Bill of materials to verify

| Item | Qty | Verify before buying |
| --- | ---: | --- |
| Digital joystick | 1 | Mounting plate, shaft height, body depth, gate |
| Action buttons | 6 | Hole, flange, retaining method, thickness |
| Auxiliary buttons | 2 | Start/Coin or equivalent roles |
| USB encoder and cable | 1 set | Host compatibility, input count, connectors |
| Top, sides and removable bottom | 1 set | Actual dimensions, joint and fit |
| Mounting hardware and wire | As needed | Exact fasteners, insulated terminals, strain relief |
| Finish and feet | As needed | Material compatibility and stability |

Choose real components before turning the example into a cut list. A simple board with 12 switch inputs could accommodate four joystick directions, six action buttons and two auxiliary buttons, provided its documented input mapping and platform support match your needs.

## Acceptance sequence

- [ ] Save the JSON design and check layout comfort on a full-size paper or cardboard mockup.
- [ ] Verify exact holes, plate bolt pattern, nut clearance and depth on scrap.
- [ ] Dry-fit every control, the base, encoder, cables and supports.
- [ ] Confirm the finished enclosure sits stably and has no exposed sharp edges.
- [ ] Test all inputs before final assembly and again with the bottom attached.
- [ ] Disconnect and reconnect the controller, checking mapping and player assignment.
- [ ] Record final dimensions and revised JSON; label the wiring and keep spare hardware.

This checklist draws on the staged-build approach in [Slagcoin's detailed example](https://www.slagcoin.com/joystick/example2.html) and [other build examples](https://www.slagcoin.com/joystick/example3.html). We have not reproduced their dimensions or artwork. A real build must pass its own physical checks.
