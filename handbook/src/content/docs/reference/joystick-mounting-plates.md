---
title: "Arcade joystick mounting plates and case depth"
description: "Compare Ultimarc and Baolian plate sizes, check the IST Alpha 49S opening and measure the depth a joystick needs inside a fight stick."
sidebar:
  label: "Joystick plates and depth"
  order: 7.2
---

**Will a replacement joystick fit the old holes?** Compare the fastener centers first. Then check the plate edges, shaft opening and space inside the case. Two levers can share a bolt pattern and still need different amounts of room.

For example, the historical [Happ Competition and Ultimate](../suzo-happ/#competition-and-ultimate-joysticks) share 3.00 × 2.60 in fastener spacing. The Competition plate is 0.10 in wider. A pocket made to the Ultimate plate width could be too narrow even if all the fasteners line up.

## Ultimarc mounting dimensions

Keep the orientation shown in each drawing. All dimensions in this table are in millimeters. Measure between matching centers along the same axis, then check slot direction and fastener size.

| Joystick | Plate | What else to check |
| --- | --- | --- |
| [UltraStik 360 standard](https://www.ultimarc.com/images/1/ultrastik_diag.jpg) | 91 × 80 | Four Ø6 holes on 76 × 66 centers |
| [ServoStik](https://www.ultimarc.com/images/1/servostik_mounting.pdf) | 78 × 95 | Plate and servo together span 105 × 104 in plan |
| [Mag-Stik Plus](https://www.ultimarc.com/arcade-controls/joysticks/mag-stik-plus/) | 63 × 95.5 | Check individual slots in the [drawing](https://www.ultimarc.com/images/1/tstik-diag.gif) |

The [UltraStik 360 product page](https://www.ultimarc.com/arcade-controls/joysticks/ultrastik-360-oval-top-en-2/) shows a separate drawing for the U360F flight stick. The [front-mounted restrictor kit](https://www.ultimarc.com/arcade-controls/joystick-accessories/ultrastik-front-mounted-restrictor-kit-for-ball-top/) calls for a 32 mm panel hole. That requirement belongs to the kit. Identify the shaft, restrictor and plate before using a drawing.

For a [ServoStik](https://www.ultimarc.com/arcade-controls/joysticks/servostik/), trace the space for the motor as well as the plate on your mock-up. Check clearance to the nearest button and case wall. If you print the template, check a labeled distance in **each direction** with a ruler. Confirm the holes against the actual part before drilling.

## Baolian Hall joystick depth

For **10111200**, start with the [Hall RGB product page](https://www.bao-lian.com/en/products/joysticks/hall-effect-rgb-omnidirectional-joystick/). In the [revision 1.0 sheet dated 2021-06-03](https://www.bao-lian.com/wp-content/uploads/2026/05/霍尔感应万向游戏摇杆-规格书.pdf#page=10), match the ordering table on PDF page 2 to the connector version with the illuminated clear 43 mm ball on PDF page 10.

![A 2 mm plate changes the distance to the same lower reference line from 57.7 mm below the plate to 59.7 mm from its top](../../../assets/diagrams/joystick-plate-depth.svg)

The plate measures 78 × 95 mm and is 2 mm thick. The drawing gives **57.7 mm from the plate underside** to the lower line shown. If you measure from the plate top, add the plate once. **2 + 57.7 = 59.7 mm** to that same line.

For example, if the case floor sits 60 mm below the plate top, only 0.3 mm separates the floor from that line. The drawing leaves the connected plug and cable path unresolved. Measure the lowest point with the harness fitted and the lever moving before choosing a case depth.

### How high will the ball sit?

The same drawing gives **35.95 mm from plate top to ball underside**. If the plate top sits 10 mm below the finished playing surface, the example leaves **25.95 mm** between the surface and the underside of the ball at rest. Measure from the finished surface, including any cover.

The [BL iron-base drawing](https://www.bao-lian.com/wp-content/uploads/2016/05/BL铁座摇杆红圆头铁锥体_规格书.pdf#page=3) for **10612010 and 10612044** gives a different result. Revision 1.0 dated 2015-08-21 shows a 95 × 66 mm plate, a 35 mm ball and 44 mm from plate top to ball underside. Its 56 ± 5 mm operating diameter describes motion. It cannot tell you what size shaft hole to cut.

## IST Alpha 49S shaft opening

[IST specifies](https://www.us.istmall.co.kr/Mobile/Product/Detail/view/pid/234/cid/131) a lever opening of **35 mm or more** for the ISL-49S-CAlpha. A 35 mm opening meets that single condition. Check the multi-mount plate against the actual case as well.

The listed 37 mm body height excludes the grip and neck. IST notes that the measurement method can change the result by 2–3 mm. The 49S table lists a Kailh MI2715 switch and an eight-pin connection. Compare the [45R, 47C, 49S and N specifications](../hardware-profiles/#ist-alpha-multi-mount-levers) before substituting a lever.

For example, a case with a 35 mm opening and 38 mm of space below the panel passes the opening check. Subtracting 37 from 38 cannot establish 1 mm of free space. Measure from the mounting surface to the lowest point of the wired assembly at full travel.

## Crown 309 replacement

Suppose your case has 40 mm of space below the top face of the mounting plate. The [five Crown 309 drawings](../sources/#crown-309-lever-drawings) show 39.08 mm from that face to the bottom of the bare assembly. That leaves **0.92 mm** before accounting for wiring, movement or manufacturing variation. Measure again with the terminals connected and the lid closed.

Lay the 97 × 65 mm plate over the existing fasteners. Check each screw and washer against the slots. The 85 × 40 mm dimensions locate features on those slots, but the drawings omit the slot widths and usable travel. Check the collar and shaft through their full travel before drilling the panel.

### Will a 303FJ fit a 309FJ panel?

The [303FJ and 303FJ-DX drawings](../sources/#crown-303-lever-drawings) show the same plate size, slot references and bare depth as the 309FJ variants above. You can use the same 40 mm clearance calculation. Before swapping levers, measure the actual center opening, check that the fasteners seat in the slots and test the shaft at full throw. Matching plate dimensions alone cannot establish interchangeability.

## Check the whole assembly

1. Record the [exact lever, plate and revision](../measurement/#record-each-physical-component). Mark the player edge and connector direction.
2. Check the opening through every layer at full throw. Make sure the dust washer still covers the opening throughout the movement.
3. Fit the harness and move the lever through its full travel with the case in its working position. Check the [lid and service clearances](../../build/panel-and-mounting/#service-clearance) too.

Compare the [manufacturer profiles](../hardware-profiles/) for more models. These examples explain how to read the [source drawings](../sources/#button-and-joystick-fit). The catalog includes the matched Baolian reference records for documentation, but does not add studio lever presets or qualify a drilling template.

Reviewed December 16, 2026 · Physical fit untested.
