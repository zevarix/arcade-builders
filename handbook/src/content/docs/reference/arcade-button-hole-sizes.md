---
title: "Arcade button hole sizes and panel thickness"
description: "Compare Qanba Gravity and GamerFinger HBFS mounting holes, check snap-in and screw-in limits, and calculate depth below your control panel."
sidebar:
  label: "Button hole sizes"
  order: 7.1
---

**A 30 mm button can fit the hole and still fall out.** On a 6 mm panel with a 30 mm opening, a Qanba Gravity KS clip is outside its 1–5 mm range. The Gravity LX Clear screw-in accepts both measurements. You still need space to turn the nut and connect the wires.

Measure the opening across the panel and the thickness **where the clip or nut grips**. Include any overlay caught between the retaining surfaces. If the underside is recessed, [measure the local stack](../../build/panel-and-mounting/#measure-the-complete-stack).

## Qanba Gravity KS vs LX

The [KS drawing](https://www.qanba.com/products/qanba-gravity-30ks-button-clear-blue) and [LX Clear drawing](https://www.qanba.com/products/qanba-gravity-clear-30mm-mechanical-pushbutton-9) appear in the product images under **Button size**. All table dimensions are in millimeters. An opening range describes acceptable holes for that model. It does not pick a drill size for you.

| Button | Hole Ø | Panel | Flange Ø |
| --- | --- | --- | --- |
| KS 24 snap-in | 24–24.5 | 1–5 | 27.2 |
| KS 30 snap-in | 30–30.5 | 1–5 | 33.6 |
| LX Clear 30 screw-in | 30–32 | 1–13 | 33.6 |

The flange is the visible rim that sits on the panel. The KS 30 and LX Clear 30 have the same rim size. From underneath, check for flexible tabs on the KS or a threaded barrel and nut on the LX.

**Will either fit ¾ in plywood?** A full ¾ in is 19.05 mm. That exceeds both published thickness ranges. Measure your actual stock and choose a compatible mounting arrangement before cutting. A wider opening cannot make the panel thinner.

Keep the [Gravity KT](https://www.qanba.com/products/gravity-kt) separate. Its 30 mm drawing labels a 28.9 mm body and 33.6 mm rim. Neither number specifies the opening. Verify the KT mounting limits for your version.

## GamerFinger HBFS G3

Check the fixing as well as the diameter. GamerFinger calls the snap-in version **Buckle**. These figures come from the Black listings linked below. A dash means the listing gives no panel range.

| Exact G3 version | Hole Ø (mm) | Panel (mm) |
| --- | --- | --- |
| [24 Buckle](https://shop.gamerfinger.com/product/hbfs-24-g3-black/) | 24 | — |
| [24 Screw](https://shop.gamerfinger.com/product/hbfs-24-g3-black-screw/) | 24 | 1–10 |
| [30 Buckle](https://shop.gamerfinger.com/product/hbfs-30-g3-black/) | 30 | 2–4 |
| [30 Screw](https://shop.gamerfinger.com/product/hbfs-30-g3-black-screw/) | 30 | — |

For example, a 5 mm panel is too thick for the HBFS-30-G3-BUCKLE Black. The published 1–10 mm range belongs to the **24 mm screw-in**. Check the specific 30 mm screw-in before ordering it as a replacement.

## How much room goes under a button?

The **seat** is the underside of the rim where it touches the panel. The Qanba Gravity KS 30 drawing gives **28.3 mm from the seat to the bare terminal tips**. On a flat, uninterrupted 3 mm panel, those tips extend **25.3 mm below the panel**. The KS 24 starts at 26.5 mm from the seat, giving 23.5 mm below the same panel.

![Section of a KS 30 example showing 28.3 mm from the seat to the tab tips, including 3 mm of panel and 25.3 mm below it](../../../assets/diagrams/button-terminal-depth.svg)

A 26 mm cavity would leave just **0.7 mm** beyond the bare KS 30 tabs. Fit the actual connectors, route the wires and check the lid throughout its travel. For a stepped panel, measure to the nearest obstruction from the same starting surface.

The [Ultimarc GoldLeaf description](https://www.ultimarc.com/arcade/buttons/goldleaf-pushbuttons/) illustrates another trap. Its 10 mm depth applies to the moving part. The threaded body, terminals and attached wiring also need room. The maker lists panels up to 19 mm thick.

## Reading a Baolian button drawing

Match the part number on the ordering page of the sheet before using its drawing. Here are three examples with dimensions in millimeters.

| Model and drawing | Flange Ø | Feature to check |
| --- | --- | --- |
| [Round-Locking III](https://www.bao-lian.com/wp-content/uploads/2026/06/30加强型卡式按钮Ⅲ-规格书.pdf#page=4), 10113900–10113913 | 32.8 | 38.3 spans the free clips |
| [24 Strengthened Round](https://www.bao-lian.com/wp-content/uploads/2016/05/24型加强圆按即插按钮-规格书.pdf#page=4), 10109006–10109009 | 27.6 | M24 × 2 thread and nut |
| [28 Round Convexity](https://www.bao-lian.com/wp-content/uploads/2016/05/新凸型豪华即插按钮-规格书.pdf#page=4), 10103010–10103013 | 34.2 | M28 × 1.5 thread and nut |

The first sheet (rev. 1.1, 2021-10-13) shows **26.4 mm** from the seat to bare tabs and **33.82 mm** overall. The other two sheets (rev. 1.0, 2018-08-28) show the nuts on PDF page 5 despite the “plug-in” name. Get an explicit opening specification before using a clip span or thread diameter to plan a hole.

## Check your layout

Start with the [manufacturer profiles](../hardware-profiles/) to see which references the studio supports. The comparisons here are separate from that catalog. Check hole size, rim spacing and underside clearance independently, then try a [test piece with the same layers](../../build/panel-and-mounting/). For older American buttons, see the [Suzo-Happ identification guide](../suzo-happ/#competition-pushbutton).

[Sources and unresolved specifications](../sources/#button-and-joystick-fit) · Reviewed December 16, 2026 · Physical fit untested.
