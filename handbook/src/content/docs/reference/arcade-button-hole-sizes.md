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

| Button | Hole Ø | Panel |
| --- | --- | --- |
| KS 24 | 24–24.5 | 1–5 |
| KS 30 | 30–30.5 | 1–5 |
| LX Clear 30 | 30–32 | 1–13 |
| [Clear 30 screw-in](https://www.qanba.com/products/qanba-gravity-clear-30mm-mechanical-pushbutton) | 30–32 | 1–13 |

The flange is the visible rim that sits on the panel. The **KS 24** has a 27.2 mm rim. The **KS 30** and **LX Clear 30** both have a 33.6 mm rim. Look underneath to tell them apart. The KS snaps in with flexible tabs. The LX has a threaded barrel and nut.

**Will either fit ¾ in plywood?** A full ¾ in is 19.05 mm. That exceeds both published thickness ranges. Measure your actual stock and choose a compatible mounting arrangement before cutting. A wider opening cannot make the panel thinner.

Keep the [Gravity KT](https://www.qanba.com/products/gravity-kt) separate. Its 30 mm drawing labels a 28.9 mm body and 33.6 mm rim. Neither number specifies the opening. Verify the KT mounting limits for your version. The KT 24 listing photos do not establish its mounting dimensions.

## GamerFinger HBFS G3

Check the fixing as well as the diameter. GamerFinger calls the snap-in version **Buckle**. These figures come from the Black listings linked below. A dash means the listing gives no panel range.

| Exact G3 version | Hole Ø (mm) | Panel (mm) |
| --- | --- | --- |
| [24 Buckle](https://shop.gamerfinger.com/product/hbfs-24-g3-black/) | 24 | — |
| [24 Screw](https://shop.gamerfinger.com/product/hbfs-24-g3-black-screw/) | 24 | 1–10 |
| [30 Buckle](https://shop.gamerfinger.com/product/hbfs-30-g3-black/) | 30 | 2–4 |
| [30 Screw](https://shop.gamerfinger.com/product/hbfs-30-g3-black-screw/) | 30 | — |

These exact named references are available in the Studio button-reference picker; see the [hardware profile reference](../hardware-profiles/) for the evidence and remaining dimensional gaps.

For example, a 5 mm panel is too thick for the HBFS-30-G3-BUCKLE Black. The published 1–10 mm range belongs to the **24 mm screw-in**. Check the specific 30 mm screw-in before ordering it as a replacement.

## How much room goes under a button?

The **seat** is the underside of the rim where it touches the panel. The Qanba Gravity KS 30 drawing gives **28.3 mm from the seat to the bare terminal tips**. On a flat, uninterrupted 3 mm panel, those tips extend **25.3 mm below the panel**. The KS 24 starts at 26.5 mm from the seat, giving 23.5 mm below the same panel.

![Section of a KS 30 example showing 28.3 mm from the seat to the tab tips, including 3 mm of panel and 25.3 mm below it](../../../assets/diagrams/button-terminal-depth.svg)

A 26 mm cavity would leave just **0.7 mm** beyond the bare KS 30 tabs. Fit the actual connectors, route the wires and check the lid throughout its travel. For a stepped panel, measure to the nearest obstruction from the same starting surface.

The [Ultimarc GoldLeaf description](https://www.ultimarc.com/arcade/buttons/goldleaf-pushbuttons/) illustrates another trap. Its 10 mm depth applies to the moving part. The threaded body, terminals and attached wiring also need room. The maker lists panels up to 19 mm thick.

## Reading a Baolian button drawing

Find your part number in the sheet’s ordering table before using its drawing.

- **[Round-Locking III](https://www.bao-lian.com/wp-content/uploads/2026/06/30加强型卡式按钮Ⅲ-规格书.pdf#page=4)** covers 10113900–10113913. The flange is 32.8 mm across. The 38.3 mm span is across the free clips. Depth to bare tabs is 26.4 mm from the seat, compared with 33.82 mm overall (rev. 1.1, 2021-10-13).
- **[24 Strengthened Round](https://www.bao-lian.com/wp-content/uploads/2016/05/24型加强圆按即插按钮-规格书.pdf#page=4)** covers 10109006–10109009. The flange is 27.6 mm across. The thread is M24 × 2.
- **[28 Round Convexity](https://www.bao-lian.com/wp-content/uploads/2016/05/新凸型豪华即插按钮-规格书.pdf#page=4)** covers 10103010–10103013. The flange is 34.2 mm across. The thread is M28 × 1.5.

Both threaded models carry the “plug-in” name. PDF page 5 of each sheet shows the retaining nut (rev. 1.0, 2018-08-28). Confirm the opening size from a mounting specification. A free clip span or thread designation alone cannot establish it.

## Crown 203 buttons

A **CWB 203 C** and an **SDB-203C** take different openings. The threaded CWB drawing shows 27.5 mm. The Cherry SDB drawing shows 30 mm. For the snap-in CWB 203 A, keep your measured opening until you can confirm a cutout.

**Will an SDB-203 fit a 12 mm panel?** A 30 mm hole meets the stated opening size, but 12 mm falls between the two conflicting limits on the [manufacturer sheets](../sources/#crown-203-drawings). The same conflict applies to the SDB-203C. Try the exact button in scrap with your overlay and finish. Check that the clips spring fully open or the nut engages securely, then connect the wires and check clearance before cutting the deck.

## Check your layout

Start with the [manufacturer profiles](../hardware-profiles/) to see which references the studio supports. The Baolian records in the catalog preserve an unspecified opening and the matched ordering codes; guide comparisons remain partial references. Check hole size, rim spacing and underside clearance independently, then try a [test piece with the same layers](../../build/panel-and-mounting/). For older American buttons, see the [Suzo-Happ identification guide](../suzo-happ/#competition-pushbutton).

[Sources and unresolved specifications](../sources/#button-and-joystick-fit) · Reviewed December 16, 2026 · Physical fit untested.
