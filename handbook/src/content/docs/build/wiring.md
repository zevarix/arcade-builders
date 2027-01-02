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

Full-size Brook boards — **Gen-5** (`brook-gen5-full`, MPN `ZPM0054`), **Gen-5X** (`brook-gen5x-full`) and **Gen-5W** (`brook-gen5w-full`) — ship as bare PCBs without a wiring harness or USB cable in the box. Only full-size `brook-gen5-full` links the official [`gen-5-layout.png`](https://www.brookaccessory.com/products/gen5series/images/gen-5-layout.png) drawing; **Gen-5X** and **Gen-5W** pinouts and mounting dimensions remain **unverified** (never inheriting `gen-5-layout.png` and holding automatic pin assignment and electrical harness sign-off until confirmed physically). Confirm silkscreen markings physically on every board before wiring, and keep software plans distinct from physical continuity tests and console trials (`physicalHostTrial: not-tested`).

### Read front and underside 20-pin orientation

![Component-side front view and horizontally mirrored underside view of the Brook 20-pin header with +5V VCC reserved pins and Focus Attack numbering callout.](../../../assets/diagrams/board-orientation-pins.svg)

With the component side facing up and the USB-B socket on the right short edge, the 2×10 20-pin header (`2.54 mm` / `.100"` pitch) puts odd pins (`1–19`) in the left column and even pins (`2–20`) in the right column. Flipping the board over to wire behind a panel mirrors the left and right columns horizontally (swapping odd and even pins in every row) while keeping each pin's physical number unchanged.

- **Numbering caution (Brook/OSC vs Focus Attack):** Brook and OpenStickCommunity number **Pins 1–2 at the +5V VCC end**, whereas [Focus Attack's 20-pin harness guide](https://focusattack.com/20-pin-joystick-button-harness/) numbers from the directional end (**Pins 19–20 = +5V VCC**, left unused). Always verify the **+5V VCC** / empty-end key printed on your physical PCB before seating a 20-pin plug, and **never connect passive switches or grounds to +5V VCC**.
- **Screw-terminal silkscreen caution:** On full-size Gen-5 and Gen-5X boards, screw-terminal strip order varies by revision and is unnumbered. Match each discrete wire directly to the silkscreen label printed beside the screw cage (`Up`, `Down`, `Left`, `Right`, `1P`–`4P`, `1K`–`4K`, `Start`, `Select`, `Home`, `Turbo`, `L3`, `R3`, `TP`, `GND`) rather than counting positions. On **Gen-5W**, official specifications do not confirm whether screw terminals are populated — inspect the physical PCB before planning screw-terminal leads.

<div class="hardware-dimension-table" role="region" aria-label="Brook and OSC 20-pin header pinout" tabindex="0">

| Row | Front left (Odd pin)         | Front right (Even pin)           | Underside left → right | Role & caution                                       |
| --: | ---------------------------- | -------------------------------- | ---------------------- | ---------------------------------------------------- |
|   1 | Pin 1 · `+5V VCC`            | Pin 2 · `+5V VCC`                | Pin 2 → Pin 1          | **Reserved +5V supply** — never wire switches or GND |
|   2 | Pin 3 · `GND`                | Pin 4 · `GND`                    | Pin 4 → Pin 3          | Common ground return                                 |
|   3 | Pin 5 · `4K` (L2 / LT)       | Pin 6 · `3K` (R2 / RT)           | Pin 6 → Pin 5          | Active-low action switches                           |
|   4 | Pin 7 · `2K` (Circle / B)    | Pin 8 · `1K` (Cross / A)         | Pin 8 → Pin 7          | Active-low action switches                           |
|   5 | Pin 9 · `GND`                | Pin 10 · `4P` (L1 / LB)          | Pin 10 → Pin 9         | Common ground (9) / action (10)                      |
|   6 | Pin 11 · `3P` (R1 / RB)      | Pin 12 · `2P` (Triangle / Y)     | Pin 12 → Pin 11        | Active-low action switches                           |
|   7 | Pin 13 · `1P` (Square / X)   | Pin 14 · `START` (Options)       | Pin 14 → Pin 13        | Action (13) / option (14)                            |
|   8 | Pin 15 · `HOME` (PS / Guide) | Pin 16 · `SELECT` (Share / Coin) | Pin 16 → Pin 15        | Active-low option switches                           |
|   9 | Pin 17 · `LEFT`              | Pin 18 · `RIGHT`                 | Pin 18 → Pin 17        | Active-low directions (LS/DPAD/RS)                   |
|  10 | Pin 19 · `DOWN`              | Pin 20 · `UP`                    | Pin 20 → Pin 19        | Active-low directions (LS/DPAD/RS)                   |

</div>

Full-size Brook boards also expose a **4-pin JST PH (`2.0 mm`) auxiliary header**: **Pin 1 = `GND`**, **Pin 2 = `TP` / Touchpad**, **Pin 3 = `R3`**, and **Pin 4 = `L3`**.

### Worked Brook and Focus Attack harness examples

Match quick-disconnect socket widths exactly to your physical microswitch tabs. Never force a `.110"` (2.8 mm) socket onto a `.187"` (4.8 mm) tab or force either size onto a `.250"` (6.3 mm) tab. Confirm harness lead lengths and ground daisy-chain tap spacing against actual control positions and panel depth before finalizing any kit.

1. **American 6-button `.187"` + `.110"` auxiliaries (`FA-USA-WIRE-BUNDLE`):** Pair a screw-terminal full-size Brook board (`brook-gen5-full`) with the [Focus Attack American Wiring Bundle (`FA-USA-WIRE-BUNDLE`)](https://focusattack.com/bundle-american-wiring-for-afs-happ-il-enclosure/). The kit supplies **16× `.187"` 22 AWG discrete signal leads** (4 lever directions + 6 action buttons = 10 used, 6 spare), **1× 30-connection `.187"` ground daisy chain**, **3× `.110"` option button leads** + **3-connection `.110"` option ground chain**, and **1× 4-pin JST PH L3/R3/Touchpad harness** (3 signal + 1 ground, `.110"`). Strip **2–3 mm** of insulation on the discrete bare ends to clamp into the Brook screw terminals. Check stamped ZF/Cherry switch codes before ordering: `R1` (`D449-R1AA`) is `.187"`, whereas `V1`/`V3` (**`D449-V3AA`**) is **`.250"` (6.3 mm)** and requires discrete `.250"` leads instead.
2. **Japanese `.110"` + 5-pin JST PH lever (`Brook Fighting Board Cable` vs `FA-UFB20PIN-HARNESS`):** Plug the 20-pin `.100"` female header directly onto a full-size Brook board for **1× 5-pin JST PH lever plug**, **8× `.110"` action leads**, **3× `.110"` option leads**, and **2× `.110"` ground daisy chains**. The standalone [Brook Fighting Board Cable](https://store.brookgaming.com/products/fighting-board-cable) **includes** the 4-pin L3/R3/Touchpad harness, whereas [Focus Attack `FA-UFB20PIN-HARNESS`](https://focusattack.com/20-pin-joystick-button-harness/) **omits** the 4-pin cable (add it separately if you wire L3, R3 or Touchpad). **Seimitsu 5-pin flip note:** the 5-pin JST PH plug matches a Sanwa `JLF-TP-8YT` natively, while a Seimitsu `LS-32-01` reverses pin order — flip the 5-pin connector orientation and verify ground continuity with a meter before applying power.
3. **Hybrid / Korean `.187"` lever + `.110"` buttons (`FA-187-TO-5PIN-LEVER-ADAPTER`):** When pairing `.110"` pushbuttons with a 4-switch `.187"` lever (Crown 303/309, IST Alpha 49S, or Suzo-Happ/IL lever), add the [Focus Attack `.187"`-to-5-pin conversion harness](https://focusattack.com/187-to-5-pin-conversion-harness/) between the 20-pin harness's 5-pin JST PH joystick plug and the four lever switches. This conversion harness is strictly **lever-only** (4 directional switches + shared lever ground) and cannot adapt pushbuttons or `.250"` switches. If your hybrid stick mixes `.110"` action buttons with `.187"` American auxiliaries, keep the 20-pin `.110"` harness for the `.110"` controls and add single-counted discrete `.187"` leads into the Brook screw terminals for the `.187"` auxiliaries.

### Isolate per-player grounds and check model limits

- **One ground chain per player:** Never join Player 1 and Player 2 ground daisy chains across removable sticks or multi-player decks. Each player keeps its own encoder, ground chain and USB cable.
- **Signal input capacity & Neutrik NAUSB-W USB matching:** Full-size Brook boards provide **19 documented digital signal inputs** (versus **26** GP2040-CE GPIO inputs on Raspberry Pi Pico R3); adding extra discrete wire cannot create missing channels on a 24-button panel. When adding a reversible **Neutrik NAUSB-W** D-series feed-through, match the internal cable to the encoder's USB port: **USB-A to USB-B** for full-size Brook boards, **USB-A to USB Micro-B** for Raspberry Pi Pico R3/H, and confirm the external breakout USB port on Mini solder-pad or manual boards before ordering (external host cable and optional SCDP sealing cover are sold separately).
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
