---
title: "Panel and mounting clearances"
description: "Check hole, flange, nut, plate and depth separately."
sidebar:
  order: 3
---

A top panel has at least three distinct geometric problems: the holes through the material, the envelopes above the surface, and the components below it. The editor models visible circular envelopes and known circular primary openings, plus explicitly measured mounting holes and slots, blind recesses, pockets, underside footprints and oriented plates. Actual installations still require independent physical inspection. Missing measurements remain unknown.

![Original conceptual section through a button and lever](../../../assets/diagrams/panel-section.svg)

## Measure the complete stack

Include the wood, metal, artwork, acrylic and any adhesive layers. The sum is the effective thickness the hardware must clamp around. Obtain the actual fastener and retaining nut or clip, and check that it has sufficient engagement.

A button nominally sized for a 30 mm opening may have a 36 mm retaining nut. Two 33 mm flanges spaced 34 mm apart appear to clear from above, but two 36 mm nuts will interfere by 2 mm if they occupy the same plane. This is an illustrative calculation, not a universal specification.

## Joystick installation

A bottom-mounted lever may need a recess to achieve the desired height. Locate the plate holes from the actual drawing or physical plate; the circular shaft opening is not the bolt pattern. A top-mounted plate generally needs a flush recess or cover so its hardware does not interfere with the hand.

Work out the remaining thickness after routing. A shallow recess that is structurally sound for one material may not be appropriate for another. Test in scrap of the same material and never rely on screws that can penetrate the playing surface.

Before routing or cutting the final panel, use the [CNC and laser preparation guide](../cnc-and-laser-preparation/) to identify the operation, actual stock, reference face and representative test-cut coupon. A hardware outline is not a cut contour.

## Service clearance

Account for the joystick at maximum movement, switch bodies, wire terminals, cable bends, wall cleats, PCB standoffs and removable bottom. Test with the actual parts installed before finishing the enclosure.

Further reading: Slagcoin's [mounting and layering guide](https://www.slagcoin.com/joystick/mounting_layering.html) includes useful historic panel-thickness and height examples. Verify them against current manufacturer specifications rather than importing them as guaranteed tolerances.
