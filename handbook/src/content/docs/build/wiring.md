---
title: 'Electronics and low-voltage wiring'
description: 'Connect switches to a compatible encoder and test every input.'
sidebar:
  order: 6
---

A simple digital controller uses momentary switches and an encoder that reports inputs to a host. Choose the board and firmware based on the platform, input count, connection method and actual support.

## Common-ground example

![Original normally-open switch wiring example](../../../assets/diagrams/switch-wiring.svg)

A normally-open contact is open at rest and closes when pressed. In a board designed for ground-referenced inputs, each signal has its own switch; the common return can be shared. Verify the labels on each switch (COM and NO) using its documentation or a continuity meter while disconnected. Do not use the NC terminal for a conventional active-low press unless the board explicitly requires it.

Not every salvaged controller PCB uses common ground. Do not join grounds or apply external voltage based on wire colors or a generic diagram. Never connect a signal input to USB supply voltage.

## Pick a documented board

[Ultimarc's I-PAC2 guide](https://www.ultimarc.com/control-interfaces/i-pacs/i-pac2/) covers its own interfaces and modes. [GP2040-CE wiring documentation](https://gp2040-ce.info/controller-build/wiring/) explains ground-referenced buttons and warns that pin assignments vary between boards. Use the exact board's pinout, firmware and connector guide. Read its [console compatibility FAQ](https://gp2040-ce.info/faq/faq-console-compatibility/) before purchase; support may depend on authentication hardware and mode.

## Set up a wiring worksheet

Open **Wiring** in the studio. Match the exact board name and revision printed on the PCB to the vendor's pinout. Check the installed firmware version, connector orientation, active profile and any custom GPIO assignments. Record those details and the source you used on each encoder. Use a manual board when the example differs from your hardware. Enter each terminal's physical label and its GPIO separately. Leave the GPIO blank on encoders that only identify screw terminals.

### Read the Pico example

The editable example pairs a **Raspberry Pi Pico R3 (RP2040)** with the **Pico** firmware configuration from [OpenStickCommunity's GP2040-CE source at 9b20e3059fbb](https://github.com/OpenStickCommunity/GP2040-CE/blob/9b20e3059fbb6e792ffac7ae1678c29fde9b32b7/configs/Pico/BoardConfig.h). The commit identifies an exact source revision. Bare **Raspberry Pi Pico R3** ships with **unpopulated solder pads only** (`solder-pads-only`), requiring soldered 2.54 mm pin headers, a breakout board or direct soldering (unlike the factory-headered Pico H), and connects to a panel feed-through such as a Neutrik NAUSB-W via an internal **USB-A to USB Micro-B** cable. Compare it with your own build and [configured GPIO map](https://gp2040-ce.info/web-configurator/menu-pages/gpio-pin-mapping/). Breakout boards and Pico W boards need their own documentation.

Use the [Raspberry Pi Pico R3 pinout (PDF)](https://datasheets.raspberrypi.com/pico/Pico-R3-A4-Pinout.pdf) with the component side facing you and USB at the top. Count positions 1–20 down the left edge and 21–40 up the right. Flipping the controller over keeps each terminal's number.

| Physical position | GPIO or net | Example use               |
| ----------------- | ----------- | ------------------------- |
| 3                 | GND         | Switch return             |
| 4                 | GP2         | Up                        |
| 9                 | GP6         | B1                        |
| 21                | GP16        | S1 (Coin in arcade mode)  |
| 22                | GP17        | S2 (Start in arcade mode) |
| 34                | GP28        | LED data                  |

Positions 1 and 2 are reserved for I²C in this configuration. Position 20 is dedicated to the turbo indicator. The worksheet keeps supply pins unavailable and tracks LED data and power separately. Verify the actual lighting hardware and its supply requirements before planning a power lead. The [OpenStickCommunity reference](../../reference/openstick-community/) records the upstream sources and their scope.

### Check a connection

Choose a physical control, then record the action you expect, the encoder and its terminal. A button printed **Jump** can use B1, B2 or another input. Match the host's mapping. Editing the worksheet leaves the firmware unchanged. Swapping encoders leaves previous leads marked for repair until you map or disconnect them.

[Trace and print control wiring](../../studio/wiring/) covers separate player returns, detachable harnesses, measured lengths, diagrams and the CSV worksheet.

Use [Print cuts and labels](../../studio/wiring/#print-cuts-and-labels) to group measured leads by harness. Keep the two tags for each wire together. Check the plug, encoder number and physical terminal before you separate them. Resolve any **HOLD** entries before using those labels. The subtotal excludes held wires, even if their lengths are known.

## Wire a Brook Gen-5 fighting board

The full-size **Gen-5** (`brook-gen5-full`, model `ZPM0054`) uses the J9 and J4 assignments below. Order the wiring harness and USB cable separately. The **Gen-5X** and **Gen-5W** have separate profiles. Leave their pin assignments on hold until independently verified. The Mini boards use solder pads.

**Check older plans before wiring.** Previous diagrams and wire labels called the 20-pin connector J20 and counted from the supply end. Older Brook contacts open on **HOLD**. In Encoder Studio, preview the corrected profile for each stick and recheck any locked or installed leads individually. Match the assignments against the physical board and replace affected labels. Keep the board unplugged during inspection. Never reverse a cable just to match a number.

### Read front and underside 20-pin orientation

![Brook Gen-5 front and underside with J9 pin 1 at Up, J9 pins 19 and 20 at +5 V, and J4 pin 1 at TP.](../../../assets/diagrams/board-orientation-pins.svg)

**J9 pins 1 and 2 are Up and Down. J9 pins 19 and 20 carry +5 V.** Leave both supply contacts unused for passive switches. Never connect either one to a switch or ground.

1. Hold the **component side** toward you, screw terminals at the top and USB-B on the right. Find the two-row **J9** header along the lower left edge. Its pitch is 2.54 mm (.100"). The upper-right contact is pin 1. The contact directly below it is pin 2.
2. Read the pairs **from right to left**. Odd numbers stay in the upper row and even numbers in the lower row. The far left pair carries +5 V. Check the board markings and the empty supply positions on the matching harness.
3. Turn the board over **left to right**, keeping the top edge at the top. On the **underside**, USB-B is on the left and J9 is at the lower right. Read the same pairs from **left to right**, starting with pin 1 above pin 2. Each pin retains its number and function.

<div class="hardware-dimension-table" role="region" aria-label="Full-size Brook Gen-5 J9 pin pairs in order from pin 1" tabindex="0">

| J9 upper row | J9 lower row |
| --- | --- |
| 1 · Up | 2 · Down |
| 3 · Right | 4 · Left |
| 5 · Select / Share / Back | 6 · Home / PS / XB |
| 7 · Start / Options | 8 · 1P (Square / X) |
| 9 · 2P (Triangle / Y) | 10 · 3P (R1 / RB) |
| 11 · 4P (L1 / LB) | 12 · GND |
| 13 · 1K (Cross / A) | 14 · 2K (Circle / B) |
| 15 · 3K (R2 / RT) | 16 · 4K (L2 / LT) |
| 17 · GND | 18 · GND |
| 19 · +5 V reserved | 20 · +5 V reserved |

</div>

For the **4-pin JST PH** auxiliary header (2.0 mm), use the connector marked **J4**. **J4 pin 1 is TP** (Touchpad). Read left to right on the front as **1 TP, 2 L3, 3 R3, 4 GND**. On the underside the order is **4 GND, 3 R3, 2 L3, 1 TP**.

For screw terminals, match each wire to the label beside its own terminal. A terminal's position along the strip does not give its J9 pin number.

Confirm the exact board revision against [Brook's Gen-5 User Guide](https://www.brookaccessory.com/products/gen5series/index.html) (Support → Gen-5 → User Guide, `Gen-5 _Manual_202508V4.pdf`, page 2), the [numbered board photo](https://www.brookaccessory.com/products/gen5series/images/fea1-img2.webp) and the [20-pin and 4-pin cable guide](https://www.brookaccessory.com/detail/59387342/). The [mechanical drawing](https://www.brookaccessory.com/products/gen5series/images/gen-5-layout.png) specifies mounting dimensions only. If markings or connectors differ, stop and get the matching guide. Check continuity with the power disconnected. A software plan cannot confirm physical continuity or host operation.

### Worked Brook and Focus Attack harness examples

Match quick-disconnect socket widths exactly to your physical microswitch tabs. Never force a `.110"` (2.8 mm) socket onto a `.187"` (4.8 mm) tab or force either size onto a `.250"` (6.3 mm) tab. Confirm harness lead lengths and ground daisy-chain tap spacing against actual control positions and panel depth before finalizing any kit.

1. **American 6-button `.187"` + `.110"` auxiliaries (`FA-USA-WIRE-BUNDLE`):** Pair a screw-terminal full-size Brook board (`brook-gen5-full`) with the [Focus Attack American Wiring Bundle (`FA-USA-WIRE-BUNDLE`)](https://focusattack.com/bundle-american-wiring-for-afs-happ-il-enclosure/). The kit supplies **16× `.187"` 22 AWG discrete signal leads** (4 lever directions + 6 action buttons = 10 used, 6 spare), **1× 30-connection `.187"` ground daisy chain**, **3× `.110"` option button leads** + **3-connection `.110"` option ground chain**, and **1× 4-pin JST PH L3/R3/Touchpad harness** (3 signal + 1 ground, `.110"`). Strip **2–3 mm** of insulation on the discrete bare ends to clamp into the Brook screw terminals. Check stamped ZF/Cherry switch codes before ordering: `R1` (`D449-R1AA`) is `.187"`, whereas `V1`/`V3` (**`D449-V3AA`**) is **`.250"` (6.3 mm)** and requires discrete `.250"` leads instead.
2. **Japanese `.110"` + 5-pin JST PH lever (`Brook Fighting Board Cable` vs `FA-UFB20PIN-HARNESS`):** Plug the 20-pin `.100"` female header directly onto a full-size Brook board for **1× 5-pin JST PH lever plug**, **8× `.110"` action leads**, **3× `.110"` option leads**, and **2× `.110"` ground daisy chains**. The standalone [Brook Fighting Board Cable](https://store.brookgaming.com/products/fighting-board-cable) **includes** the 4-pin L3/R3/Touchpad harness, whereas [Focus Attack `FA-UFB20PIN-HARNESS`](https://focusattack.com/20-pin-joystick-button-harness/) **omits** the 4-pin cable (add it separately if you wire L3, R3 or Touchpad). **Seimitsu 5-pin flip note:** the 5-pin JST PH plug matches a Sanwa `JLF-TP-8YT` natively, while a Seimitsu `LS-32-01` reverses pin order — flip the 5-pin connector orientation and verify ground continuity with a meter before applying power.
3. **Hybrid / Korean `.187"` lever + `.110"` buttons (`FA-187-TO-5PIN-LEVER-ADAPTER`):** When pairing `.110"` pushbuttons with a 4-switch `.187"` lever (Crown 303/309, IST Alpha 49S, or Suzo-Happ/IL lever), add the [Focus Attack `.187"`-to-5-pin conversion harness](https://focusattack.com/187-to-5-pin-conversion-harness/) between the 20-pin harness's 5-pin JST PH joystick plug and the four lever switches. This conversion harness is strictly **lever-only** (4 directional switches + shared lever ground) and cannot adapt pushbuttons or `.250"` switches. If your hybrid stick mixes `.110"` action buttons with `.187"` American auxiliaries, keep the 20-pin `.110"` harness for the `.110"` controls and add single-counted discrete `.187"` leads into the Brook screw terminals for the `.187"` auxiliaries.

### Isolate per-player grounds and check model limits

- **One ground chain per player:** Never join Player 1 and Player 2 ground daisy chains across removable sticks or multi-player decks. Each player keeps its own encoder, ground chain and USB cable.
- **Signal input capacity & Neutrik NAUSB-W USB matching:** The full-size Gen-5 provides **19 documented digital signal inputs** (versus **26** GP2040-CE GPIO inputs on Raspberry Pi Pico R3); adding extra discrete wire cannot create missing channels on a 24-button panel. When adding a reversible **Neutrik NAUSB-W** D-series feed-through, match the internal cable to the encoder's USB port: **USB-A to USB-B** for full-size Brook boards, **USB-A to USB Micro-B** for Raspberry Pi Pico R3/H, and confirm the external breakout USB port on Mini solder-pad or manual boards before ordering (external host cable and optional SCDP sealing cover are sold separately).
- **Model-specific limits:** **Gen-5 Mini** and **Gen-5X Mini** (`40.64 × 40.64 mm`) have bare solder pads only (no pre-soldered 20-pin header or screw terminals without soldering or a verified breakout) and require turning off PS5 Bluetooth unless an optional Bluetooth module is installed. **Gen-5X** supports vendor-claimed PS5, Xbox Series X|S, Switch 2, Switch and PC, **excludes PS4**, lists observed firmware `v1.6.2.0 BETA`, and keeps its pinout and mounting centers **unverified** until confirmed on the physical PCB. **Gen-5W** claims PS5, PC and Steam Deck only, keeps its pinout, mounting centers and screw terminals **unverified**, and requires verifying **JST 2.0 mm `3.7 V` (≥ `1800 mAh`)** lithium battery polarity and box contents physically.
- **Updater host requirement:** [Brook Fighting Board Center / Setting Tools](https://www.brookaccessory.com/download/Setting_Tools/) requires **Windows or macOS with Google Chrome** (Linux and mobile browsers unsupported). See [hardware references](../hardware/#brook-gen-5-fighting-board-series) and [Brook board mounting](../board-mounting/#place-a-brook-gen-5-family-board) for full evidence boundaries.

## Follow one wire at a time

Open **Wiring → Controller Studio → Guided wiring**. Choose the controller and contact. A loose controller and the two cases on a dock are separate choices. Only project assignments appear here. Use **Auto-wire** to review a proposal or close the dialog to assign a lead manually.

For a Pico, expand **Pico pin detail** in **Guided wiring** or the live tester. Read the five pairs of pins from the component side with USB at the top. Select a mapped contact to follow a neighboring wire. Check the player name above the pins each time you switch cases.

1. With USB disconnected, match the control, wire tag, plug and physical terminal to the parts in front of you. Select a direction or a terminal in the drawing to follow that lead. A dashed return can run through several contacts. Read every tag in order.
2. Use **Mark installed** for the contact you checked, then **Next**. Use **Previous** or the contact picker to revisit a step. **On hold** means the assignment needs attention. A missing cut length still needs measurement. The drawing shows connections and cannot measure a route.
3. Switch players and check the second case independently. After editing an assignment or its return path, look for **Recheck**. Clear the old record and inspect the connection again. Use Wiring undo and redo to correct accidental entries.
4. Save the project to keep progress. **Save checklist** downloads a private HTML copy of all groups and firmware rows for offline use and printing. Keep the project backup too. The checklist cannot restore your project.

## Compare firmware settings

Open **Firmware** for the same player. Read the physical position, GPIO, planned action and reference action together. On the pinned Pico example, joystick Up goes to **physical pin 4**, which is **GP2**. The GP2040-CE setting to review is GPIO **2**. A return to GND has no input assignment.

Back up the active profile before editing it. In the controller's [Web Configurator](https://gp2040-ce.info/web-configurator/), open **Configuration → [GPIO Pin Mapping](https://gp2040-ce.info/web-configurator/gpio-pin-mapping/)**. Resolve reserved pins, repeated assignments and unfamiliar actions against the documentation for that firmware. A difference from the reference can be intentional. A manual board needs its own vendor map.

Check direction mode, opposite-direction handling and the host input mode. Repeat for the other stick. The worksheet cannot read the installed profile or flash the board. After inspection, use the [live tester](../testing/#live-tester) and the intended host to check actual behavior.

## Assemble and test

Disconnect USB while wiring. Mount the encoder on suitable insulated supports. Match quick-disconnect terminals to the switch tabs; crimp with a suitable tool. Label both ends of each input wire. Provide strain relief and route wires clear of moving parts. Inspect the wiring and check for unintended continuity before applying power.

Connect to a known compatible host and test each direction and button in its input tester. Check release, simultaneous presses, mapping, reboot and reconnect. If a control sticks, disconnect power and isolate that switch and its signal.

This guide is for low-voltage controller wiring only. Use certified external power supplies; do not open mains equipment or CRT displays.

More: [DigiKey switch terminology](https://forum.digikey.com/t/what-are-normally-open-and-normally-closed-switches/35388) and [Slagcoin historical wiring](https://www.slagcoin.com/joystick/pcb_wiring.html).
