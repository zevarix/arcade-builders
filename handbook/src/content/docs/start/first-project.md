---
title: "Your first project"
description: "From idea to a portable controller prototype."
sidebar:
  order: 1
---

A portable arcade stick makes a good first project because you can test the controls, ergonomics and wiring before designing a cabinet around them.

## Decide what you want to play

List your target systems and games. Decide whether you need four-way directions, eight-way diagonals, six action buttons, eight buttons, or additional inputs. Write down the exact platform you will connect to; a USB connector alone does not guarantee console support.

## Design a top panel

Open the [controller studio](../../../). A fresh browser starts with an 18 × 12 inch fight stick. The cyan buttons are light, medium and heavy punches (LP, MP, HP). The pink buttons are the matching kicks (LK, MK, HK).

If you see your previous design, the studio restored your local draft. To try the starter without disturbing that draft, open the studio in a private window. To replace the draft, back it up first, then choose **File → Reset design → Restore default example** and confirm with **Restore default layout**.

1. Choose inches or millimeters in the status bar. Open **Panel** and enter the width, depth and thickness of the top piece. Check the corner radius. The starter control sizes are provisional.
2. Click the cyan **LP** button. The 3D view highlights the selected button. Change its position in **Selected**, then switch to **2D** to drag it on the drawing. Use **Edit → Undo** to reverse the change.
3. With LP selected, open **Groups → + Group**. Name the group **Actions**. Button 1 is already a member. Check Button 2 through Button 6. Leave the joystick, Coin and Start unchecked.
4. Choose **Layout**, preview **Curved** and compare it with your original positions. Cancel to keep the original or apply the layout if it fits. Drag any member to move the six buttons together. See [groups and presets](../../studio/groups-and-layouts/).
5. Open **Artwork** to change the diagonal bands. The palette under **Panel → Workspace** changes the editor colors and leaves your fight stick alone.
6. Use **File → Projects** to save a named revision. For a backup on another device, choose **File → Save JSON** or **Export → Project archive** if you added an image. [See what each export contains](../../studio/saving-and-exporting/).

For a cardboard mockup, choose **Export → Actual-size PDF** and check the printed scale before trying your grip. Leave room for your hands, fasteners, case walls and the cable exit. The PDF build plan has a scaled overview and measurements. A screenshot cannot establish physical size.

## Buy and measure a small set of parts

Before committing to a production panel, obtain the exact joystick, buttons, connector and encoder you intend to use. Measure the actual flange, required opening, installed depth and mounting plate. Verify the board's connector and input documentation.

## Build in stages

Make a scrap panel with one button and joystick opening first. Build the enclosure only after the test panel works. Connect and test the electronics on a bench, then mount them in the case. Finish the wood before final installation where practical.

Use our [controller build checklist](../../build/first-controller/) to record which checks are complete. You can change the design as often as needed; keep a dated JSON backup whenever you reach a new build milestone.
