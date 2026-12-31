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

## Plan a rear TV stand for an open pedestal

When an open pedestal uses an exposed freestanding display instead of a cabinet-enclosed monitor, choose **Equipment → Display → Display support** to switch between **Cabinet-mounted**, **Freestanding target** (the **Open pedestal** preset’s room-target display), **Separate floor stand**, and **Pedestal-attached upright**. Legacy room-target displays without a modeled stand keep their existing behavior unchanged.

![Side section and rear elevation of an open pedestal with an independent rear floor stand, showing the room floor datum, setback behind Y = 0, paired posts, crossbar and VESA bracket, non-structural cable cover meeting the base, cable route and rear service space.](../../../assets/diagrams/open-pedestal-floor-stand.svg)

### Independent rear floor stand

An independent floor stand sits on the **room floor datum** behind the pedestal’s rear face (`Y = 0`) at an explicit positive **setback**.

- **Coordinate datum and lift.** Cabinet casters or pedestal supports lift the shell above the room floor, putting the room floor plane at `Z = −(lift + supportHeight)` in shell coordinates. On a `42 × 19 × 38.5 inch` Open pedestal with **4-inch locking casters**, the shell base sits at `Z = 0` (`4 inches` above the floor) and the room floor sits at **`Z = −4 inches`**. The floor stand base rests on `Z = −4 inches` independently of shell lift and never feeds back into cabinet lift.
- **Worked floor-stand check.** With a `0.75-inch` floor base and a `60-inch` overall post height measured from the room floor, the posts span from `Z = −3.25 inches` to `Z = 56 inches` in shell coordinates (`60 inches` above the room floor). With a `3-inch` setback behind `Y = 0` and `2.5-inch` deep paired posts, the post rear sits at `Y = −5.5 inches`. Adding **6 inches of rear service clearance** behind the rearmost stand element reserves room back to **`Y = −11.5 inches`** (or `6 inches` behind the floor base rear if the base extends farther).
- **Non-structural cable cover and cable route.** An optional rear cable cover (`width × height × depth`) spans from the shell rear (`Y = 0`) back to meet the floor stand base or posts. It is strictly a **non-structural cable shroud** — it never carries display weight or anchors the pedestal to the stand. Route display power and video cables from the rear plug into the nearer post’s cable channel (`width × depth`), down to the cover height, and horizontally into `Y = 0`, reserving your entered **cable bend allowance**.
- **Transport.** The floor stand and exposed display travel separately from the pedestal shell.

![Side section and rear elevation of an open pedestal with a pedestal-attached rear upright, showing setback behind Y = 0, the shell rear attachment plate at Z >= 0 with single caster lift, paired upright posts, crossbar and VESA bracket, non-structural cable cover, cable route and rear service clearance.](../../../assets/diagrams/open-pedestal-attached-upright.svg)

### Pedestal-attached rear upright

A pedestal-attached rear upright bolts directly to the back of the pedestal shell through a **shell rear attachment plate** at **`Z ≥ 0`** above the shell base.

- **Single lift with cabinet supports.** Because the attachment plate and upright posts use shell coordinates (`Z ≥ 0`), adding **4-inch casters** lifts the pedestal and attached upright **once together** without double-lifting. With `attachBottom = 12 inches` above the shell base and a `44-inch` upright post height, the post top sits at `Z = 56 inches` above the shell base, or **`60 inches` above the room floor** on 4-inch casters.
- **Paired posts, crossbar and tilted bracket.** Single or paired upright posts (with center-to-center spacing strictly wider than the post width) support a horizontal crossbar at the display mount height and a tilted VESA bracket behind the display housing.
- **Transport.** The rear upright travels with the cabinet shell in transport checks, while the exposed TV itself travels separately and any non-structural cable cover stays outside structural transport bounds.

### Source kinds, hardware verification and DXF boundaries

Every modeled stand records whether its dimensions come from an **example reference**, a **purchased assembly**, or **builder-measured custom stock**:

- **Example references** supply starting planning geometry only and leave VESA mounting pattern, VESA fasteners, shell attachment fasteners, stand load rating (kg), stand mass (kg), and physical stability verification blank. Replace them with measured values before ordering or building.
- **Purchased assemblies** and **builder-measured custom stock** still require confirming the actual VESA hole pattern, screw length, stand load rating, tipping resistance, and (for attached uprights) rear shell backing plate and through-bolt anchorage against the real hardware and display manual.
- **No unqualified drilling in panel DXFs.** Both schematics above are conceptual planning figures — **not fabrication drawings**. Rear TV stand, VESA, and shell attachment holes are excluded from cabinet panel DXFs, and the shell **back panel DXF is withheld** when an attached rear upright is modeled so unqualified holes cannot enter CNC or laser cut files. Verify all reinforcement, fasteners, and hole patterns physically.

## Airflow

Identify intake and exhaust paths for both the display and computer. Keep heat-producing equipment clear of blocked vents. Prefer a layout where cool air can enter and warm air exit without immediately recirculating. Filters, grilles and tight gaps can reduce airflow.

Use **Cabinet → Review → Ventilation** to lay out intake, exhaust, fan, grille and exclusion envelopes with measured clearances and inward projection depths. The view draws distinct dashed intake and warm exhaust paths across Side, Front, Plan and 3D views and keeps known conflicts visible even when other measurements are blank. See [Review ventilation, access, support and transport](../planning/#review-ventilation-access-support-and-transport) for the full review workflow including service doors, support and passage checks.

Test temperatures under actual sustained gameplay with the case closed; compare results to the hardware's own specifications. Do not declare a cabinet thermally safe based only on fan count or geometric clearance.

## Audio and power

Position speakers or a soundbar so the cabinet does not obstruct sound. Plan access to volume and power controls and secure the equipment mechanically. Keep cables managed and separated from moving or hot parts.

Use intact, certified consumer power supplies and power distribution. Consult a qualified electrician for mains wiring or electrical modifications. Do not service CRT internals or open a power supply.

The [BYOAC wiki](https://wiki.arcadecontrols.com/wiki/Main_Page) links to display and video topics; device manuals remain the authority for mounting and operating conditions.
