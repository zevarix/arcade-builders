---
title: "Displays, cooling and audio"
description: "Design around actual device dimensions and manuals."
sidebar:
  order: 2
---

Select a display by its outside dimensions, mounting pattern, weight, inputs and the games you intend to play. Read the exact device manual for required ventilation and mounting orientation. A computer monitor is not automatically suitable for a closed box.

## Place the display

In the [studio](../../../), open **Cabinet → Equipment**. Choose **Add display** for blank measurements. To see an example first, start with **File → New cabinet → Use worked example**, then choose **Equipment → Try worked example**. The sample fits the example shell and leaves hardware evidence unknown.

If you already entered equipment settings, you can cancel before the example replaces the measurement source. Loading it keeps the required gap, tolerance and previous measurement record. Check the new dimensions before recording them again.

![A display tilted 10 degrees toward the rear with a mounting datum behind its face and an arrow showing the bezel pulling toward the player](../../../assets/diagrams/display-tilt.svg)

1. Measure the housing width, height and depth. A screen diagonal alone gives none of these. Locate the center of its front face from the outside left, rear and floor. The example uses 19.25, 10 and 49 inches respectively.
2. Enter **Tilt** in degrees. A positive value leans the top back. Enter 0 for vertical. Choose **Side** to inspect the angle and **Front** to check the illuminated rectangle against the bezel.
3. Under **Illuminated area**, enter the image dimensions and offsets from the housing face center. In the example a 31 × 17.5 inch image sits inside a 31.5 × 18 inch opening with ¼ inch on each edge.
4. Expand **Mount datum** and measure right, up and behind the tilted face. Measure the bracket and the spaces for plugs, cables, buttons, vents and tools from that same reference. Use a negative **Behind face** for space toward the player. Record the model, mass in kilograms and mounting evidence separately. The editor does not infer a hole pattern.
5. Use **Look inside** to see through the shell. **Show spaces** reveals the datum, service spaces and bay outline. Hiding a component only affects the view.

## Inspect equipment in 3D

Choose **Cutaway** beside the camera controls. The near side and closed panels move out of the way, and the control deck fades. This is the same temporary view as **Equipment → Look inside**. Select **Cutaway** again to restore the shell. The view leaves your saved surfaces, measurements and undo history unchanged.

Click or tap a housing, screen, bezel, marquee, controller board or device to reach its fields. Use **Show spaces** under **Equipment** to inspect a measured service area. Dragging rotates the cabinet. If a part is hidden behind another, rotate to a clearer angle or choose **Hide in view** on the nearer device.

For keyboard access, open **Equipment** and use **Display**, **Bezel**, **Marquee** or **Devices**. Under **Devices**, expand the numbered device or choose **Edit board**. Use the camera arrow keys to rotate with the 3D view focused.

## Check removal and exchange

- **Bezel** follows the display tilt. Locate both the outside frame and the opening relative to the display center. Set the face gap, thickness, retention and removal distance. Drag **Removal** to pull the frame straight out.
- **Marquee** keeps one bay and separate **Printed** and **Screen** inserts. Switching inserts retains the other measurements. Both start centered at the bay face. Power and air depths share the space behind the insert. Measure any additional separation your installation requires.
- **Devices** adds a soundbar, computer, power supply, fan, filter or another component with its own name, housing and service space. These are rectangular planning volumes. Use **Add RP2040 board** for [a board fixed to the shell](../../build/board-mounting/#mount-a-board-directly-in-a-cabinet), including its standoffs, plug, cable bend and removal space.
- **Review** lists interference and missing measurements. Enter a required gap and per-face tolerance. The displayed worst gap subtracts the tolerance twice. Motion checks use conservative bounds, so inspect possible conflicts at the indicated travel. A snapped controller has no measured travel. Use [a measured mount](../planning/#place-a-deck-or-a-dock) to check the lid or removal path.

Enter a measurement source and choose **Record dimensions**, then **Save cabinet**. Changing the shell, linked assembly or equipment can mark the record for rechecking. The comparison tracks changes only. Verify the actual fit, attachment, loads, heat and access with the hardware.

## Mount and service

Use a rated mount compatible with the display's VESA pattern if it has one. Verify screw lengths and load rating against the manual, and anchor the mount to appropriately designed structure rather than thin decorative trim. Leave room to connect and disconnect cables. Avoid enclosing controls needed for startup.

A removable bezel can conceal the gap around the active image without blocking ventilation openings. If adding a protective clear panel later, plan for safe edge treatment, service access, glare and retention.

## Airflow

Identify intake and exhaust paths for both the display and computer. Keep heat-producing equipment clear of blocked vents. Prefer a layout where cool air can enter and warm air exit without immediately recirculating. Filters, grilles and tight gaps can reduce airflow.

Use **Cabinet → Review → Ventilation** to lay out intake, exhaust, fan, grille and exclusion envelopes with measured clearances and inward projection depths. The view draws distinct dashed intake and warm exhaust paths across Side, Front, Plan and 3D views and keeps known conflicts visible even when other measurements are blank. See [Review ventilation, access, support and transport](../planning/#review-ventilation-access-support-and-transport) for the full review workflow including service doors, support and passage checks.

Test temperatures under actual sustained gameplay with the case closed; compare results to the hardware's own specifications. Do not declare a cabinet thermally safe based only on fan count or geometric clearance.

## Audio and power

Position speakers or a soundbar so the cabinet does not obstruct sound. Plan access to volume and power controls and secure the equipment mechanically. Keep cables managed and separated from moving or hot parts.

Use intact, certified consumer power supplies and power distribution. Consult a qualified electrician for mains wiring or electrical modifications. Do not service CRT internals or open a power supply.

The [BYOAC wiki](https://wiki.arcadecontrols.com/wiki/Main_Page) links to display and video topics; device manuals remain the authority for mounting and operating conditions.
