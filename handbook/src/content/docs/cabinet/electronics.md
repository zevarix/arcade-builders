---
title: 'Electronics Studio'
description: 'Trace two removable controllers, check supply loads and lighting channels, route cables and airflow, and save a cabinet electronics guide.'
sidebar:
  order: 4.5
---

Open a cabinet in the [studio](../../../). Choose **Equipment → Electronics Studio** or **Edit → Electronics Studio**. Try [Dock compact 32](../planning/#start-with-two-players-on-casters) to follow two detachable sticks from the hub to their encoders.

## Start with installed parts

1. On an empty plan, choose **Draft from cabinet** for a starting layout, or **Add device** to build your own. The draft proposes connections. Compare every endpoint with your build.
2. Under **Devices**, give each device a distinct name. Use **Attach to** to identify an existing part, panel, control or encoder. Choose **Separate device** for additional hardware.
3. Set **Evidence** to **Published** for documented values or **Measured** for your own observations. In **Reference**, record the model, revision and source or the measurement conditions. Leave unknown numbers blank. Choose **Apply device**.
4. Under **Connections**, choose a path type, **From** and **To**. Enter the port names and connector. Choose **Apply connection**. An open end keeps an unfinished path available for review.

Use **Trace** to follow a device or connection upstream and downstream. Compare the highlighted path with **Checks**. Move or remove attached connections before removing a device.

## Preview cabinet connections

After adding devices, choose **Auto wiring**. To include two removable sticks, [assign the controls in Wiring](../../studio/wiring/#preview-auto-wire) first. Attach one plug device to each dock panel. The preview uses the signal assignments to identify each board. A matching name alone leaves the connection open for review.

Check the proposed USB paths, lighting and audio channels, and low-voltage connections. After swapping boards, resolve any mismatched plug assignments before routing. Enter the documented channel counts and resolve any overlapping outputs before assigning more channels.

For a fan or other load, record its input voltage, per-unit load and source. The planner considers matching supplies and rails up to 24 V with recorded capacity. Connect each rail to its supply and record both limits. The planner leaves mains and protection decisions to the builder. Verify voltage type, polarity, connectors and ratings against the hardware documentation.

Enter **Service loop per routed cable** or leave it blank for an unknown allowance. Zero means no extra cable. Use **Show route** where available to inspect the path between ports or part origins. The planner tries direct paths and bends around known obstructions. Check the review list for missing dimensions, blocked routes and uncertain endpoints. A proposed connection can still need manual waypoints.

Choose **Cancel** to return unchanged or **Apply proposals** to accept the batch. Existing turns, loops and measured cuts stay in place. [Measure each cable](#measure-a-cable-route) and check clearance throughout door and controller travel before cutting.

## Trace two removable sticks

In [Wiring](../../studio/wiring/), keep a separate board record for each physical encoder, even for two identical boards. Give them names such as Encoder A and Encoder B. Check the terminal assignments for each player before drafting the cabinet plan.

![One USB hub feeds two removable sticks. Port 1 reaches Encoder A through the Player 1 plug. Port 2 reaches Encoder B through the Player 2 plug.](../../../assets/diagrams/electronics-flow.svg)

Follow **USB host → USB hub**. For the solid path, follow **port 1 → Player 1 plug → Encoder A**. The dashed path follows **port 2 → Player 2 plug → Encoder B**. Attach each plug to its own dock panel and each encoder to the matching board. The draft leaves the choice of encoder to you. Check for duplicate ports and missing endpoints after replacing a board.

To trace a button, choose the corresponding **Wiring lead** on its signal connection. In Wiring, select the lead and choose **Trace in cabinet**. This view is read-only. Use **Show in Wiring** on a linked item to return to the assignment. Change terminal assignments in Wiring and edit the cabinet route in Electronics Studio.

### Separate USB cables from switch harnesses

Under **Connections**, keep the hub cable, each removable plug and the leads inside each stick distinct.

1. Choose **USB** for a data path. Add one connection per hop, starting at the host. Choose **Direct host to device** for a single run or **Hub connection** for a hub leg. Use a **Detachable plug** device for a removable joint or **Panel passthrough**. Record any adapter or extension on the relevant connection.
2. Name the ports, **Harness** and **Connector**. Select **From cable end** and **To cable end** for the cable itself. For example, a cable with a USB-A plug at the hub and a USB-C plug at the stick gets those two plug entries. Check **Capability** separately. A power-only cable cannot carry controller input. Leave untested data support unknown.
3. Record **Strain relief** and [measure the service loop](#measure-a-cable-route). Review each stick through its own removal travel. Check the cable and the panel connector with both sticks fitted.
4. Choose **Signal** for the encoder-side wiring. Select the matching **Wiring lead**, then describe the **Switch harness** and **Returns**. A 5-pin joystick plug and a multi-pin loom each need their own contact order checked against the actual board. Confirm support for shared or daisy-chained returns before using them.

In [Assembly Studio](../assembly/), open **USB & devices**. Trace each stick through its own plug and check that its encoder matches the current project. Missing positions keep the route length unknown. Open **Review** on a cable or device for outstanding checks. **Save guide** in Electronics includes the cable and switch details for offline inspection.

## Compare supply loads

Follow the recorded **Power** connections from the equipment inlet through the protected branch to the supply. For a supply with separate outputs, add a **DC rail** for each, then connect each load to its rail. A single output can feed its loads directly in the plan.

- Record **Output (V)**, **Limit (A)** and **Limit (W)** separately. At each load, enter its input voltage, current and power per unit as available. The studio leaves missing values unknown.
- For example, two identical measured segments contribute twice the current of one segment. If another load lacks a source, a subtotal can already exceed a recorded limit. A lower subtotal leaves the full comparison unresolved.
- Compare currents on matching voltages. The supply can combine documented watts across different rails. It does not add their amperes or use rail limits as loads. Check mismatched voltages, missing evidence and duplicate feeds before relying on any subtotal.

This is a record of the equipment and its stated limits. It cannot establish mains ratings, protection requirements or electrical safety.

## Count lights and audio channels

For an **LED strip**, try two 12-inch segments with **Quantity** set to 2 and **Segment length** set to 12 inches. That gives **24 inches** of strip. Record the load per segment. Add the **Lighting** path from the light controller separately from the power connection.

For a layout example, set **Channels each** to 3 and **Output port or channel** to 2. Two segments use channels **2 through 7**. A lit button starting on 7 would overlap. Check the button and lit marquee against the actual controller map. Named outputs need a separate check of the channel range.

For **Audio**, trace the source through the volume control and amplifier to each speaker. Give the left and right paths distinct outputs. Two speakers requiring one channel each use two channels. If a subwoofer requires a separate third channel, check that path against the documented capacity. Under [Equipment](../display-and-ventilation/), measure the amplifier housing. Attach the amplifier to it and enter **Free space** to check nearby parts independently of its signal path.

## Measure a cable route

Measure X from the cabinet’s outside left, Y from the rear toward the player and Z from the base before caster lift. Leave all three coordinates blank to follow an attached part’s reference point. Enter all three to locate a specific connector. A terminal assignment alone gives no physical position.

1. Name the **Harness**. Choose **Add waypoint** at each turn and give the **Anchor** a recognizable name. Use **Earlier** to move a point toward the start.
2. For example, start at (2, 4, 6) inches. Turn at (5, 4, 6) and end at (5, 8, 6). The two straight runs add up to 3 + 4 = **7 inches**. A 2-inch **Service loop** gives a **9-inch estimate**. Enter zero only when you intend no extra allowance.
3. Enter **Measured cut** for the complete length including the loop. An 8-inch cut falls 1 inch short in this example. Changing the route keeps the measured cut. Check the plug release and slack through the full [stick removal](../modular-controls/).

## Inspect the cooling path

Attach the inlet and outlet vents to the corresponding **Review** intake and exhaust. Use **Airflow** connections to trace the path through the filter, fan and equipment in their actual order. Check the side and front views. A dashed obstacle box calls for review. A missing position leaves part of the route unresolved.

The line represents a path through the cabinet. It has no width. Check opening size, bends, filter access and actual airflow separately. Compare physical temperature measurements with the limits for the installed hardware.

## Save and check the build

- In [Budget](../../studio/budget/#price-the-cabinet-electronics), check the supply count, connector groups, cable lengths and audio hardware. A measured cut takes priority over a linked Wiring length plus slack, followed by a route estimate.
- Choose **Save guide** and open the HTML file offline to inspect and print the diagrams and checks. Compare the revision with the current cabinet after edits.
- **Save cabinet** keeps the electronics plan with the cabinet. Electronics require cabinet JSON version 9 or later. A cabinet with [cross rails](../construction/#add-a-cross-rail) uses at least version 10. [Woodworking](../construction/#start-with-the-framing) and member attachments use version 11. Recheck cable and air paths after moving supports. Route checks include their measured bodies. Housing clearance checks use the surrounding boxes. For the matching encoder assignments and artwork, choose **Project → Download shareable ZIP** in Wiring. Leave **Include budget prices and notes** off for a shared copy. Review references, labels and measurement notes before sharing.
- Reopen the ZIP and trace both players again. Check the connector labels, route lengths, missing equipment and unresolved measurements against the physical build.
