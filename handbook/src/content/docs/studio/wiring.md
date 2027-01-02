---
title: 'Trace and print control wiring'
description: 'Preview Auto-wire suggestions, check signal and return paths for detachable sticks, estimate each lead and print a numbered wiring worksheet.'
sidebar:
  order: 4.6
---

Open your controller or cabinet in the [studio](../../../), then choose **Wiring** above the drawing. Pick a panel. You can plan connections offline, even if you have only a drawing of your board.

## Preview Auto-wire

Try [Dock compact 32](../../cabinet/planning/#start-with-two-players-on-casters) to plan two detachable sticks. Open **Edit → Auto-wire** in Wiring. On a small screen you can also use **Tools → Auto-wire**.

1. Find the two **Dock** groups. Leave the loose **Controller** and any unrelated parts on **Skip this group**. Choose a separate encoder for each stick. For the example, select **Add a new Pico · GP2040-CE** for each. Check the [board revision, firmware and pin order](../../build/wiring/#read-the-pico-example) against the actual hardware.
2. Enter **P1** and **P2** under **Plug and wire prefix**. Each stick keeps its own leads and return path even if both start from the same controller design.
3. Direct returns use a separate available ground terminal for each control. The example stick needs nine returns and the Pico reference has seven available ground terminals. To preview a complete stick, choose **Chain returns on common ground** for that board after confirming support. Check each junction. The chain stays on its own stick.
4. Inspect **Preview**. Each complete example has 12 signals and 9 returns, giving **21 leads per stick** and **42 leads** across the pair. Follow **Needs manual review** for held connections. A power or lighting terminal, a steering interface or an unknown switch count needs a separate check.
5. Choose **Cancel** to discard the proposal or **Apply** to make the reviewed changes together. Use **Undo** to reverse the batch. Check both players in **Worksheet** and **Checks** before saving.

**Checks** covers the whole project. If you wire only the dock pair, the separate **Controller** can still list unconnected controls. Check the panel name before changing a lead.

### Check action suggestions

The Pico example uses the four direction names. For the six-button starter it suggests **LP, MP, HP** on **B3, B4, R1** and **LK, MK, HK** on **B1, B2, R2**. For numbered buttons or actions 1 through 8 it suggests **B1, B2, B3, B4, R1, R2, L1, L2** in order. Coin and Start use S1 and S2. Compare these suggestions with the host’s actual input map. Applying them leaves the firmware unchanged.

For a manual board, enter the documentation details in **Encoders**. Each action must match an available signal terminal by name (for example `Move Up` through `Fire Left` on a twin-stick station). A reserved input, an undocumented pin or a terminal already in use leaves the control held for manual review. Use **Connect** to map it yourself. Choose the cabinet’s [Auto wiring](../../cabinet/electronics/#preview-cabinet-connections) separately for equipment and USB paths.

Reopen **Auto-wire** and select the relevant groups to recalculate. Review the previous and proposed connections. Manual edits, bends and recorded measurements protect leads from automatic changes. Choose **Lock from Auto-wire** in **Connect** to protect a generated lead without editing it. Removed controls can leave old assignments in **Checks**. Reassign or disconnect them after identifying the actual wires.

### Estimate lengths on a panel

In **Estimate lengths**, enter the encoder cable entry point and **Loop** for each selected group. Measure X to the right and Y toward the player from the rear left corner of the panel. Use the displayed units. Leave all three fields blank to keep existing estimates.

![A switch at (1, 6) and an encoder entry at (4, 2) are 5 inches apart across a 3 by 4 inch offset.](../../../assets/diagrams/auto-wire-length.svg)

For example, in inches, the switch center at **(1, 6)** is 3 inches across and 4 inches along the panel from the entry at **(4, 2)**. The straight run is 5 inches. Add a 1-inch loop for a **6-inch estimate**. A chained return runs to the next switch in the chain. Each lead gets its own loop.

An estimate follows the drawing. It cannot account for every turn, terminal position or change in height. Check the separate estimate in the worksheet, printout or CSV. [Measure the real run and slack](#measure-a-removable-harness) before cutting.

## Connect the first button

1. In **Encoders**, choose **Add manual** to enter a board from its documentation, or **Add Pico** to review the supplied reference. Give each encoder a distinct name such as P1 or P2. Record the revision, firmware, source and direction in which you read the terminals. Compare each entry with the [wiring guide](../../build/wiring/) and your actual board.
2. In **Front**, select the button’s **S** for signal. In **Connect**, you can also choose its **Control terminal** by name. Choose the **Encoder**, then the physical **Terminal**. A GPIO number describes a separate identifier. Leave it blank if you cannot verify it.
3. Enter the **Action** you want this input to perform and choose **Connect**. Changing the artwork or the printed button legend leaves this assignment alone. Select the wire again to change its **Wire ID**, **Color** or **Connector**.
4. Select **G** on the same button and connect its return to the appropriate ground terminal. Keep P1 and P2 returns separate when using separate encoders. For a documented common ground, connect one return directly first. Use **Return via** to link another ground to that return on the same encoder.
5. Select each joystick direction individually. The letters follow the player’s directions even when you turn the panel over. Record any lighting and power leads separately using the control terminal list. Leave unknown connections open for review in **Checks**.

Leads approach an encoder from the edge of the diagram. Follow the numbered wire and select the terminal to highlight its route. Lines can overlap along the edge. The detour around the encoder title is for readability and does not set wire length.

## Trace twin sticks and wheels

Open a [twin-stick or racing cabinet](../../cabinet/planning/#twin-sticks-and-steering-wheels), then select **Cabinet · Player deck** in **Wiring** or open **Edit → Auto-wire**.

![Conceptual three-row schematic showing Move and Fire stick mappings to distinct GP2040-CE inputs alongside unsupported specialty interface holds, independent Player 1 and Player 2 detachable harness boundaries separating Incomplete from Mismatched states, and wire-ID reconciliation across 3D traces, labels, cut list and Budget.](../../../assets/diagrams/auto-wire-harness-boundaries.svg)

- **Twin-stick mapping (Arena duo & Signal storm):** Move and Fire directions keep their independent switch identities and map to distinct documented inputs. With the GP2040-CE Pico reference, **Move Up, Down, Right, Left** map to **GP2, GP3, GP4, GP5** (`Up`, `Down`, `Right`, `Left`), while **Fire Up, Down, Right, Left** map to the face-button diamond **B4 (GP11), B1 (GP6), B2 (GP7), B3 (GP10)** — giving **16 directional signals** across both players on Arena duo (9 signal leads and 3 returns per player, **24 leads** total). On a manual encoder, exact terminal labels (`Move Up` through `Fire Left`) map directly. Reserved (`GP0`, `GP1`, `GP15`) and undocumented (`GP22`, `GP26`, `GP27`) terminals are never consumed, and any collision with separate face buttons stays held as a **Real conflict**.
- **Classified holds and specialty interfaces:** **Needs manual review** groups every withheld item as **Unsupported interface**, **Ambiguous action**, **Unavailable terminal**, **Missing evidence** or **Real conflict**, counting held actions separately from individual withheld wires and **External interface** / **Pedal interface** markers, with a specific next step for each. **Steering wheels** (**Triple apex**, **Dust rally**, **Solo racer**), **pedals** (**Slipstream seat**), **optical trackballs** (**Fairway**, **Garden mini**, **Long roll**) and **rotary spinners** (**Vector dial**, **Counterspin**) stay held as **Unsupported interface** because they require dedicated USB/HID wheel, analog pedal or optical quadrature interfaces rather than microswitch GPIOs.
- **Detachable harness boundaries (Incomplete vs Mismatched):** On **Twin dock**, **Dock compact 32** and **Dock wide 43**, **Detachable harness boundaries** and the private **Hardware compatibility** report track each stick's encoder, plug label, documented pin labels, mating halves, disconnect location, USB path and measured service slack against removal travel without inventing pinouts. Unmeasured runs, blank slack or unrecorded mating halves show **Incomplete**; mismatched switch tabs/sockets, required adapters, shared plugs/encoders, `absent` removal cable with wired leads, or `connected` service slack below removal travel show **Mismatched**. Removing or replacing Player 2 leaves Player 1's assignments, ground returns, plug labels, USB labels and measured routes unchanged.
- **Wire-ID reconciliation and encoder replacement preview:** Switching an encoder in **Auto-wire** previews **Encoder replacement impact** before applying — listing remapped unlocked leads, locked/manual/measured leads preserved for manual review, and untouched sibling harnesses while leaving live encoder firmware untouched. Repeating identical Auto-wire inputs creates zero additional changes. Saved wiring, **3D routes**, **Wire labels**, **Print cuts and labels**, **Budget** and **Controller Studio** reconcile by canonical wire ID. Verify actual pinouts, gauges and connections on physical hardware with power disconnected.

## Plan Brook encoders and matched harnesses

Choose a documented encoder independently for each player — **Brook Gen-5** (`brook-gen5-full`), **Brook Gen-5 Mini** (`brook-gen5-mini`), **Brook Gen-5X** (`brook-gen5x-full`), **Brook Gen-5X Mini** (`brook-gen5x-mini`), **Brook Gen-5W Wireless** (`brook-gen5w-full`), **Raspberry Pi Pico R3 · GP2040-CE** (`gp2040-pico-r3`), or a **Manual** board (`manual-encoder`). Bare **Raspberry Pi Pico R3** (`gp2040-pico-r3`) ships with **unpopulated solder pads only** (`solder-pads-only`), requiring user-soldered 2.54 mm headers, a breakout board or direct soldering (distinct from the factory-headered Pico H). On **Twin dock**, **Dock compact 32** and **Dock wide 43**, you can pair two matching Brook Gen-5 sticks or mix **Player 1 Brook Gen-5** with **Player 2 GP2040-CE Pico** with separate switch harnesses and independent swap states.

- **Front vs underside pinout inspection.** On the full-size Gen-5, face the component side toward you with USB-B on the right. Read the J9 pairs from right to left, starting with **1 Up** above **2 Down**. Leave **19 and 20 (+5 V)** unused for passive switches. When you flip the board left to right, the pairs run from left to right and the upper row stays on top. Check the [J9 and J4 diagrams](../../build/wiring/#read-front-and-underside-20-pin-orientation) before using older labels marked J20. Match each screw terminal to its printed name.
- **Strict terminal, capacity and model-pinout reconciliation:** Control terminal widths — **.110" (2.8 mm)**, **.187" (4.8 mm)**, **.250" (6.3 mm)** (for example Cherry `D449-V3AA`), and **5-pin JST PH** lever headers — match strictly from explicit catalog switch variants with zero silent size conversion (mechanical button profiles never infer switch widths). Harness checks also enforce documented signal-input capacity (**19 digital inputs** on full-size Brook boards vs **26** on Pico R3 — extra wire cannot create missing channels) and hold unmeasured ground-chain routing (`UNKNOWN_HARNESS_LENGTH`) until verified against actual control positions and panel depth. The Focus Attack `.187"`-to-5-pin conversion harness (`fa-187-to-5pin-lever-adapter`) is **lever-only** (four directional lever microswitches) and is rejected on pushbuttons. Bare **Gen-5 Mini** and **Gen-5X Mini** boards expose solder pads only and hold 20-pin harnesses until a breakout board or soldered header is verified. **Gen-5X** (`brook-gen5x-full`, excluding PS4, observed firmware `v1.6.2.0 BETA`) and **Gen-5W** (`brook-gen5w-full`, PS5, PC and Steam Deck only) require independent checks of their pinouts and mounting dimensions. Automatic pin assignment and electrical harness verification stay on hold. For **Gen-5W**, also confirm whether the board has screw terminals and whether the box includes a lithium battery.
- **Non-mutating diffs and single-counted Budget lines:** Replacing an encoder previews remapped unlocked leads while protecting manually edited, bent, measured or locked leads (`Lock from Auto-wire`), keeping sibling players byte-identical and leaving live encoder firmware untouched. Accepted harnesses (`brook-fighting-board-cable`, `fa-ufb20pin-harness`, `fa-usa-wire-bundle`, `fa-187-to-5pin-lever-adapter`) and USB feed-throughs (`neutrik-nausb-w-ab`) replace discrete wire allowances for covered controls so every board, harness, adapter, plug pair, internal/external USB cable and remaining discrete lead is **counted once** in [Budget](../budget/#price-the-cabinet-electronics). Common dock hardware (receiver, hub and host path) stays separated from each player's removable electronics.

### Trace removable-stick disconnects

![Each removable stick keeps its switch returns inside the shell and has its own USB cable to the shared hub.](../../../assets/diagrams/removable-stick-disconnect.svg)

Run each player’s switch leads and ground daisy chain back to the encoder inside that stick. Never run a cross-player ground wire between shells. **Separate switch returns do not guarantee electrical isolation.** The USB hub or host can connect both grounds.

Only USB crosses a shell. In this example each stick has its own reversible **Neutrik NAUSB-W** D-series feed-through. Face the USB-A socket inward and connect it to the encoder with the appropriate internal cable.

- **Player 1, full-size Brook Gen-5** uses USB-A to USB-B.
- **Player 2, Raspberry Pi Pico R3/H** uses USB-A to USB Micro-B. For a second full-size Brook board, use another USB-A to USB-B cable.
- For a Mini or manual board, check the actual board or breakout socket before ordering.

Run a separate external USB cable from each outward-facing USB-B socket to its own hub port. **Unplug before lifting** unless you have measured enough slack for the full removal distance. Check strain relief at both ends.

<div class="hardware-dimension-table" role="region" aria-label="Removable fight-stick disconnect and Budget ownership boundaries" tabindex="0">

| Zone                  | Signals and ground return                                                                                    | Disconnect & travel rule                                                                                                                                         | Budget ownership                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Player 1 stick (`P1`) | Own switches, encoder (e.g. `brook-gen5-full`), and local `P1` ground chain inside Stick 1                | Crosses shell only at `P1` USB feed-through (`Neutrik NAUSB-W`); removing `P2` leaves `P1` byte-identical                                                        | Counted once for `P1` (PCB, harness, internal **USB-B** cable, feed-through, external cable)                  |
| Player 2 stick (`P2`) | Own switches, encoder (`brook-gen5-full` or `gp2040-pico-r3`), and local `P2` ground chain inside Stick 2 | Crosses shell only at `P2` USB feed-through (`Neutrik NAUSB-W`); removing `P1` leaves `P2` byte-identical                                                        | Counted once for `P2` independently of `P1` (internal **USB-B** for Brook or **USB Micro-B** for Pico R3/H)   |
| Disconnect boundary   | Zero switch leads and zero cross-player ground wire across boundary                                          | If cable stays `connected` during removal, measured service slack must be ≥ removal travel; otherwise mark `disconnected` and unplug external USB before lifting | Internal and external mating USB cables tracked separately from the PCB and feed-through                      |
| Shared cabinet dock   | Separate host USB hub ports (`Port 1 → P1`, `Port 2 → P2`)                                                   | Changing Fighting ↔ Twin-stick configurations preserves per-slot board placements and wiring IDs                                                                 | Common dock receiver, hub and shared enclosure parts counted once                                             |

</div>

See [Wire a Brook Gen-5 fighting board](../../build/wiring/#wire-a-brook-gen-5-fighting-board) for the exact 20-pin pinout and worked Focus Attack harness examples, and [Place a Brook Gen-5 family board](../../build/board-mounting/#place-a-brook-gen-5-family-board) for 3D board clearances.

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

Use **Connector** in Wiring for the plug on that terminal lead. In Electronics, record its [switch harness and return arrangement](../../cabinet/electronics/#separate-usb-cables-from-switch-harnesses) on a **Signal** connection. Give each external USB cable a separate **USB** connection with its own ends, data capability and strain relief.

## Link each mounted board

Open **Wiring → Controller Studio → Hardware**. For Dock compact 32, work through Player 1 before repeating these steps for Player 2.

1. Check the installed PCB in the mounted enclosure. Match its position, orientation and socket to the actual board. If absent, add the board to the enclosure and refresh the mounted source.
2. Use a separate Wiring encoder for each stick. In **Electronics**, attach the encoder device to that Wiring board. Follow the data path from the host through any hub, the correct removable plug and the board. Give each branch its own output port. Record both ends of every cable and identify any adapter. For a Pico, check for a Micro-B plug at the board end. Verify strain relief and service slack during removal.
3. Choose **Confirm same board** only when the placement, pin map and USB device describe one physical unit. **Combined** Budget keeps the installed PCB row for that stick. Check any earlier Wiring quote, kit match or purchase separately. Its record stays with the Wiring row. **Unlink board** restores separate rows. A changed board, position or USB path can also require a fresh check.

Select a contact in Wiring before opening Controller Studio. **Hardware** and **Guided wiring** follow the same player and contact. **Firmware** opens that player’s worksheet and keeps your contact selected when you return. For an unassigned contact, choose an assigned signal or ground lead before editing the connector.

Under **Switch terminals**, select one controller and lead. For example, a **2.8 mm** switch tab and **4.8 mm** harness connector show a mismatch with **Direct** selected. Check the actual connector or record the adapter needed. Choose **Save connector** for this lead. Saving the same details again preserves the installation record. When you change the connector, recheck that lead before marking it installed again. Leave unmeasured sizes unknown. Even with matching widths, check retention and thickness. For multi-pin plugs check keying, contact order and the return path on each stick.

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

[Budget](../budget/#price-the-cabinet-electronics) totals wire in feet for the chosen scope. Check whether the quantity includes estimates. Resolve missing lengths and disconnected leads first. Compare the plug and termination allowances with the connectors on each harness. Check the actual board count and split stock by gauge and color before ordering.

## Take a copy to the bench

From **Project**, choose **Print wiring** for an underside diagram, connections, measurements, terminal index and checks. Printed wire numbers match the entries on that copy of the worksheet. Use the wire IDs on the harness itself. The line styles and terminal letters remain readable in black and white.

To include the matching controller and cabinet plans with part and wire labels, use [Project Studio → Documents](../project/#print-the-workshop-documents).

Choose **Export CSV** to work with the schedule in a spreadsheet. Use **Download shareable ZIP** to carry the editable project to another device. Reopen the ZIP and check the selected panel, encoder references and connector labels before continuing.

This worksheet records your plan. It cannot verify a physical installation, program a device or cover mains wiring.
