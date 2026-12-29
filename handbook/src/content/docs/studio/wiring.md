---
title: "Trace and print control wiring"
description: "Assign controls to encoder terminals, trace signal and ground paths under a panel, and print a numbered wiring worksheet."
sidebar:
  order: 4.6
---

Open your controller or cabinet in the [studio](../../../), then choose **Wiring** above the drawing. Pick a panel. You can plan connections offline, even if you have only a drawing of your board.

## Connect the first button

1. In **Encoders**, choose **Add manual** to enter a board from its documentation, or **Add Pico** to review the supplied reference. Give each encoder a distinct name such as P1 or P2. Record the revision, firmware, source and direction in which you read the terminals. Compare each entry with the [wiring guide](../../build/wiring/) and your actual board.
2. In **Front**, select the button’s **S** for signal. In **Connect**, you can also choose its **Control terminal** by name. Choose the **Encoder**, then the physical **Terminal**. A GPIO number describes a separate identifier. Leave it blank if you cannot verify it.
3. Enter the **Action** you want this input to perform and choose **Connect**. Changing the artwork or the printed button legend leaves this assignment alone. Select the wire again to change its **Wire ID**, **Color** or **Connector**.
4. Select **G** on the same button and connect its return to the appropriate ground terminal. Keep P1 and P2 returns separate when using separate encoders. For a documented common ground, connect one return directly first. Use **Return via** to link another ground to that return on the same encoder.
5. Select each joystick direction individually. The letters follow the player’s directions even when you turn the panel over. Record any lighting and power leads separately using the control terminal list. Leave unknown connections open for review in **Checks**.

Leads approach an encoder from the edge of the diagram. Follow the numbered wire and select the terminal to highlight its route. Lines can overlap along the edge. The detour around the encoder title is for readability and does not set wire length.

## Trace twin sticks and wheels

Open a [twin-stick or racing cabinet](../../cabinet/planning/#twin-sticks-and-steering-wheels), then select **Cabinet · Player deck** in **Wiring**.

- **Arena duo** has four sticks. Under **Control terminal**, check the player and stick before selecting a direction. Player 1's Move Up and Fire Up need separate inputs. Trace all four directions per stick, giving 16 directional signals across the two players. Check the Start buttons and returns separately.
- **Triple apex** has three independent steering wheels. Each **External interface** needs verification against its hardware documentation. The plan assumes no pinout, switch signal or power connection for a wheel. Map each driver's Gas and Start buttons separately. Check the extra Nitro buttons on **Dust rally** or Brake on **Solo racer**.
- **[Slipstream seat](../../cabinet/legends-ii/#mint-arcade-and-slipstream-seat)** has a wheel on the player deck and two pedals on **Cabinet · Floor**. Each pedal has its own **Pedal interface**. Check the hardware connections separately. Only View and Start use button signals on this deck.

## Connect a coin door

In **Cabinet**, open **Parts** and set **Mechanisms**. For two mechanisms, select the door’s panel in **Wiring** and assign **Coin switch 1** and **Coin switch 2** separately. Trace **S1** to **G1** and **S2** to **G2**. The symbols share the door’s center and show schematic positions. Check the actual terminal locations on your door.

The original signal and return stay with the first mechanism. If you reduce the count, the old wires stay in **Checks** for review. A blank count leaves one provisional switch to verify. Zero creates no switch.

## Read the underside

Choose **Fit diagram** to see all encoder rows and the key together. **Fit width** fills the available width. Scroll to the lower rows or choose **100%** or **150%** to enlarge the terminals.

The upper line on each Pico terminal gives its physical number and GPIO where available. The lower line shows its function. A **?** marks an unknown state and **!** marks a restricted terminal. Tap the terminal or focus it and press **Enter** in **Connect** for the complete label and status. A **#** before a manual terminal number indicates its position in the list. Check the full terminal names on the worksheet before wiring.

Keep the player edge at the bottom. Switch to **Underside** to turn the panel left to right. The control centers and route bends mirror together. The encoder rows stay in list order so you can read the same physical terminal numbers in either view. Check the board’s numbering direction before matching it to the diagram.

![The player edge stays below the controls. A signal crosses the dashed return without a dot, while two ground leads meet at a dot.](../../../assets/diagrams/wiring-bench.svg)

Follow the solid signal from the left button to the input. It crosses the dashed ground path at a gap. The two ground leads join at the filled dot on the right button. The drawing shows only the paths needed for this example.

In **Diagram**, select a control terminal or an encoder terminal to trace its path and associated return. Use <kbd>Tab</kbd> to focus a terminal and <kbd>Enter</kbd> or <kbd>Space</kbd> to select it. On a small screen, choose **Tools → Worksheet** to find a connection by name. Choose **Tools → Diagram** to return to the drawing. In Diagram, **Tools** also offers the Front or Underside switch, panel choices and zoom levels. You can change its assignment in **Connect** or use **Disconnect**. Check the affected wires before accepting a reassignment or replacing a board. Undo or redo a change from the toolbar.

## Follow a lead inside the cabinet

With an [Electronics Studio plan](../../cabinet/electronics/#trace-two-removable-sticks) in the current cabinet, select a linked lead in **Connect** or choose a board in **Encoders**. Use **Trace in cabinet** to inspect its path without changing the assignment. On a linked item, **Show in Wiring** returns you to Wiring. If a reference is missing, check the active cabinet and board before assigning a replacement.

## Measure a removable harness

Give each detachable stick a distinct plug label, such as P1-J1 or P2-J1, and mark both ends with the same wire ID. Record which way you looked at each connector when numbering its contacts. Trace both sticks separately, including their returns. Review **Checks** after removing a control or swapping an encoder. Resolve any missing endpoints before using the sheet.

Choose **Add bend**, then tap the panel to mark a turn. Repeat for each bend. Use **Undo bend** to step back or **Clear route** to start again. The route shows how you intend to run the wire. The encoder’s position in this diagram is schematic.

Measure the actual run along the intended path. With **Measured length** of 10 inches and **Slack** of 1.5 inches, the total is **11.5 inches**. Enter zero in **Slack** for a measured run with no extra allowance. Leave either value blank to keep the total unknown.

## Print cuts and labels

Choose **Project → Print cuts and labels** to download a private HTML sheet for the whole project. Open it offline and print from the browser. The sheet uses the studio units selected at download. It leaves the editable wiring and budget unchanged.

### Cut list

Each wire contributes its measured run plus slack once. A return that joins another wire contributes only its own segment. Matching lengths share a row when the panel, encoder, plug, wire kind and color also match. For example, two matching ground segments of **11.5 inches** give a count of **2** and a subtotal of **23 inches**. The same leads on two removable controllers appear on separate rows. Check gauge and termination requirements for each group before ordering or cutting.

**Unresolved** lists held wires and required terminals without wires. Holds include missing measurements, conflicting connections and repeated IDs. For a removable panel, specify the cable state and label the connector. A held wire may have a measured length, but the cut subtotal excludes it. Review the reason, correct the project and download a fresh sheet. An unconnected terminal or an external steering or pedal interface has no wire ID and gets no label.

### Paired labels

Check **Labels only** to omit the cut list. Each assigned lead has two dashed boxes with the same wire ID. Place **Control** at the switch end and **Connection** at the encoder or return junction. For a chain, follow the next wire number and ID to the junction, then check the final encoder terminal. Keep both **HOLD** labels aside until you resolve the issue.

Use the printed panel and encoder numbers to distinguish repeated names within this copy. Match the actual connector and physical terminal as well as any GPIO. Labels expand to fit long text. Try a paper proof before trimming them. If the wiring changes, replace both ends together and compare them with the current [wiring worksheet](#take-a-copy-to-the-bench).

## Estimate wire stock

[Budget](../budget/) totals measured wire in feet for the chosen scope. For leads without a [cabinet route](../../cabinet/electronics/#measure-a-cable-route), a single missing length or slack leaves that quantity unknown. Resolve disconnected leads first. Each connected encoder counts once unless a physical board reference is already in the panel estimate. Check the actual board count and split stock by gauge and color before ordering.

## Take a copy to the bench

From **Project**, choose **Print wiring** for an underside diagram, connections, measurements, terminal index and checks. Printed wire numbers match the entries on that copy of the worksheet. Use the wire IDs on the harness itself. The line styles and terminal letters remain readable in black and white.

To include the matching controller and cabinet plans with part and wire labels, use [Project Studio → Documents](../project/#print-the-workshop-documents).

Choose **Export CSV** to work with the schedule in a spreadsheet. Use **Download shareable ZIP** to carry the editable project to another device. Reopen the ZIP and check the selected panel, encoder references and connector labels before continuing.

This worksheet records your plan. It cannot verify a physical installation, program a device or cover mains wiring.
